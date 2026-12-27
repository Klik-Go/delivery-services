import { randomInt } from "node:crypto";
import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
// Test-only reader for the PDFs our renderer writes.
import { pdfText } from "../../../packages/adapters/src/statements/pdf-text";
import { agreeIfAsked, authStackConfigured, sql } from "./support/auth";

// Phase 14.9: a customer downloads this month's statement from Transactions, on Pixel 7 and
// desktop, and its totals are the ones the screen shows.
const PLACEHOLDER = process.env.PLACEHOLDER_OTP_CODE;
const SHOTS = process.env.E2E_SCREENSHOT_DIR;
const AYALA = { lat: 14.5547, lng: 121.0244 };
const RIDER = {
  "mobile-pixel-7": "5eed0000-0000-4000-8000-000000000201",
  "desktop-chrome": "5eed0000-0000-4000-8000-000000000202",
} as const;

test.skip(
  !authStackConfigured() || !PLACEHOLDER,
  "Needs the seeded database and placeholder sign-in",
);

/** A fresh customer (a random number, so parallel tests never share their Transactions). */
async function signInFresh(page: Page): Promise<string> {
  const local = `0918${String(randomInt(0, 10_000_000)).padStart(7, "0")}`;
  await page.goto("/auth/sign-in?next=%2Ftransactions");
  await page.getByLabel("Mobile number").fill(local);
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("Digit 1").fill(PLACEHOLDER ?? "");
  await page.getByRole("button", { name: "Verify" }).click();
  await agreeIfAsked(page);
  const me = (await (await page.request.get("/api/me")).json()) as { data: { userId: string } };
  return me.data.userId;
}

/** A delivered cash order from Kape't Tinapay, moved through the database's transition guard. */
async function deliveredOrder(customerId: string, riderId: string): Promise<string> {
  const order = await sql(
    `insert into public.orders (customer_id, merchant_id, zone_id, status, payment_method, subtotal_centavos,
                                delivery_fee_centavos, total_centavos, address_snapshot, dropoff)
     select $1, m.id, m.zone_id, 'placed', 'cod', 12000, 3900, 15900,
            '{"label":"Office","landmark":"Blue tower lobby","contact_phone":"+639170000105"}',
            extensions.st_setsrid(extensions.st_makepoint($3, $2), 4326)::extensions.geography
       from public.merchants m where m.slug = 'kapet-tinapay' returning id`,
    [customerId, AYALA.lat, AYALA.lng],
  );
  const orderId = (order.rows[0] as { id: string }).id;
  await sql(
    `insert into public.order_items (order_id, menu_item_id, name_snapshot, unit_price_centavos, quantity, line_total_centavos)
     select $1, i.id, i.name, 6000, 2, 12000 from public.menu_items i
       join public.merchants m on m.id = i.merchant_id
      where m.slug = 'kapet-tinapay' and i.name = 'Kapeng Barako'`,
    [orderId],
  );
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query("begin");
    await client.query("select set_config('klikgo.actor_role', '', true)");
    for (const status of ["accepted", "preparing", "ready", "picked_up", "delivered"]) {
      await client.query(
        `update public.orders set status = $2::public.order_status,
                rider_id = case when $2 = 'picked_up' then $3::uuid else rider_id end
          where id = $1`,
        [orderId, status, riderId],
      );
    }
    await client.query("commit");
  } finally {
    await client.end();
  }
  return orderId;
}

interface Month {
  readonly month: string;
  readonly spentCentavos: number;
  readonly orders: number;
}

test("a customer downloads this month's statement and its totals match Transactions", async ({
  page,
}, testInfo) => {
  const project = testInfo.project.name as keyof typeof RIDER;
  const customerId = await signInFresh(page);
  await deliveredOrder(customerId, RIDER[project]);

  const history = (await (await page.request.get("/api/transactions")).json()) as {
    data: { months: Month[] };
  };
  const thisMonth = history.data.months.at(-1);
  expect(thisMonth?.spentCentavos).toBe(15_900);

  await page.goto("/transactions");
  const statements = page.getByTestId("statements");
  await expect(statements.getByRole("heading", { name: "Statements" })).toBeVisible();
  await statements.scrollIntoViewIfNeeded();
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    results.violations.filter((v) => v.impact === "serious" || v.impact === "critical"),
  ).toEqual([]);
  if (SHOTS)
    await page.screenshot({
      path: `${SHOTS}/phase-14-9-statements-${project}.png`,
      fullPage: true,
    });

  const downloading = page.waitForEvent("download");
  await statements
    .getByRole("link", { name: /^Download statement for / })
    .first()
    .click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe(`klikgo-statement-${thisMonth?.month ?? ""}.pdf`);
  const bytes = new Uint8Array(await readFile(await download.path()));
  expect(Buffer.from(bytes.subarray(0, 5)).toString("latin1")).toBe("%PDF-");
  const text = pdfText(bytes);
  expect(text).toContain("Paid (1 order, tips included)");
  expect(text).toContain("PHP 159.00");
  expect(text).toContain("Kape't Tinapay");
});
