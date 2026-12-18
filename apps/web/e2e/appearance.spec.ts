import { randomInt } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { agreeIfAsked, authStackConfigured, signedInStaff } from "./support/auth";

// Light is the default; dark is a per-device choice the server draws on the first paint.
const SHOTS = process.env.E2E_SCREENSHOT_DIR;
const PLACEHOLDER = process.env.PLACEHOLDER_OTP_CODE;

async function seriousViolations(page: Page): Promise<unknown[]> {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  return results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
}

async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

const html = (page: Page): ReturnType<Page["locator"]> => page.locator("html");

/**
 * Headless Chrome has no GPU: WebGL runs in SwiftShader, where MagicRings stays off on purpose.
 * Hiding the renderer name makes the page take the GPU path, as on a phone with a real GPU.
 */
async function asIfOnAGpu(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype as unknown as {
      getExtension: (this: WebGL2RenderingContext, name: string) => unknown;
    };
    const original = proto.getExtension;
    proto.getExtension = function (this: WebGL2RenderingContext, name: string): unknown {
      return name === "WEBGL_debug_renderer_info" ? null : original.call(this, name);
    };
  });
}

test.describe("Feature: light and dark appearance", () => {
  test.beforeEach(async ({ context }) => {
    // Each test is its own network, so the sign-in limits never meet.
    await context.setExtraHTTPHeaders({
      "x-forwarded-for": `10.${String(randomInt(0, 256))}.${String(randomInt(0, 256))}.${String(randomInt(1, 255))}`,
    });
  });

  test("sign-in opens in light mode over the MagicRings field, and reads well in both themes", async ({
    page,
    context,
  }, testInfo) => {
    await asIfOnAGpu(page);
    await page.goto("/auth/sign-in");
    await expect(html(page)).not.toHaveClass(/\bdark\b/);
    const rings = page.locator("[data-magic-rings]");
    await expect(rings).toHaveAttribute("aria-hidden", "true");
    await expect(rings).toHaveAttribute("data-rings", "on");
    // Headings use Space Grotesk; the wordmark stays Lilita One.
    await expect(page.locator("h1").first()).toHaveCSS("font-family", /space ?grotesk/i);
    expect(await seriousViolations(page)).toEqual([]);
    await shot(page, `phase-14-sign-in-light-${testInfo.project.name}`);

    await context.addCookies([{ name: "kg_theme", value: "dark", url: page.url() }]);
    await page.reload();
    await expect(html(page)).toHaveClass(/\bdark\b/);
    expect(await seriousViolations(page)).toEqual([]);
    await shot(page, `phase-14-sign-in-dark-${testInfo.project.name}`);

    await page.goto("/auth/staff");
    await expect(html(page)).toHaveClass(/\bdark\b/);
    await expect(page.locator("[data-magic-rings]")).toHaveAttribute("data-rings", "on");
    expect(await seriousViolations(page)).toEqual([]);
    await shot(page, `phase-14-staff-sign-in-dark-${testInfo.project.name}`);
  });

  test("still draws a calm field when the person prefers reduced motion", async ({ page }) => {
    await asIfOnAGpu(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/auth/sign-in");
    await expect(page.locator("[data-magic-rings]")).toHaveAttribute("data-rings", "on");
    await expect(page.getByRole("button", { name: "Send code" })).toBeVisible();
  });

  test("leaves the rings off where WebGL runs on the CPU, so cheap phones stay responsive", async ({
    page,
  }) => {
    await page.goto("/auth/sign-in");
    await expect(page.locator("[data-magic-rings]")).toHaveAttribute("data-rings", "off");
    await page.getByLabel("Mobile number").fill("09171234567");
    await expect(page.getByRole("button", { name: "Send code" })).toBeEnabled();
  });

  test("a customer picks Dark in Account → Appearance and it is remembered", async ({
    page,
  }, testInfo) => {
    test.skip(
      !authStackConfigured() || !PLACEHOLDER,
      "Needs the seeded database and placeholder sign-in",
    );
    const local = `0919${String(randomInt(0, 10_000_000)).padStart(7, "0")}`;
    await page.goto("/auth/sign-in?next=/account");
    await page.getByLabel("Mobile number").fill(local);
    await page.getByRole("button", { name: "Send code" }).click();
    await page.getByLabel("Digit 1").fill(PLACEHOLDER ?? "");
    await page.getByRole("button", { name: "Verify" }).click();
    await agreeIfAsked(page);
    await page.goto("/account");

    const choices = page.getByRole("radiogroup", { name: "Theme" }).getByRole("radio");
    // Light is listed first and is the default.
    await expect(choices.first()).toHaveAccessibleName("Light");
    await expect(page.getByTestId("theme-light")).toHaveAttribute("aria-checked", "true");
    await shot(page, `phase-14-account-light-${testInfo.project.name}`);

    await page.getByTestId("theme-dark").click();
    await expect(html(page)).toHaveClass(/\bdark\b/);
    await expect(page.getByTestId("theme-dark")).toHaveAttribute("aria-checked", "true");

    await page.reload();
    await expect(html(page)).toHaveClass(/\bdark\b/);
    await expect(page.getByTestId("theme-dark")).toHaveAttribute("aria-checked", "true");
    expect(await seriousViolations(page)).toEqual([]);
    await shot(page, `phase-14-account-dark-${testInfo.project.name}`);

    await page.getByTestId("theme-light").click();
    await expect(html(page)).not.toHaveClass(/\bdark\b/);
    await page.reload();
    await expect(html(page)).not.toHaveClass(/\bdark\b/);
  });

  test("an admin flips the console to dark from the app bar", async ({
    page,
    context,
    baseURL,
  }, testInfo) => {
    test.skip(!authStackConfigured(), "Needs the seeded database");
    const admin = await signedInStaff(baseURL ?? "", "admin");
    await context.addCookies((await admin.storageState()).cookies);
    await asIfOnAGpu(page);
    await page.goto("/admin");
    if (testInfo.project.name === "desktop-chrome") {
      // Phones skip the band's rings (they sit beside the heading only where there is room).
      await expect(page.locator("[data-magic-rings]")).toHaveAttribute("data-rings", "on");
    }
    expect(await seriousViolations(page)).toEqual([]);
    await shot(page, `phase-14-admin-overview-light-${testInfo.project.name}`);

    await page.getByTestId("theme-toggle").click();
    await expect(html(page)).toHaveClass(/\bdark\b/);
    await page.reload();
    await expect(html(page)).toHaveClass(/\bdark\b/);
    await expect(page.getByTestId("theme-toggle")).toHaveAccessibleName("Switch to light mode");
    expect(await seriousViolations(page)).toEqual([]);
    await shot(page, `phase-14-admin-overview-dark-${testInfo.project.name}`);
    await admin.dispose();
  });
});
