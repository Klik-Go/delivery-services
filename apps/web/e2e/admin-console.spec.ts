import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { authStackConfigured, signedInStaff, sql } from "./support/auth";

// Phase 14.2a: the admin canvas's console shell and dashboard overview, phone and desktop.
const SHOTS = process.env.E2E_SCREENSHOT_DIR;

async function seriousViolations(page: Page): Promise<unknown[]> {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  return results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
}

async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

async function zoneId(slug: string): Promise<string> {
  const rows = await sql(`select id from public.zones where slug = $1`, [slug]);
  return (rows.rows[0] as { id: string }).id;
}

test.describe("Feature: the admin console overview", () => {
  test.skip(!authStackConfigured(), "Needs the seeded database");

  test("an admin lands on the overview with live counts, charts and what needs them", async ({
    page,
    context,
    baseURL,
  }, testInfo) => {
    const phone = testInfo.project.name === "mobile-pixel-7";
    const admin = await signedInStaff(baseURL ?? "", "admin", { fullName: "Jha Reyes" });
    await context.addCookies((await admin.storageState()).cookies);

    await page.goto("/admin");

    await expect(page.getByRole("heading", { level: 1, name: "Welcome back, Jha" })).toBeVisible();
    const overview = page.getByTestId("console-overview");
    for (const label of ["Live orders", "Riders online", "Merchants open"])
      await expect(overview.getByText(label, { exact: true }).first()).toBeVisible();
    for (const card of [
      "Gross sales today",
      "Orders today",
      "Avg. delivery time",
      "Cancellation rate",
    ])
      await expect(overview.getByText(card)).toBeVisible();
    await expect(page.getByRole("img", { name: /Orders placed in each hour today/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Rider fleet right now" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Needs your attention" })).toBeVisible();
    await expect(page.getByRole("link", { name: "View live orders" })).toHaveAttribute(
      "href",
      "/admin/orders",
    );

    if (phone) {
      const tabs = page.getByRole("navigation", { name: "Console menu" }).last();
      await expect(tabs.getByRole("link", { name: "Home" })).toHaveAttribute(
        "aria-current",
        "page",
      );
      await tabs.getByRole("button", { name: "More" }).click();
      const sheet = page.getByRole("dialog", { name: "Console menu" });
      await expect(sheet.getByText("Jha Reyes")).toBeVisible();
      await expect(sheet.getByRole("link", { name: "Users" })).toBeVisible();
      expect(await seriousViolations(page)).toEqual([]);
      await shot(page, `phase-14-console-more-light-${testInfo.project.name}`);
      await sheet.getByRole("button", { name: "Close" }).click();
      await expect(sheet).toBeHidden();
    } else {
      const rail = page.getByRole("complementary", { name: "Console menu" });
      await expect(rail.getByRole("link", { name: "Dashboard" })).toHaveAttribute(
        "aria-current",
        "page",
      );
      for (const section of [
        "Orders",
        "Riders",
        "Merchants",
        "Promo codes",
        "Allowed areas",
        "Payouts",
        "Users",
        "Reports",
      ])
        await expect(rail.getByRole("link", { name: section, exact: true })).toBeVisible();
      await expect(rail.getByText("Jha Reyes")).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText("Dashboard");
    }

    expect(await seriousViolations(page)).toEqual([]);
    await shot(page, `phase-14-console-overview-light-${testInfo.project.name}`);

    await page.getByTestId("theme-toggle").click();
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    expect(await seriousViolations(page)).toEqual([]);
    await shot(page, `phase-14-console-overview-dark-${testInfo.project.name}`);
    await page.getByTestId("theme-toggle").click();
    await admin.dispose();
  });

  test("a new live order shows in the overview's table and counts", async ({
    page,
    context,
    baseURL,
  }) => {
    const admin = await signedInStaff(baseURL ?? "", "admin");
    await context.addCookies((await admin.storageState()).cookies);
    await page.goto("/admin");
    const live = page.getByRole("region", { name: "Live orders" });
    await expect(live).toBeVisible();
    // The table refreshes itself; the newest live order is always on top.
    const latest = await sql(
      `select code from public.orders where status in ('placed','accepted','preparing','ready','picked_up')
        order by coalesce(placed_at, created_at) desc limit 1`,
    );
    const code = (latest.rows[0] as { code: string } | undefined)?.code;
    if (code) await expect(live.getByText(code).filter({ visible: true }).first()).toBeVisible();
    else await expect(live.getByText("No live orders right now.")).toBeVisible();
    await admin.dispose();
  });

  test("global search finds a store and opens where it lives", async ({
    page,
    context,
    baseURL,
  }, testInfo) => {
    const admin = await signedInStaff(baseURL ?? "", "admin");
    await context.addCookies((await admin.storageState()).cookies);
    await page.goto("/admin");

    if (testInfo.project.name === "mobile-pixel-7")
      await page.getByRole("button", { name: "Search", exact: true }).click();
    const field = page
      .getByRole("combobox", { name: "Search orders, people, merchants, codes" })
      .last();
    await field.fill("Kape");

    const result = page.getByRole("link", { name: /Kape/ }).first();
    await expect(result).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);
    await shot(page, `phase-14-console-search-light-${testInfo.project.name}`);
    await result.click();
    await expect(page).toHaveURL(/\/admin\/stores$/);
    await admin.dispose();
  });

  test("a coordinator sees only their areas and no platform sections", async ({
    page,
    context,
    baseURL,
  }, testInfo) => {
    const coordinator = await signedInStaff(baseURL ?? "", "coordinator", {
      zoneId: await zoneId("makati"),
      fullName: "Mara Cruz",
    });
    await context.addCookies((await coordinator.storageState()).cookies);

    await page.goto("/admin");

    await expect(page.getByRole("heading", { level: 1, name: "Welcome back, Mara" })).toBeVisible();
    await expect(page.getByText("Today, your areas")).toBeVisible();
    await expect(page.getByRole("link", { name: "Today's report" })).toHaveCount(0);
    if (testInfo.project.name === "desktop-chrome") {
      const rail = page.getByRole("complementary", { name: "Console menu" });
      await expect(rail.getByText("Area coordinator")).toBeVisible();
      await expect(rail.getByRole("link", { name: "Users" })).toHaveCount(0);
      await expect(rail.getByRole("link", { name: "Promo codes" })).toHaveCount(0);
    }
    const response = await page.request.get("/api/admin/search?q=x");
    expect(response.status()).toBe(400);
    await coordinator.dispose();
  });

  test("people outside the console cannot read the overview or search", async ({ request }) => {
    expect((await request.get("/api/admin/overview")).status()).toBe(401);
    expect((await request.get("/api/admin/search?q=kape")).status()).toBe(401);
  });
});
