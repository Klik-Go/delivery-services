import { randomInt } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { agreeIfAsked, authStackConfigured, sql } from "./support/auth";

// Phase 14.4: the Chats tab, an order's chat with the store and its contact panel, in light and
// dark on a phone and a desktop, with no serious accessibility violations. Calls are not
// switched on in this run (no CALL_BRIDGE), so the call sheet is covered by unit and BDD tests.
const SHOTS = process.env.E2E_SCREENSHOT_DIR;
const AYALA = { lat: 14.5547, lng: 121.0244 };
const PLACEHOLDER = process.env.PLACEHOLDER_OTP_CODE;

test.skip(
  !authStackConfigured() || !PLACEHOLDER,
  "Needs the seeded database and placeholder sign-in",
);

async function seriousViolations(page: Page): Promise<unknown[]> {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  return results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
}

async function inBothThemes(
  page: Page,
  name: string,
  project: string,
  check: () => Promise<void>,
): Promise<void> {
  for (const theme of ["light", "dark"] as const) {
    await page.context().addCookies([{ name: "kg_theme", value: theme, url: page.url() }]);
    await page.reload();
    await check();
    expect(await seriousViolations(page)).toEqual([]);
    if (SHOTS) {
      await page.screenshot({
        path: `${SHOTS}/phase-14-${name}-${theme}-${project}.png`,
        fullPage: true,
      });
    }
  }
}

/** Signs a brand-new customer in with the placeholder code (a fresh number per test). */
async function signIn(page: Page, next: string): Promise<void> {
  const local = `0918${String(randomInt(0, 10_000_000)).padStart(7, "0")}`;
  await page.goto(`/auth/sign-in?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Mobile number").fill(local);
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("Digit 1").fill(PLACEHOLDER ?? "");
  await page.getByRole("button", { name: "Verify" }).click();
  await agreeIfAsked(page);
  await page.goto(next);
}

/** Orders 2 Kapeng Barako from Kape't Tinapay with cash on delivery; lands on the order page. */
async function placeCashOrder(page: Page): Promise<void> {
  const pin = await page.request.put("/api/location", {
    data: { location: AYALA, label: "E2E pin" },
  });
  expect(pin.ok()).toBe(true);
  await page.goto("/s/kapet-tinapay");
  await page.getByRole("button", { name: /Kapeng Barako/ }).click();
  const sheet = page.getByRole("dialog", { name: "Kapeng Barako" });
  await sheet.getByLabel("Less sugar").check();
  await sheet.getByRole("button", { name: "More" }).click();
  await sheet.getByRole("button", { name: /Add to cart/ }).click();
  await page.getByRole("link", { name: /View cart/ }).click();
  await page.getByRole("link", { name: "Checkout" }).click();
  await page.getByLabel("Landmark for the rider").fill("Blue tower lobby, 3rd floor");
  await page.getByLabel("Contact number").fill("09170000105");
  await page.getByLabel("Cash on delivery").check();
  await page.getByRole("button", { name: /Place order/ }).click();
  await page.waitForURL(/\/orders\/[0-9a-f-]{36}$/);
}

test.beforeAll(async () => {
  // The seeded store keeps lunch and dinner hours; these tests run at any hour.
  const allDay = [{ open: "00:00", close: "23:59" }];
  const hours = Object.fromEntries(
    ["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((day) => [day, allDay]),
  );
  await sql(
    "update public.merchants set hours = $1, is_open = true, accepts_cod = true where slug = 'kapet-tinapay'",
    [JSON.stringify(hours)],
  );
});

test.describe("Feature: order chats", () => {
  test("Scenario: a new customer finds the Chats tab with nothing in it yet", async ({
    page,
  }, testInfo) => {
    await signIn(page, "/");
    await page
      .getByRole("link", { name: /^Chats/ })
      .first()
      .click();
    await page.waitForURL(/\/chats$/);
    await expect(page.getByRole("heading", { level: 1, name: "Chats" })).toBeVisible();
    await inBothThemes(page, "chats-empty", testInfo.project.name, async () => {
      await expect(page.getByTestId("chats-empty")).toBeVisible();
    });
  });

  test("Scenario: the customer messages the store from the order screen", async ({
    page,
  }, testInfo) => {
    await signIn(page, "/");
    await placeCashOrder(page);
    const contact = page.getByTestId("order-contact");
    await expect(contact).toBeVisible();
    // No rider yet: the store chat is open, calling is not offered.
    await expect(page.getByTestId("call-rider")).toHaveCount(0);
    await contact.getByTestId("message-store").click();
    await page.waitForURL(/\/orders\/[0-9a-f-]{36}\/chat\/store$/);

    await expect(page.getByTestId("chat-empty")).toBeVisible();
    await page.getByLabel("Message", { exact: true }).fill("Less sugar please");
    await page.getByTestId("chat-send").click();
    await expect(page.getByTestId("chat-message").last()).toContainText("Less sugar please");

    await inBothThemes(page, "chat-thread", testInfo.project.name, async () => {
      await expect(page.getByTestId("chat-message").last()).toContainText("Less sugar please");
    });

    await page.goto("/chats");
    const entry = page.getByTestId("chat-entry").first();
    await expect(entry).toContainText("Kape't Tinapay");
    await expect(entry).toContainText("Less sugar please");
    await inBothThemes(page, "chats-list", testInfo.project.name, async () => {
      await expect(page.getByTestId("chat-entry").first()).toBeVisible();
    });
  });

  test("Scenario: a phone number typed into the chat is hidden from the other side", async ({
    page,
  }, testInfo) => {
    // Phase 14.8: the sender keeps their text as typed; the other side sees the number masked.
    await signIn(page, "/");
    await placeCashOrder(page);
    const orderId = new URL(page.url()).pathname.split("/").at(-1) ?? "";
    await page.getByTestId("order-contact").getByTestId("message-store").click();
    await page.waitForURL(/\/chat\/store$/);

    await page.getByLabel("Message", { exact: true }).fill("Text me at 0917 123 4567");
    await page.getByTestId("chat-send").click();
    const mine = page.getByTestId("chat-message").last();
    await expect(mine).toContainText("Text me at 0917 123 4567");
    await expect(mine.getByTestId("chat-number-hidden")).toHaveText(
      "Phone number hidden from the other side",
    );

    // The store's reply is written the way the server saves it, then read back as the customer.
    await sql(
      `insert into public.chat_messages (order_id, channel, sender_side, body)
       values ($1, 'store', 'store', 'Our branch line is (045) 123 4567')`,
      [orderId],
    );
    await page.reload();
    const theirs = page.locator('[data-testid="chat-message"][data-mine="false"]').last();
    await expect(theirs).toContainText("Our branch line is (045) ••• ••67");
    await expect(theirs).not.toContainText("123 4567");
    await expect(theirs.getByTestId("chat-number-hidden")).toHaveText(
      "Phone number hidden for privacy",
    );

    await inBothThemes(page, "chat-number-hidden", testInfo.project.name, async () => {
      await expect(page.getByTestId("chat-number-hidden")).toHaveCount(2);
    });
  });
});
