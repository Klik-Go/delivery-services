import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { authStackConfigured, signedInStaff, sql } from "./support/auth";

// Phase 14.2d: the admin canvas's Users, Roles and permissions, and Activity logs screens, phone
// and desktop, light and dark; and a custom role that narrows an admin to some console sections.
const SHOTS = process.env.E2E_SCREENSHOT_DIR;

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

interface Screen {
  readonly path: string;
  readonly slug: string;
  readonly list: string;
  readonly heading: string;
  readonly tabs: readonly string[];
  readonly create: { readonly button: string; readonly dialog: string } | null;
}

const SCREENS: readonly Screen[] = [
  {
    path: "/admin/users",
    slug: "users",
    list: "users",
    heading: "Users",
    tabs: ["All", "Admins", "Merchant staff", "Riders", "Invited", "Disabled"],
    create: { button: "Invite user", dialog: "Invite a user" },
  },
  {
    path: "/admin/roles",
    slug: "roles",
    list: "roles",
    heading: "Roles and permissions",
    tabs: ["All", "Built-in", "Custom", "Archived"],
    create: { button: "Add role", dialog: "Add a role" },
  },
  {
    path: "/admin/logs",
    slug: "logs",
    list: "logs",
    heading: "Activity logs",
    tabs: ["All", "Admin changes", "Sign-ins", "Warnings", "Critical"],
    create: null,
  },
];

const suffix = (project: string): string =>
  `${project === "desktop-chrome" ? "D" : "M"}${String(Date.now() % 100000)}`;

test.describe("Feature: users, roles and activity logs", () => {
  test.skip(!authStackConfigured(), "Needs the seeded database");

  for (const screen of SCREENS) {
    test(`an admin works the ${screen.slug} list: tabs, details and forms`, async ({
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
        new RegExp(`^/api/admin/console/${screen.list}/export`),
      );
      await expect(page.getByRole("status").filter({ hasText: "Loading" })).toHaveCount(0);
      expect(await seriousViolations(page)).toEqual([]);
      await shot(page, `phase-14-${screen.slug}-light-${project}`);

      await page
        .getByRole("button", { name: /^View: / })
        .first()
        .click();
      const drawer = page.getByRole("dialog");
      await expect(drawer).toBeVisible();
      await expect(drawer.getByRole("status").filter({ hasText: "Loading" })).toHaveCount(0);
      expect(await seriousViolations(page)).toEqual([]);
      await shot(page, `phase-14-${screen.slug}-details-light-${project}`, false);
      await page.keyboard.press("Escape");
      await expect(drawer).toBeHidden();

      if (screen.create) {
        await page.getByRole("button", { name: screen.create.button }).first().click();
        const form = page.getByRole("dialog", { name: screen.create.dialog });
        await expect(form).toBeVisible();
        expect(await seriousViolations(page)).toEqual([]);
        await shot(page, `phase-14-${screen.slug}-create-light-${project}`, false);
        await form.getByRole("button", { name: "Cancel" }).click();
        await expect(form).toBeHidden();
      }

      await page.getByTestId("theme-toggle").click();
      await expect(page.locator("html")).toHaveClass(/\bdark\b/);
      expect(await seriousViolations(page)).toEqual([]);
      await shot(page, `phase-14-${screen.slug}-dark-${project}`);
      await page.getByTestId("theme-toggle").click();
      await admin.dispose();
    });
  }

  test("a custom role narrows an admin to the sections it keeps, and disabling ends their access", async ({
    page,
    context,
    browser,
    baseURL,
  }, testInfo) => {
    const project = testInfo.project.name;
    const tag = suffix(project);
    const roleName = `Marketing ${tag}`;
    const helperName = `Mara ${tag}`;
    const admin = await signedInStaff(baseURL ?? "", "admin", { fullName: "Jha Reyes" });
    const helper = await signedInStaff(baseURL ?? "", "admin", { fullName: helperName });
    await context.addCookies((await admin.storageState()).cookies);

    try {
      // 1. Add a role on the admin base with only promo codes and product tags.
      await page.goto("/admin/roles");
      await page.getByRole("button", { name: "Add role" }).first().click();
      const form = page.getByRole("dialog", { name: "Add a role" });
      await form.getByLabel("Role name").fill(roleName);
      await form.getByLabel("View Promo codes").check();
      await form.getByLabel("Edit Promo codes").check();
      await form.getByLabel("View Product tags").check();
      await shot(page, `phase-14-roles-matrix-light-${project}`, false);
      await form.getByRole("button", { name: "Save role" }).click();
      await expect(form).toBeHidden();
      await expect(page.getByText(`${roleName} added.`)).toBeVisible();

      // 2. Give the second admin that role from the Users screen.
      await page.goto("/admin/users");
      await page.getByRole("searchbox").fill(helperName);
      await page.getByRole("button", { name: `Edit: ${helperName}` }).click();
      const edit = page.getByRole("dialog", { name: `Edit ${helperName}` });
      await edit.getByLabel(/^Console access as Admin/).selectOption({ label: roleName });
      await edit.getByLabel("Reason").fill("Runs marketing only");
      await edit.getByRole("button", { name: "Save changes" }).click();
      await expect(edit).toBeHidden();

      // 3. The narrowed admin keeps promo codes, loses orders (page, nav and API).
      const narrowed = await browser.newContext();
      await narrowed.addCookies((await helper.storageState()).cookies);
      const helperPage = await narrowed.newPage();
      await helperPage.goto("/admin/promos");
      await expect(helperPage.getByTestId("console-promos")).toBeVisible();
      await expect(helperPage.getByRole("button", { name: "Create code" })).toHaveCount(0);
      await expect(helperPage.getByRole("link", { name: "Orders", exact: true })).toHaveCount(0);
      await helperPage.goto("/admin/orders");
      await expect(helperPage.getByTestId("console-forbidden")).toBeVisible();
      const refused = await helper.get("/api/admin/console/orders");
      expect(refused.status()).toBe(403);

      // 4. Disabling ends their access on the next request.
      await page.getByRole("button", { name: `Disable: ${helperName}` }).click();
      const confirm = page.getByRole("dialog", { name: `Disable ${helperName}?` });
      await confirm.getByLabel("Reason").fill("Left the team");
      await confirm.getByRole("button", { name: "Disable" }).click();
      await expect(page.getByText(`${helperName} disabled.`)).toBeVisible();
      expect((await helper.get("/api/admin/console/promos")).status()).toBeGreaterThanOrEqual(401);
      await narrowed.close();

      // 5. The activity log shows the role change and the disable, with the reason.
      await page.goto("/admin/logs");
      await page.getByRole("searchbox").fill(roleName);
      await page
        .getByRole("button", { name: /^View: Created a role/ })
        .first()
        .click();
      const details = page.getByRole("dialog");
      await expect(details.getByText(roleName)).toBeVisible();
      await expect(details.getByTestId("log-changes")).toBeVisible();
      await shot(page, `phase-14-logs-what-changed-light-${project}`, false);
    } finally {
      await sql(
        `update public.user_roles set console_role_id = null
          where console_role_id in (select id from public.console_roles where name = $1)`,
        [roleName],
      );
      await sql(`delete from public.console_roles where name = $1`, [roleName]);
      await admin.dispose();
      await helper.dispose();
    }
  });

  test("a ready-made Riders admin is read-only on Roles, and narrows an admin to riders", async ({
    page,
    context,
    browser,
    baseURL,
  }, testInfo) => {
    const project = testInfo.project.name;
    const helperName = `Rina ${suffix(project)}`;
    const admin = await signedInStaff(baseURL ?? "", "admin", { fullName: "Jha Reyes" });
    const helper = await signedInStaff(baseURL ?? "", "admin", { fullName: helperName });
    await context.addCookies((await admin.storageState()).cookies);

    try {
      // 1. Phase 14.7: each section has a ready-made role, listed with the built-in ones.
      await page.goto("/admin/roles");
      await page.getByRole("tab", { name: /^Built-in/ }).click();
      await page.getByRole("searchbox").fill("Riders admin");
      await expect(page.getByRole("button", { name: "Edit: Riders admin" })).toHaveCount(0);
      await page.getByRole("button", { name: "View: Riders admin" }).first().click();
      const drawer = page.getByRole("dialog");
      await expect(
        drawer.getByText("Ready-made roles can only be viewed.", { exact: false }),
      ).toBeVisible();
      await expect(drawer.getByRole("button", { name: "Edit" })).toHaveCount(0);
      expect(await seriousViolations(page)).toEqual([]);
      await shot(page, `phase-14-7-riders-admin-light-${project}`, false);
      await page.keyboard.press("Escape");

      // 2. Give the second admin the Riders admin role from the Users screen.
      await page.goto("/admin/users");
      await page.getByRole("searchbox").fill(helperName);
      await page.getByRole("button", { name: `Edit: ${helperName}` }).click();
      const edit = page.getByRole("dialog", { name: `Edit ${helperName}` });
      await edit.getByLabel(/^Console access as Admin/).selectOption({ label: "Riders admin" });
      await edit.getByLabel("Reason").fill("Runs the fleet");
      await edit.getByRole("button", { name: "Save changes" }).click();
      await expect(edit).toBeHidden();

      // 3. They keep riders and lose everything else (page and API).
      const narrowed = await browser.newContext();
      await narrowed.addCookies((await helper.storageState()).cookies);
      const helperPage = await narrowed.newPage();
      await helperPage.goto("/admin/riders");
      await expect(helperPage.getByTestId("console-riders")).toBeVisible();
      await helperPage.goto("/admin/orders");
      await expect(helperPage.getByTestId("console-forbidden")).toBeVisible();
      expect((await helper.get("/api/admin/console/promos")).status()).toBe(403);
      await narrowed.close();
    } finally {
      await admin.dispose();
      await helper.dispose();
    }
  });
});
