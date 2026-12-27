import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test, type Page } from "@playwright/test";
import { authStackConfigured, signedInStaff } from "./support/auth";

// Phase 14.10: an admin finds the points settings with "Launch points" off and the totals
// recorded so far. The switch is left alone here: turning it on would show points to customers
// in other tests running alongside.
const SHOTS = process.env.E2E_SCREENSHOT_DIR;

test.skip(!authStackConfigured(), "Needs the seeded database");

async function seriousViolations(page: Page): Promise<unknown[]> {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  return results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
}

test("an admin sees points recorded but not yet launched", async ({
  browser,
  baseURL,
}, testInfo) => {
  const admin = await signedInStaff(baseURL ?? "", "admin");
  const context = await browser.newContext({
    ...(testInfo.project.name === "desktop-chrome" ? {} : devices["Pixel 7"]),
    baseURL: baseURL ?? "",
  });
  await context.addCookies((await admin.storageState()).cookies);
  const page = await context.newPage();

  await page.goto("/admin/settings");
  const card = page.locator('[data-flag="points"]');
  await expect(card.getByRole("heading", { name: "Points and tiers" })).toBeVisible();
  await expect(card.getByLabel("Launch points")).not.toBeChecked();
  await expect(card.getByLabel("Items needed for 1 point")).toHaveValue("10");
  await expect(card.getByLabel("Silver from")).toHaveValue("500");
  await expect(card.getByLabel("Gold from")).toHaveValue("1500");
  const totals = card.getByTestId("points-totals");
  await expect(totals).toContainText("recorded for");
  await expect(totals).toContainText("Customers can't see points yet.");

  await card.scrollIntoViewIfNeeded();
  expect(await seriousViolations(page)).toEqual([]);
  if (SHOTS)
    await card.screenshot({ path: `${SHOTS}/phase-14-10-points-${testInfo.project.name}.png` });
  await context.close();
  await admin.dispose();
});
