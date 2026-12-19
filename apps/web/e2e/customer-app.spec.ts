import { randomInt } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { agreeIfAsked, authStackConfigured } from "./support/auth";

// Phase 14.3 customer app: the inbox, transactions, Get help web view and Account, each in
// light and dark, with no serious accessibility violations.
const SHOTS = process.env.E2E_SCREENSHOT_DIR;
const AYALA = { lat: 14.5547, lng: 121.0244 };
const PLACEHOLDER = process.env.PLACEHOLDER_OTP_CODE;

async function seriousViolations(page: Page): Promise<unknown[]> {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  return results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
}

async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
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
    await shot(page, `phase-14-${name}-${theme}-${project}`);
  }
}

/** Sets the delivery pin the way the address screen does; search needs one. */
async function deliverTo(page: Page, pin: { lat: number; lng: number }): Promise<void> {
  await page.goto("/");
  let lastStatus = 0;
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await page.request.put("/api/location", {
      data: { location: pin, label: "E2E pin" },
    });
    lastStatus = response.status();
    if (response.ok()) return;
    await page.waitForTimeout(250 * (attempt + 1));
  }
  expect(lastStatus, "PUT /api/location").toBe(200);
}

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

test.describe("Get help", () => {
  test("asks a signed-out visitor to sign in, with Done and a 911 line", async ({
    page,
  }, testInfo) => {
    await page.goto("/");
    await page.goto("/support");
    await expect(page.getByRole("heading", { level: 1, name: "KlikGo Support" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Call 911 first." })).toHaveAttribute(
      "href",
      "tel:911",
    );
    await expect(page.getByTestId("support-sign-in")).toBeVisible();
    await inBothThemes(page, "support", testInfo.project.name, async () => {
      await expect(page.getByTestId("support-done")).toBeVisible();
    });
    await page.getByTestId("support-done").click();
    await expect(page).toHaveURL(/\/$/);
  });

  test("keeps the help page web view, with a placeholder until it is set", async ({ page }) => {
    await page.goto("/");
    await page.goto("/support/help");
    // No support URL in this run: a placeholder, never a broken frame.
    await expect(page.getByTestId("support-not-set")).toBeVisible();
    await page.getByTestId("support-done").click();
    await expect(page).toHaveURL(/\/$/);
  });
});

test.describe("guest screens", () => {
  test("sign in offers English or Filipino and keeps the choice", async ({ page }, testInfo) => {
    await page.goto("/auth/sign-in");
    const language = page.getByRole("radiogroup", { name: /Language|Wika/ });
    await expect(language).toBeVisible();
    await page.getByTestId("language-fil").click();
    await expect(page.getByTestId("language-fil")).toHaveAttribute("aria-checked", "true");
    await page.reload();
    await expect(page.getByTestId("language-fil")).toHaveAttribute("aria-checked", "true");
    await page.getByTestId("language-en").click();
    await expect(page.getByTestId("language-en")).toHaveAttribute("aria-checked", "true");
    await inBothThemes(page, "sign-in", testInfo.project.name, async () => {
      await expect(page.getByLabel("Mobile number")).toBeVisible();
    });
  });

  test("search with no match offers to clear, and remembers the search", async ({
    page,
  }, testInfo) => {
    await deliverTo(page, AYALA);
    await page.goto("/search");
    const box = page.getByRole("searchbox", { name: "Search dishes or stores" });
    await box.fill("zzqxnotadish");
    await expect(page.getByTestId("search-empty")).toBeVisible({ timeout: 15_000 });
    await inBothThemes(page, "search-empty", testInfo.project.name, async () => {
      await page.getByRole("searchbox", { name: "Search dishes or stores" }).fill("zzqxnotadish");
      await expect(page.getByTestId("search-empty")).toBeVisible({ timeout: 15_000 });
    });
  });

  test("a store page shows its stats and the empty cart says what to do", async ({
    page,
  }, testInfo) => {
    await page.goto("/s/kapet-tinapay");
    await expect(page.getByRole("heading", { level: 1, name: "Kape't Tinapay" })).toBeVisible();
    await inBothThemes(page, "store", testInfo.project.name, async () => {
      await expect(page.getByTestId("store-stats")).toBeVisible();
    });

    await page.goto("/cart");
    await expect(page.getByRole("heading", { level: 1, name: "Your cart" })).toBeVisible();
    await expect(page.getByTestId("cart-empty")).toBeVisible();
    await inBothThemes(page, "cart-empty", testInfo.project.name, async () => {
      await expect(page.getByRole("link", { name: "Browse stores" })).toBeVisible();
    });
  });
});

test.describe("signed-in customer screens", () => {
  test.skip(
    !authStackConfigured() || !PLACEHOLDER,
    "Needs the seeded database and placeholder sign-in",
  );

  test("a new customer sees an empty inbox and an empty transaction history", async ({
    page,
  }, testInfo) => {
    await signIn(page, "/notifications");
    await expect(page.getByRole("heading", { level: 1, name: "Notifications" })).toBeVisible();
    await expect(page.getByTestId("inbox-empty")).toBeVisible();
    await inBothThemes(page, "notifications", testInfo.project.name, async () => {
      await expect(page.getByTestId("inbox-empty")).toBeVisible();
    });

    await page.goto("/transactions");
    await expect(page.getByRole("heading", { level: 1, name: "Transactions" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Orders", exact: true }).first()).toBeVisible();
    await expect(page.getByTestId("transactions-empty")).toBeVisible();
    await inBothThemes(page, "transactions", testInfo.project.name, async () => {
      await expect(page.getByTestId("transactions-empty")).toBeVisible();
    });
  });

  test("Account lists rewards, ordering shortcuts, Appearance and Help", async ({
    page,
  }, testInfo) => {
    await signIn(page, "/account");
    await expect(page.getByRole("heading", { level: 1, name: "Your account" })).toBeVisible();
    await expect(page.getByTestId("account-help")).toHaveAttribute("href", "/support");
    await expect(page.getByRole("link", { name: /Orders and transactions/ })).toHaveAttribute(
      "href",
      "/transactions",
    );
    await inBothThemes(page, "account-redesign", testInfo.project.name, async () => {
      await expect(page.getByRole("radiogroup", { name: "Theme" })).toBeVisible();
    });
  });

  test("a new customer sees an empty orders list and can label a new address", async ({
    page,
  }, testInfo) => {
    await signIn(page, "/orders");
    await expect(page.getByTestId("orders-empty")).toBeVisible();
    await inBothThemes(page, "orders-empty", testInfo.project.name, async () => {
      await expect(page.getByRole("link", { name: "Find something to eat" })).toBeVisible();
    });

    await page.goto("/address");
    await expect(page.getByRole("heading", { level: 1, name: "Delivery address" })).toBeVisible();
    await page.getByTestId("address-label-work").click();
    await expect(page.getByTestId("address-label-work")).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("switch", { name: "Use as my default address" })).toBeChecked();
    await inBothThemes(page, "address", testInfo.project.name, async () => {
      await expect(page.getByRole("button", { name: "Deliver here" })).toBeVisible();
    });

    // Tapping "Deliver here" with the details blank names each field to fix, in plain words.
    await page.getByRole("button", { name: "Deliver here" }).click();
    await expect(
      page.getByText("Check the fields marked in red, then tap Deliver here again."),
    ).toBeVisible();
    await expect(page.getByLabel("Barangay", { exact: true })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await expect(page.getByLabel("Barangay", { exact: true })).toBeFocused();
    await expect(page.getByText("Enter your barangay.")).toBeVisible();
    await expect(
      page.getByText("Add a landmark the rider can look for, like a store, church or gate color."),
    ).toBeVisible();
    await expect(page.getByText("Enter a contact number, like 0917 123 4567.")).toBeVisible();
    await expect(page.getByText(/Too small|expected string/)).toHaveCount(0);
    await expect(page).toHaveURL(/\/address/);

    // Typing in a flagged field clears its message.
    await page.getByLabel("Barangay", { exact: true }).fill("San Lorenzo");
    await expect(page.getByText("Enter your barangay.")).toHaveCount(0);
  });
});
