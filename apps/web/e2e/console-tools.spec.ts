import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { authStackConfigured, signedInStaff, sql } from "./support/auth";

// Phase 14.2f: the console's tool pages (Support messages, Low ratings, Invites, System status,
// Pilot KPIs, Settings) in the records look, phone and desktop, light and dark.
const SHOTS = process.env.E2E_SCREENSHOT_DIR;

async function seriousViolations(page: Page): Promise<unknown[]> {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  return results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
}

async function shot(page: Page, name: string, fullPage = true): Promise<void> {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
}

/** Waits until the page has its data and no list is dimmed for a refetch. */
async function settled(page: Page): Promise<void> {
  await expect(
    page.getByRole("status").filter({ hasText: /Loading|Checking|Working/ }),
  ).toHaveCount(0);
  await expect(page.locator('section[aria-busy="true"]')).toHaveCount(0);
}

const PAGES = [
  {
    path: "/admin/support",
    heading: "Support messages",
    slug: "support",
    kpis: "Support message figures",
    kpi: "To answer",
  },
  {
    path: "/admin/tickets",
    heading: "Low ratings",
    slug: "ratings",
    kpis: "Low rating figures",
    kpi: "To follow up",
  },
  {
    path: "/admin/invites",
    heading: "Invites",
    slug: "invites",
    kpis: "Invite figures",
    kpi: "Codes made",
  },
  {
    path: "/admin/system",
    heading: "System status",
    slug: "system",
    kpis: "System figures",
    kpi: "Background jobs",
  },
  {
    path: "/admin/kpis",
    heading: "KPIs",
    slug: "kpis",
    kpis: "Headline figures",
    kpi: "Orders today",
  },
  {
    path: "/admin/settings",
    heading: "Settings",
    slug: "settings",
    kpis: "Settings figures",
    kpi: "Business settings",
  },
] as const;

test.describe("Feature: the console's tool pages in the records look", () => {
  test.skip(!authStackConfigured(), "Needs the seeded database");

  test("an admin opens each tool page in light and dark", async ({
    page,
    context,
    baseURL,
  }, testInfo) => {
    const project = testInfo.project.name;
    const admin = await signedInStaff(baseURL ?? "", "admin");
    await context.addCookies((await admin.storageState()).cookies);
    try {
      for (const tool of PAGES) {
        await page.goto(tool.path);
        await expect(page.getByRole("heading", { level: 1, name: tool.heading })).toBeVisible();
        await settled(page);
        await expect(
          page.getByRole("region", { name: tool.kpis }).getByText(tool.kpi, { exact: true }),
        ).toBeVisible();
        expect(await seriousViolations(page)).toEqual([]);
        await shot(page, `phase-14-tools-${tool.slug}-light-${project}`);
      }

      await page.getByTestId("theme-toggle").click();
      await expect(page.locator("html")).toHaveClass(/\bdark\b/);
      for (const tool of PAGES) {
        await page.goto(tool.path);
        await expect(page.getByRole("heading", { level: 1, name: tool.heading })).toBeVisible();
        await settled(page);
        expect(await seriousViolations(page)).toEqual([]);
        await shot(page, `phase-14-tools-${tool.slug}-dark-${project}`);
      }
      await page.getByTestId("theme-toggle").click();
      await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
    } finally {
      await admin.dispose();
    }
  });

  test("an admin finds a setting, saves it, and opens the waitlist form", async ({
    page,
    context,
    baseURL,
  }, testInfo) => {
    const project = testInfo.project.name;
    const admin = await signedInStaff(baseURL ?? "", "admin");
    await context.addCookies((await admin.storageState()).cookies);
    try {
      await page.goto("/admin/settings");
      await settled(page);
      const cards = page.locator("[data-flag]");
      const all = await cards.count();
      expect(all).toBeGreaterThan(1);
      await page.getByRole("searchbox", { name: "Search settings" }).fill("dispatch");
      await expect(page.locator('[data-flag="dispatch"]')).toBeVisible();
      await expect.poll(() => cards.count()).toBeLessThan(all);
      // Saving without a change keeps the value and says so.
      const before = await sql("select rollout, enabled from public.feature_flags where key = $1", [
        "dispatch",
      ]);
      await page.locator('[data-flag="dispatch"]').getByRole("button", { name: "Save" }).click();
      await expect(page.getByRole("status").filter({ hasText: "saved" })).toBeVisible();
      const after = await sql("select rollout, enabled from public.feature_flags where key = $1", [
        "dispatch",
      ]);
      expect(after.rows[0]).toEqual(before.rows[0]);
      await page.getByRole("searchbox", { name: "Search settings" }).fill("zzz-nothing");
      await expect(page.getByText("No settings match your search.")).toBeVisible();

      await page.goto("/admin/invites");
      await settled(page);
      await page.getByRole("button", { name: "Invite the waitlist" }).click();
      const form = page.getByRole("dialog", { name: "Invite the waitlist" });
      await expect(form.getByLabel("How many people")).toHaveValue("10");
      expect(await seriousViolations(page)).toEqual([]);
      await shot(page, `phase-14-tools-invites-waitlist-light-${project}`, false);
      await form.getByRole("button", { name: "Cancel" }).click();
      await expect(form).toBeHidden();
      await page.getByRole("tab", { name: /^Used/ }).click();
      await expect(page.getByRole("tab", { name: /^Used/ })).toHaveAttribute(
        "aria-selected",
        "true",
      );
    } finally {
      await admin.dispose();
    }
  });

  test("a coordinator can open Support messages but not Invites or Settings", async ({
    page,
    context,
    baseURL,
  }) => {
    const makati = await sql("select id from public.zones where slug = 'makati'");
    const zoneId = (makati.rows[0] as { id: string } | undefined)?.id ?? "";
    const coordinator = await signedInStaff(baseURL ?? "", "coordinator", { zoneId });
    await context.addCookies((await coordinator.storageState()).cookies);
    try {
      await page.goto("/admin/support");
      await expect(page.getByRole("heading", { level: 1, name: "Support messages" })).toBeVisible();
      await page.goto("/admin/invites");
      await expect(page.getByTestId("console-forbidden")).toBeVisible();
      await page.goto("/admin/settings");
      await expect(page.getByTestId("console-forbidden")).toBeVisible();
    } finally {
      await coordinator.dispose();
    }
  });
});
