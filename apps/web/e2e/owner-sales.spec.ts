import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test, type TestInfo } from "@playwright/test";
import { authStackConfigured, merchantIdByName, signedInMerchant } from "./support/auth";

// Phase 15.2: a store owner reads their Klik Go sales; branch staff never see them.
test.skip(!authStackConfigured(), "The seeded database is not configured for this run");

function deviceOf(testInfo: TestInfo): (typeof devices)[string] {
  return testInfo.project.name === "mobile-pixel-7"
    ? devices["Pixel 7"]
    : devices["Desktop Chrome"];
}

test("an owner of two stores opens their sales, changes the period and store, and gets the CSV", async ({
  browser,
  baseURL,
}, testInfo) => {
  // Two sign-ins, a full-page accessibility scan and three loads of the sales figures.
  test.setTimeout(60_000);
  // Other tests may add orders to these seeded stores, so figures are checked for shape, not value.
  const silog = await merchantIdByName("Silog Express");
  const merienda = await merchantIdByName("Merienda Corner");
  const owner = await signedInMerchant(baseURL ?? "", silog, "merchant_owner", [merienda]);
  const context = await browser.newContext({ ...deviceOf(testInfo), baseURL: baseURL ?? "" });
  await context.addCookies((await owner.storageState()).cookies);
  const page = await context.newPage();
  try {
    await page.goto(`/merchant?store=${silog}`);
    await page.getByRole("link", { name: /^Sales/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Sales" })).toBeVisible();
    await expect(page.getByTestId("kpi-gross")).toContainText("₱");
    await expect(page.getByText(/compared with the 7 days before/)).toBeVisible();

    const violations = (
      await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()
    ).violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(violations).toEqual([]);

    await page.getByLabel("Period", { exact: true }).selectOption("30d");
    await expect(page.getByText(/compared with the 30 days before/)).toBeVisible();

    const store = page.getByLabel("Store", { exact: true });
    await expect(store.getByRole("option")).toHaveCount(3);
    await store.selectOption(merienda);
    const download = page.getByRole("link", { name: "Download CSV" });
    await expect(download).toHaveAttribute("href", new RegExp(`period=30d&store=${merienda}`));

    const csv = await owner.get(`/api/merchant/sales/export?period=30d&store=${merienda}`);
    expect(csv.status()).toBe(200);
    expect(csv.headers()["content-disposition"]).toMatch(/klikgo-sales-.*\.csv/);
    expect(await csv.text()).toContain("Klik Go commission (PHP)");
  } finally {
    await context.close();
  }
});

test("branch staff don't get a Sales link and are turned away from the sales page", async ({
  browser,
  baseURL,
}, testInfo) => {
  const silog = await merchantIdByName("Silog Express");
  const staff = await signedInMerchant(baseURL ?? "", silog, "merchant_staff");
  const context = await browser.newContext({ ...deviceOf(testInfo), baseURL: baseURL ?? "" });
  await context.addCookies((await staff.storageState()).cookies);
  const page = await context.newPage();
  try {
    await page.goto(`/merchant?store=${silog}`);
    await expect(page.getByRole("link", { name: /Orders/ }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: /^Sales/ })).toHaveCount(0);

    await page.goto("/merchant/sales");
    await expect(page.getByText("Only the store owner sees sales.")).toBeVisible();
    expect((await staff.get("/api/merchant/sales")).status()).toBe(403);
  } finally {
    await context.close();
  }
});
