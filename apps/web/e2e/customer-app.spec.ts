import { randomInt } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { agreeIfAsked, authStackConfigured } from "./support/auth";

// Phase 14.3 customer app: the inbox, transactions, Get help web view and Account, each in
// light and dark, with no serious accessibility violations.
const SHOTS = process.env.E2E_SCREENSHOT_DIR;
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
  test("opens the support page in the app, with Done and a 911 line", async ({
    page,
  }, testInfo) => {
    await page.goto("/");
    await page.goto("/support");
    await expect(page.getByRole("heading", { level: 1, name: "KlikGo Support" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Call 911 first." })).toHaveAttribute(
      "href",
      "tel:911",
    );
    // No support URL in this run: a placeholder, never a broken frame.
    await expect(page.getByTestId("support-not-set")).toBeVisible();
    await inBothThemes(page, "support", testInfo.project.name, async () => {
      await expect(page.getByTestId("support-done")).toBeVisible();
    });
    await page.getByTestId("support-done").click();
    await expect(page).toHaveURL(/\/$/);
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
});
