import { randomInt } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test, type Page } from "@playwright/test";
import { authStackConfigured, signedInStaff } from "./support/auth";

// Phase 14.11: an admin adds a number to the beta list and takes it off again. The switch is
// left alone here: turning it on would refuse the test code to other tests running alongside.
const SHOTS = process.env.E2E_SCREENSHOT_DIR;

test.skip(!authStackConfigured(), "Needs the seeded database");

async function seriousViolations(page: Page): Promise<unknown[]> {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  return results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
}

test("an admin adds a beta tester number and removes it again", async ({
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

  const last = String(randomInt(1000, 10_000));
  const typed = `0917 556 ${last}`;
  const e164 = `+63917556${last}`;

  await page.goto("/admin/beta-testers");
  await expect(page.getByRole("heading", { level: 1, name: "Beta testers" })).toBeVisible();
  await expect(page.getByTestId("beta-switch-state")).toBeVisible();

  await page.getByLabel("Mobile number").fill(typed);
  await page.getByLabel("Label").fill("E2E tester");
  await page.getByRole("button", { name: "Add to the beta list" }).click();
  await expect(page.getByText(`${typed} is on the beta list.`)).toBeVisible();

  const row = page.locator(`[data-beta-tester="${e164}"]`);
  await expect(row).toContainText("E2E tester");
  await expect(row).toContainText("Not signed in yet");
  expect(await seriousViolations(page)).toEqual([]);
  if (SHOTS)
    await page.screenshot({
      path: `${SHOTS}/phase-14-beta-testers-${testInfo.project.name}.png`,
      fullPage: true,
    });

  await row.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(row).toContainText("Their account and orders stay");
  await row.getByRole("button", { name: "Yes, remove" }).click();
  await expect(row).toHaveCount(0);
  await context.close();
});
