import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test, type TestInfo } from "@playwright/test";
import { authStackConfigured, merchantIdByName, signedInMerchant, sql } from "./support/auth";

// Phase 15.1: an owner of several stores moves between them and sees orders waiting elsewhere.
test.skip(!authStackConfigured(), "The seeded database is not configured for this run");

const AYALA = { lat: 14.5547, lng: 121.0244 };

function deviceOf(testInfo: TestInfo): (typeof devices)[string] {
  return testInfo.project.name === "mobile-pixel-7"
    ? devices["Pixel 7"]
    : devices["Desktop Chrome"];
}

test("an owner of two stores sees the order waiting at the other one and switches to it", async ({
  browser,
  baseURL,
}, testInfo) => {
  // Seeded stores that other tests leave alone; Cucumber may leave orders waiting at any store,
  // so counts are matched as "some", not exact.
  const silog = await merchantIdByName("Silog Express");
  const merienda = await merchantIdByName("Merienda Corner");
  const owner = await signedInMerchant(baseURL ?? "", silog, "merchant_owner", [merienda]);
  const session = await owner.storageState();
  // A cash order waiting at Merienda Corner, while the owner has Silog Express open.
  const placed = await sql(
    `insert into public.orders (code, customer_id, merchant_id, zone_id, status, payment_method,
       subtotal_centavos, delivery_fee_centavos, total_centavos, address_snapshot, dropoff)
     select $1, '5eed0000-0000-4000-8000-0000000000e3', m.id, m.zone_id, 'placed', 'cod', 20000, 3900, 23900,
            '{"label":"Office","landmark":"Lobby","contact_phone":"+639170000111"}',
            extensions.st_setsrid(extensions.st_makepoint($3, $4), 4326)::extensions.geography
       from public.merchants m where m.id = $2
     returning id`,
    [`KG-E2E${crypto.randomUUID().slice(0, 3).toUpperCase()}`, merienda, AYALA.lng, AYALA.lat],
  );
  const orderId = (placed.rows[0] as { id: string }).id;

  const context = await browser.newContext({ ...deviceOf(testInfo), baseURL: baseURL ?? "" });
  await context.addCookies(session.cookies);
  const page = await context.newPage();
  try {
    await page.goto(`/merchant?store=${silog}`);
    await expect(page.getByRole("heading", { level: 1, name: "Silog Express" })).toBeVisible();

    const banner = page.getByRole("alert").filter({ hasText: "waiting at Merienda Corner" });
    await expect(banner).toHaveText(/\d+ orders? waiting at Merienda Corner/);
    const violations = (
      await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()
    ).violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(violations).toEqual([]);

    // The picker lists both stores, the busy one first with its waiting count.
    await page.getByText("Store", { exact: true }).click();
    const list = page.getByRole("list", { name: "Your stores" });
    await expect(list.getByRole("link")).toHaveCount(2);
    await expect(list.getByRole("link").first()).toContainText("Merienda Corner");
    await expect(list.getByRole("link").first()).toContainText(/\d+ waiting/);
    await list.getByRole("link", { name: /Merienda Corner/ }).click();
    await expect(page).toHaveURL(new RegExp(`store=${merienda}`));
    await expect(page.getByRole("heading", { level: 1, name: "Merienda Corner" })).toBeVisible();

    // A link without ?store= (a push alert, the home screen icon) opens the store used last.
    await page.goto("/merchant");
    await expect(page.getByRole("heading", { level: 1, name: "Merienda Corner" })).toBeVisible();
  } finally {
    // Leave Merienda Corner's board as it was.
    await owner.post(`/api/orders/${orderId}/reject`, { data: { reason: "Too busy right now" } });
    await context.close();
  }
});
