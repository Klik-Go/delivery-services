import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { authStackConfigured, signedInStaff, sql } from "./support/auth";

// Phase 14.2b: the admin canvas's Orders, Sales, Riders, Merchants and Payouts screens, phone and
// desktop, light and dark. Nothing is deleted: the Delete action cancels, suspends, reverses or
// holds, with a reason.
const SHOTS = process.env.E2E_SCREENSHOT_DIR;

async function seriousViolations(page: Page): Promise<unknown[]> {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    // Leaflet's map tiles are decorative images drawn by the library.
    .exclude(".leaflet-container")
    .analyze();
  return results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
}

async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

interface Screen {
  readonly path: string;
  readonly slug: string;
  readonly heading: string;
  readonly tabs: readonly string[];
  readonly create: string;
  readonly dialog: string;
}

const SCREENS: readonly Screen[] = [
  {
    path: "/admin/orders",
    slug: "orders",
    heading: "Orders",
    tabs: ["All", "Live", "Scheduled", "Delivered", "Cancelled"],
    create: "Create manual order",
    dialog: "Create manual order",
  },
  {
    path: "/admin/sales",
    slug: "sales",
    heading: "Sales",
    tabs: ["All", "Paid", "Pending", "Refunded", "Adjustments"],
    create: "Record adjustment",
    dialog: "Record adjustment",
  },
  {
    path: "/admin/riders",
    slug: "riders",
    heading: "Riders",
    tabs: ["All", "Online", "Pending", "Suspended"],
    create: "Add rider",
    dialog: "Add rider",
  },
  {
    path: "/admin/stores",
    slug: "merchants",
    heading: "Merchants",
    tabs: ["All", "Active", "Pending review", "Suspended"],
    create: "Add merchant",
    dialog: "Add merchant",
  },
  {
    path: "/admin/finance",
    slug: "payouts",
    heading: "Payouts",
    tabs: ["All", "Scheduled", "Processing", "Paid", "On hold"],
    create: "Create payout",
    dialog: "Create payouts",
  },
];

test.describe("Feature: the console's record screens", () => {
  test.skip(!authStackConfigured(), "Needs the seeded database");

  for (const screen of SCREENS) {
    test(`an admin works the ${screen.slug} list: tabs, details and the create form`, async ({
      page,
      context,
      baseURL,
    }, testInfo) => {
      const project = testInfo.project.name;
      const admin = await signedInStaff(baseURL ?? "", "admin", { fullName: "Jha Reyes" });
      await context.addCookies((await admin.storageState()).cookies);

      await page.goto(screen.path);
      await expect(page.getByRole("heading", { level: 1, name: screen.heading })).toBeVisible();
      const tabs = page.getByRole("tablist");
      for (const name of screen.tabs)
        await expect(tabs.getByRole("tab", { name: new RegExp(`^${name}`) })).toBeVisible();
      await expect(page.getByRole("link", { name: "Export CSV" })).toHaveAttribute(
        "href",
        new RegExp(`^/api/admin/console/${screen.slug}/export`),
      );
      await expect(page.getByRole("status").filter({ hasText: "Loading" })).toHaveCount(0);
      expect(await seriousViolations(page)).toEqual([]);
      await shot(page, `phase-14-${screen.slug}-light-${project}`);

      const view = page.getByRole("button", { name: /^View: / }).first();
      if (await view.count()) {
        await view.click();
        const drawer = page.getByRole("dialog");
        await expect(drawer).toBeVisible();
        expect(await seriousViolations(page)).toEqual([]);
        await shot(page, `phase-14-${screen.slug}-details-light-${project}`);
        await page.keyboard.press("Escape");
        await expect(drawer).toBeHidden();
      }

      await page.getByRole("button", { name: screen.create }).first().click();
      const form = page.getByRole("dialog", { name: screen.dialog });
      await expect(form).toBeVisible();
      expect(await seriousViolations(page)).toEqual([]);
      await shot(page, `phase-14-${screen.slug}-create-light-${project}`);
      await form.getByRole("button", { name: "Cancel" }).click();
      await expect(form).toBeHidden();

      await page.getByTestId("theme-toggle").click();
      await expect(page.locator("html")).toHaveClass(/\bdark\b/);
      expect(await seriousViolations(page)).toEqual([]);
      await shot(page, `phase-14-${screen.slug}-dark-${project}`);
      await page.getByTestId("theme-toggle").click();
      await admin.dispose();
    });
  }

  test("an admin books a credit to a store from Sales, then reverses it", async ({
    page,
    context,
    baseURL,
  }) => {
    const admin = await signedInStaff(baseURL ?? "", "admin", { fullName: "Jha Reyes" });
    await context.addCookies((await admin.storageState()).cookies);
    const reason = `E2E goodwill credit ${String(Date.now())}`;

    await page.goto("/admin/sales");
    await page.getByRole("button", { name: "Record adjustment" }).first().click();
    const form = page.getByRole("dialog", { name: "Record adjustment" });
    await form.getByLabel("Find the store").fill("Kape");
    await form.getByLabel("Who").selectOption({ label: "Kape't Tinapay · Makati City" });
    await form.getByLabel("Amount (₱)").fill("25");
    await form.getByLabel("Reason").fill(reason);
    await form.getByRole("button", { name: "Save adjustment" }).click();
    await expect(form).toBeHidden();
    await expect(page.getByRole("status").filter({ hasText: /ADJ-\d+ recorded/ })).toBeVisible();

    await page.getByRole("tab", { name: /^Adjustments/ }).click();
    await page.getByRole("searchbox", { name: "Search sales" }).fill("Kape");
    const reverse = page.getByRole("button", { name: /^Reverse adjustment: ADJ-/ }).first();
    await reverse.click();
    const confirm = page.getByRole("dialog", { name: /^Reverse ADJ-/ });
    await confirm.getByLabel("Reason").fill("Booked by the e2e run");
    await confirm.getByRole("button", { name: "Reverse adjustment" }).click();
    await expect(confirm).toBeHidden();

    const rows = await sql(
      `select count(*)::int as n from public.ledger_adjustments
        where reason = $1 or reverses_id in (select id from public.ledger_adjustments where reason = $1)`,
      [reason],
    );
    expect((rows.rows[0] as { n: number }).n).toBe(2);
    await admin.dispose();
  });

  test("an admin suspends a store with a reason and reactivates it from the drawer", async ({
    page,
    context,
    baseURL,
  }) => {
    const admin = await signedInStaff(baseURL ?? "", "admin", { fullName: "Jha Reyes" });
    await context.addCookies((await admin.storageState()).cookies);

    await page.goto("/admin/stores");
    await page.getByRole("searchbox", { name: "Search merchants" }).fill("Merienda");
    await page.getByRole("button", { name: "Suspend: Merienda Corner" }).first().click();
    const confirm = page.getByRole("dialog", { name: "Suspend Merienda Corner?" });
    await confirm.getByLabel("Reason (the owner sees this)").fill("Health permit expired");
    await confirm.getByRole("button", { name: "Suspend" }).click();
    await expect(page.getByText("Merienda Corner is suspended.")).toBeVisible();

    await page.getByRole("tab", { name: /^Suspended/ }).click();
    await page.getByRole("button", { name: "View: Merienda Corner" }).first().click();
    const drawer = page.getByRole("dialog").filter({ hasText: "Merienda Corner" });
    await expect(drawer.getByText("Reason on file: Health permit expired")).toBeVisible();
    await drawer.getByRole("button", { name: "Reactivate" }).click();
    await expect(page.getByText("Merienda Corner is active again.")).toBeVisible();
    await admin.dispose();
  });
});
