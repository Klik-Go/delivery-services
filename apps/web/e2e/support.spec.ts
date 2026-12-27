import { randomInt } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test, type Page } from "@playwright/test";
import { agreeIfAsked, authStackConfigured, signedInStaff } from "./support/auth";

// Phase 14.5: a customer writes to KlikGo support from Get help, and an admin sees the message
// in the console's Support inbox. No Google Sheet is set up in this run, so the copy is off.
const SHOTS = process.env.E2E_SCREENSHOT_DIR;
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

async function inBothThemes(page: Page, name: string, project: string): Promise<void> {
  for (const theme of ["light", "dark"] as const) {
    await page.context().addCookies([{ name: "kg_theme", value: theme, url: page.url() }]);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);
    if (SHOTS)
      await page.screenshot({
        path: `${SHOTS}/phase-14-${name}-${theme}-${project}.png`,
        fullPage: true,
      });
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

test("a customer sends a message from Get help and an admin sees it in the Support inbox", async ({
  page,
  browser,
  baseURL,
}, testInfo) => {
  await signIn(page, "/support");
  await expect(
    page.getByRole("heading", { level: 2, name: "Message KlikGo Support" }),
  ).toBeVisible();
  await expect(page.getByTestId("support-mine-empty")).toBeVisible();
  await inBothThemes(page, "support-form", testInfo.project.name);

  const send = page.getByTestId("support-send");
  await expect(send).toBeDisabled();
  await page.getByTestId("support-topic-account").click();
  const text = `How do I change my number? (${String(randomInt(0, 1_000_000))})`;
  await page.getByLabel("Your message", { exact: true }).fill(text);
  await send.click();
  await expect(page.getByTestId("support-sent")).toBeVisible();
  const reference = (await page.getByTestId("support-sent").textContent())?.match(
    /SUP-[A-Z0-9]{6}/,
  )?.[0];
  expect(reference).toBeTruthy();
  await expect(page.getByTestId("support-mine")).toContainText(reference ?? "");

  const admin = await signedInStaff(baseURL ?? "", "admin");
  const context = await browser.newContext({
    ...(testInfo.project.name === "desktop-chrome" ? {} : devices["Pixel 7"]),
    baseURL: baseURL ?? "",
  });
  await context.addCookies((await admin.storageState()).cookies);
  const inbox = await context.newPage();
  await inbox.goto("/admin/support");
  await expect(inbox.getByRole("heading", { level: 1, name: "Support messages" })).toBeVisible();
  const card = inbox
    .getByTestId("console-support")
    .locator("tr, li")
    .filter({ visible: true })
    .filter({ hasText: reference ?? "" });
  await expect(card).toContainText("Sheet not set up");
  expect(await seriousViolations(inbox)).toEqual([]);
  if (SHOTS)
    await inbox.screenshot({
      path: `${SHOTS}/phase-14-support-inbox-${testInfo.project.name}.png`,
      fullPage: true,
    });
  await inbox.getByRole("button", { name: `View: ${reference ?? ""}` }).click();
  const drawer = inbox.getByRole("dialog");
  await expect(drawer).toContainText(text);
  expect(await seriousViolations(inbox)).toEqual([]);
  if (SHOTS)
    await inbox.screenshot({
      path: `${SHOTS}/phase-14-support-details-${testInfo.project.name}.png`,
    });
  await drawer.getByLabel("What did you do?").fill("Texted them the steps");
  await drawer.getByRole("button", { name: "Mark as done" }).click();
  await expect(drawer).toBeHidden();
  await expect(card).toHaveCount(0);
  await context.close();
});
