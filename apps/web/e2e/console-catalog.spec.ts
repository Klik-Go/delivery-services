import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { authStackConfigured, signedInStaff, sql } from "./support/auth";

// Phase 14.2c: the admin canvas's Product tags, Promo codes and Allowed areas screens, phone and
// desktop, light and dark. Nothing is deleted: a tag is archived and a code or an area is paused,
// with a reason.
const SHOTS = process.env.E2E_SCREENSHOT_DIR;

async function seriousViolations(page: Page): Promise<unknown[]> {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    // Leaflet's map tiles are decorative images drawn by the library.
    .exclude(".leaflet-container")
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
  readonly create: string;
  readonly dialog: string;
}

const SCREENS: readonly Screen[] = [
  {
    path: "/admin/tags",
    slug: "tags",
    list: "tags",
    heading: "Product tags",
    tabs: ["All", "Cuisine", "Dietary", "Category", "Badge", "Archived"],
    create: "Add tag",
    dialog: "Add tag",
  },
  {
    path: "/admin/promos",
    slug: "promos",
    list: "promos",
    heading: "Promo codes",
    tabs: ["All", "Active", "Scheduled", "Paused", "Expired"],
    create: "Create code",
    dialog: "Create promo code",
  },
  {
    path: "/admin/zones",
    slug: "areas",
    list: "areas",
    heading: "Allowed areas",
    tabs: ["All", "Live", "Paused", "Coming soon"],
    create: "Add area",
    dialog: "Add area",
  },
];

test.describe("Feature: product tags, promo codes and allowed areas", () => {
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

      await page.getByRole("button", { name: screen.create }).first().click();
      const form = page.getByRole("dialog", { name: screen.dialog });
      await expect(form).toBeVisible();
      expect(await seriousViolations(page)).toEqual([]);
      await shot(page, `phase-14-${screen.slug}-create-light-${project}`, false);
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

  test("an admin adds a tag, archives it with a reason and restores it", async ({
    page,
    context,
    baseURL,
  }, testInfo) => {
    const admin = await signedInStaff(baseURL ?? "", "admin", { fullName: "Jha Reyes" });
    await context.addCookies((await admin.storageState()).cookies);
    const name = `E2E Halal ${testInfo.project.name === "desktop-chrome" ? "D" : "M"}${String(Date.now() % 100000)}`;

    try {
      await page.goto("/admin/tags");
      await page.getByRole("button", { name: "Add tag" }).first().click();
      const form = page.getByRole("dialog", { name: "Add tag" });
      await form.getByLabel("Tag name").fill(name);
      await form.getByLabel("Type").selectOption("dietary");
      // The swatch is the radio's visible label; the radio itself is visually hidden.
      await form
        .locator("label")
        .filter({ has: page.getByRole("radio", { name: "Green" }) })
        .click();
      await expect(form.getByRole("radio", { name: "Green" })).toBeChecked();
      await form.getByRole("button", { name: "Save tag" }).click();
      await expect(form).toBeHidden();
      await expect(page.getByText(`${name} added.`)).toBeVisible();

      await page.getByRole("searchbox", { name: "Search tags" }).fill(name);
      await page
        .getByRole("button", { name: `Archive: ${name}` })
        .first()
        .click();
      const confirm = page.getByRole("dialog", { name: `Archive ${name}?` });
      await confirm.getByLabel("Reason (kept in the activity log)").fill("Merged into Halal");
      await confirm.getByRole("button", { name: "Archive" }).click();
      await expect(page.getByText(`${name} archived.`)).toBeVisible();

      await page.getByRole("tab", { name: /^Archived/ }).click();
      await page
        .getByRole("button", { name: `View: ${name}` })
        .first()
        .click();
      await page.getByRole("dialog").getByRole("button", { name: "Restore" }).click();
      const restore = page.getByRole("dialog", { name: `Restore ${name}?` });
      await restore.getByLabel("Reason (kept in the activity log)").fill("Merchants asked");
      await restore.getByRole("button", { name: "Restore" }).click();
      await expect(page.getByText(`${name} restored.`)).toBeVisible();
    } finally {
      await sql("delete from public.product_tags where name = $1", [name]);
      await admin.dispose();
    }
  });

  test("an admin creates a promo code, then pauses it with a reason", async ({
    page,
    context,
    baseURL,
  }, testInfo) => {
    const admin = await signedInStaff(baseURL ?? "", "admin", { fullName: "Jha Reyes" });
    await context.addCookies((await admin.storageState()).cookies);
    const code = `E2E${testInfo.project.name === "desktop-chrome" ? "D" : "M"}${String(Date.now() % 1000000)}`;
    const day = (offset: number): string =>
      new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(
        new Date(Date.now() + offset * 86_400_000),
      );

    try {
      await page.goto("/admin/promos");
      await page.getByRole("button", { name: "Create code" }).first().click();
      const form = page.getByRole("dialog", { name: "Create promo code" });
      await form.getByLabel("Code").fill(code);
      await form.getByLabel("Amount off (₱)").fill("40");
      await form.getByLabel("Minimum spend (₱)").fill("250");
      await form.getByLabel("Starts").fill(day(0));
      await form.getByLabel("Ends").fill(day(14));
      await form.getByLabel("Area").selectOption({ label: "Makati City" });
      await form.getByRole("button", { name: "Create code" }).click();
      await expect(form).toBeHidden();
      await expect(page.getByText(`${code} created.`)).toBeVisible();

      await page.getByRole("searchbox", { name: "Search codes" }).fill(code);
      await page
        .getByRole("button", { name: `Pause: ${code}` })
        .first()
        .click();
      const confirm = page.getByRole("dialog", { name: `Pause ${code}?` });
      await confirm.getByLabel("Reason (kept in the activity log)").fill("Budget review");
      await confirm.getByRole("button", { name: "Pause" }).click();
      await expect(page.getByText(`${code} paused.`)).toBeVisible();

      await page
        .getByRole("button", { name: `View: ${code}` })
        .first()
        .click();
      const drawer = page.getByRole("dialog").filter({ hasText: "Recent activity" });
      await expect(drawer.getByText("“Budget review”")).toBeVisible();
    } finally {
      await sql("delete from public.promos where code = $1", [code]);
      await admin.dispose();
    }
  });

  test("a coordinator sees their own areas read-only", async ({ page, context, baseURL }) => {
    const makati = await sql("select id from public.zones where slug = 'makati'");
    const zoneId = (makati.rows[0] as { id: string } | undefined)?.id;
    expect(zoneId).toBeTruthy();
    const coordinator = await signedInStaff(baseURL ?? "", "coordinator", {
      fullName: "Ana Coordinator",
      zoneId: zoneId ?? "",
    });
    await context.addCookies((await coordinator.storageState()).cookies);

    await page.goto("/admin/zones");
    await expect(page.getByRole("heading", { level: 1, name: "Allowed areas" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Add area" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Outlines and fee rules" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Pause: / })).toHaveCount(0);
    await expect(
      page
        .getByTestId("console-areas")
        .getByText("Makati City, Metro Manila")
        .filter({ visible: true })
        .first(),
    ).toBeVisible();
    await expect(page.getByText("San Marcelino, Zambales")).toHaveCount(0);
    expect(await seriousViolations(page)).toEqual([]);
    await coordinator.dispose();
  });
});
