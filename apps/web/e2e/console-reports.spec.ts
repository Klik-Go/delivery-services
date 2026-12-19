import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { authStackConfigured, signedInStaff, sql } from "./support/auth";

// Phase 14.2e: the admin canvas's Reports screen, phone and desktop, light and dark: schedule a
// report, let the background job make it, download the file, run a report now, stop and restore.
const SHOTS = process.env.E2E_SCREENSHOT_DIR;
const CRON_SECRET = process.env.CRON_SECRET;

async function seriousViolations(page: Page): Promise<unknown[]> {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  return results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
}

/** Full-page for lists; the viewport for drawers and dialogs (fixed layers stitch badly). */
async function shot(page: Page, name: string, fullPage = true): Promise<void> {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
}

const suffix = (project: string): string =>
  `${project === "desktop-chrome" ? "D" : "M"}${String(Date.now() % 100000)}`;

test.describe("Feature: reports and scheduled reports", () => {
  test.skip(!authStackConfigured(), "Needs the seeded database");

  test("an admin schedules a report, the job makes it, and they download the file", async ({
    page,
    context,
    baseURL,
  }, testInfo) => {
    test.skip(!CRON_SECRET, "Needs CRON_SECRET to run the background job");
    const project = testInfo.project.name;
    const name = `Rider board ${suffix(project)}`;
    const adminName = `Jha ${suffix(project)}`;
    const admin = await signedInStaff(baseURL ?? "", "admin", { fullName: adminName });
    await context.addCookies((await admin.storageState()).cookies);

    try {
      await page.goto("/admin/reports");
      await expect(page.getByRole("heading", { level: 1, name: "Reports" })).toBeVisible();
      const tabs = page.getByRole("tablist");
      for (const tab of ["All", "Daily", "Weekly", "Monthly", "Stopped"])
        await expect(tabs.getByRole("tab", { name: new RegExp(`^${tab}`) })).toBeVisible();
      await expect(page.getByTestId("report-catalog").getByRole("listitem")).toHaveCount(6);
      await expect(page.getByRole("link", { name: "Export CSV" })).toHaveAttribute(
        "href",
        /^\/api\/admin\/console\/reports\/export/,
      );
      await expect(page.getByRole("status").filter({ hasText: "Loading" })).toHaveCount(0);
      expect(await seriousViolations(page)).toEqual([]);
      await shot(page, `phase-14-reports-light-${project}`);

      // 1. Schedule the rider report from its card: weekly on Friday, Excel, to this admin.
      await page.getByRole("button", { name: "Schedule: Rider performance" }).click();
      const form = page.getByRole("dialog", { name: "New scheduled report" });
      await expect(form).toBeVisible();
      await form.getByLabel("Name").fill(name);
      await expect(form.getByLabel("Report")).toHaveValue("rider_performance");
      await form.getByLabel("Frequency").selectOption("weekly");
      await form.getByLabel("Day of the week").selectOption("5");
      await form.getByLabel("Time (Manila)").selectOption("6");
      await form.getByLabel("Format").selectOption("xlsx");
      await form.getByRole("checkbox", { name: adminName }).check();
      expect(await seriousViolations(page)).toEqual([]);
      await shot(page, `phase-14-reports-create-light-${project}`, false);
      await form.getByRole("button", { name: "Save scheduled report" }).click();
      await expect(form).toBeHidden();
      await expect(page.getByText(`${name} is scheduled`)).toBeVisible();

      await page.getByRole("searchbox").fill(name);
      await expect(
        page.getByText("Weekly, Friday, 6:00 AM").filter({ visible: true }).first(),
      ).toBeVisible();

      // 2. Make it due and run the background job, as pg_cron does every 30 seconds.
      await sql(
        `update public.report_schedules set next_run_at = now() - interval '1 minute' where name = $1`,
        [name],
      );
      const jobs = await page.request.post("/api/internal/jobs", {
        headers: { authorization: `Bearer ${CRON_SECRET ?? ""}` },
      });
      expect(jobs.ok()).toBe(true);

      // 3. The list shows it delivered; the drawer lists the file to download.
      await page.reload();
      await page.getByRole("searchbox").fill(name);
      await expect(page.getByText("Delivered").filter({ visible: true }).first()).toBeVisible({
        timeout: 20_000,
      });
      await page
        .getByRole("button", { name: `View: ${name}` })
        .first()
        .click();
      const drawer = page.getByRole("dialog");
      await expect(drawer.getByTestId("report-runs")).toBeVisible();
      expect(await seriousViolations(page)).toEqual([]);
      await shot(page, `phase-14-reports-details-light-${project}`, false);
      const downloading = page.waitForEvent("download");
      await drawer
        .getByRole("link", { name: /^Download the / })
        .first()
        .click();
      const file = await downloading;
      expect(file.suggestedFilename()).toMatch(/^klikgo-rider-performance-.*\.xlsx$/);
      const bytes = await readFile((await file.path()) ?? "");
      expect(bytes.subarray(0, 2).toString()).toBe("PK");
      await page.keyboard.press("Escape");
      await expect(drawer).toBeHidden();

      // 4. Stop it (Delete is reversible), find it under Stopped, then restore it.
      await page
        .getByRole("button", { name: `Stop: ${name}` })
        .first()
        .click();
      const stop = page.getByRole("dialog", { name: `Stop ${name}?` });
      await stop.getByLabel("Reason for the change").fill("Moving to the monthly pack");
      await stop.getByRole("button", { name: "Stop scheduled report" }).click();
      await expect(page.getByText(`${name} stopped`)).toBeVisible();
      await page.getByRole("tab", { name: /^Stopped/ }).click();
      await page
        .getByRole("button", { name: `View: ${name}` })
        .first()
        .click();
      await page.getByRole("dialog").getByRole("button", { name: "Restore" }).click();
      const restore = page.getByRole("dialog", { name: `Restore ${name}?` });
      await restore.getByLabel("Reason for the change").fill("Still needed weekly");
      await restore.getByRole("button", { name: "Restore" }).click();
      await expect(page.getByText(`${name} restored`)).toBeVisible();

      await page.getByTestId("theme-toggle").click();
      await expect(page.locator("html")).toHaveClass(/\bdark\b/);
      await page.getByRole("tab", { name: /^All/ }).click();
      await expect(page.getByRole("status").filter({ hasText: "Loading" })).toHaveCount(0);
      // The list dims while it refetches; check contrast once it settles.
      await expect(page.locator('section[aria-busy="true"]')).toHaveCount(0);
      expect(await seriousViolations(page)).toEqual([]);
      await shot(page, `phase-14-reports-dark-${project}`);
      await page.getByTestId("theme-toggle").click();
    } finally {
      await sql(
        `delete from public.report_runs where schedule_id in
           (select id from public.report_schedules where name = $1)`,
        [name],
      );
      await sql(`delete from public.report_schedules where name = $1`, [name]);
      await admin.dispose();
    }
  });

  test("an admin runs a report now for chosen days and downloads the PDF", async ({
    page,
    context,
    baseURL,
  }, testInfo) => {
    const project = testInfo.project.name;
    const admin = await signedInStaff(baseURL ?? "", "admin", { fullName: "Jha Reyes" });
    await context.addCookies((await admin.storageState()).cookies);
    try {
      await page.goto("/admin/reports");
      await page.getByRole("button", { name: "Run now: Sales summary" }).click();
      const dialog = page.getByRole("dialog", { name: "Run Sales summary" });
      await expect(dialog).toBeVisible();
      await dialog.getByLabel("Format").selectOption("pdf");
      expect(await seriousViolations(page)).toEqual([]);
      await shot(page, `phase-14-reports-run-light-${project}`, false);
      await dialog.getByRole("button", { name: "Make report" }).click();
      const ready = page.getByRole("dialog", { name: "Report ready" });
      await expect(ready).toBeVisible({ timeout: 20_000 });
      await shot(page, `phase-14-reports-ready-light-${project}`, false);
      const downloading = page.waitForEvent("download");
      await ready.getByRole("link", { name: "Download report" }).click();
      const file = await downloading;
      expect(file.suggestedFilename()).toMatch(/^klikgo-sales-summary-.*\.pdf$/);
      const bytes = await readFile((await file.path()) ?? "");
      expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
      await ready.getByRole("button", { name: "Done" }).click();
      await expect(ready).toBeHidden();

      // Days in the future are refused by the server, whatever the date picker allows.
      const refused = await admin.post("/api/admin/console/reports/run", {
        data: {
          kind: "sales_summary",
          format: "csv",
          zoneId: null,
          from: "2099-01-01",
          to: "2099-01-02",
        },
      });
      expect(refused.status()).toBe(400);
    } finally {
      await admin.dispose();
    }
  });

  test("a coordinator cannot open Reports", async ({ page, context, baseURL }) => {
    const makati = await sql("select id from public.zones where slug = 'makati'");
    const zoneId = (makati.rows[0] as { id: string } | undefined)?.id ?? "";
    const coordinator = await signedInStaff(baseURL ?? "", "coordinator", { zoneId });
    await context.addCookies((await coordinator.storageState()).cookies);
    try {
      await page.goto("/admin/reports");
      await expect(page.getByTestId("console-forbidden")).toBeVisible();
      expect((await coordinator.get("/api/admin/console/reports")).status()).toBe(403);
    } finally {
      await coordinator.dispose();
    }
  });
});
