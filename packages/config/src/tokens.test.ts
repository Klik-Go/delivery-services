import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  ACTION_COLOR,
  BRAND_COLORS,
  DARK_COLORS,
  MAGIC_RINGS,
  DESK_CONTROL_PX,
  LOGO_BLUE,
  LOGO_YELLOW,
  MIN_TAP_TARGET_PX,
  RADIUS_CONTROL_PX,
  RADIUS_PANEL_PX,
  THEME_COLOR,
  themeColors,
  type Theme,
} from "./tokens";

const css = readFileSync(fileURLToPath(new URL("../tailwind/tokens.css", import.meta.url)), "utf8");
const darkBlock = css.slice(css.indexOf(".dark {"), css.indexOf("}", css.indexOf(".dark {")));

/** blue600 → --color-brand-600, yellow400 → --color-accent-400, inkMuted → --color-ink-muted. */
function cssVariableFor(name: string): string {
  const scale = /^(blue|yellow|danger)(\d+)$/.exec(name);
  const prefix: Record<string, string> = { blue: "brand", yellow: "accent", danger: "danger" };
  if (scale) return `--color-${prefix[scale[1] ?? ""] ?? ""}-${scale[2]}`;
  return `--color-${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
}

/** WCAG relative luminance of a #rrggbb colour. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

/** sRGB #rrggbb → linear RGB. */
function linear(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return [r ?? 0, g ?? 0, b ?? 0];
}

/** Linear RGB → CIE L*a*b* (D65). */
function lab([r, g, b]: [number, number, number]): [number, number, number] {
  const clip = (v: number): number => Math.min(1, Math.max(0, v));
  const [R, G, B] = [clip(r), clip(g), clip(b)];
  const x = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047;
  const y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
  const z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  const f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

/** Machado, Oliveira & Fernandes (2009) full-severity simulation matrices. */
const COLOUR_BLINDNESS: Record<string, number[][]> = {
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};

/** Smallest CIE76 colour difference between two colours across the three colour-blind types. */
function worstColourBlindDistance(a: string, b: string): number {
  const simulate = (hex: string, m: number[][]): [number, number, number] => {
    const c = linear(hex);
    const row = (i: number): number =>
      (m[i]?.[0] ?? 0) * c[0] + (m[i]?.[1] ?? 0) * c[1] + (m[i]?.[2] ?? 0) * c[2];
    return [row(0), row(1), row(2)];
  };
  return Math.min(
    ...Object.values(COLOUR_BLINDNESS).map((m) => {
      const [p, q] = [lab(simulate(a, m)), lab(simulate(b, m))];
      return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    }),
  );
}

const THEME_NAMES: Theme[] = ["light", "dark"];

describe("design tokens", () => {
  it("uses the exact colours of the KGo logo", () => {
    expect(LOGO_BLUE).toBe("#228be6");
    expect(LOGO_YELLOW).toBe("#ffd43b");
    expect(THEME_COLOR).toBe(LOGO_BLUE);
  });

  it("maps action to brand-800, never the logo blue", () => {
    expect(ACTION_COLOR).toBe("#1971c2");
    expect(ACTION_COLOR).toBe(BRAND_COLORS.blue800);
    expect(ACTION_COLOR).not.toBe(LOGO_BLUE);
    expect(BRAND_COLORS.action).toBe(ACTION_COLOR);
  });

  it.each(Object.entries(BRAND_COLORS))(
    "keeps %s identical in TS and Tailwind CSS",
    (name, value) => {
      expect(css).toContain(`${cssVariableFor(name)}: ${value};`);
    },
  );

  it("makes white text on primary buttons pass WCAG AA (4.5:1)", () => {
    expect(contrast("#ffffff", ACTION_COLOR)).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#ffffff", BRAND_COLORS.actionHover)).toBeGreaterThanOrEqual(4.5);
  });

  it("makes ink text on turmeric pass WCAG AA", () => {
    expect(contrast(BRAND_COLORS.ink, LOGO_YELLOW)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(BRAND_COLORS.ink, BRAND_COLORS.accent)).toBeGreaterThanOrEqual(4.5);
  });

  it("lets the yellow wordmark sit on the action blue as large text (3:1)", () => {
    expect(contrast(LOGO_YELLOW, ACTION_COLOR)).toBeGreaterThanOrEqual(3);
  });

  it("keeps the logo blue usable for focus rings and icons on white (3:1)", () => {
    expect(contrast(LOGO_BLUE, BRAND_COLORS.sheet)).toBeGreaterThanOrEqual(3);
  });

  it("keeps body text readable on every surface", () => {
    for (const surface of [BRAND_COLORS.sheet, BRAND_COLORS.canvas, BRAND_COLORS.actionWash]) {
      expect(contrast(BRAND_COLORS.ink, surface)).toBeGreaterThanOrEqual(7);
      expect(contrast(BRAND_COLORS.inkMuted, surface)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("keeps ink-faint readable for not-yet-reached steps on canvas (4.5:1)", () => {
    expect(contrast(BRAND_COLORS.inkFaint, BRAND_COLORS.canvas)).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps masthead text readable", () => {
    expect(contrast(BRAND_COLORS.mastheadInk, BRAND_COLORS.masthead)).toBeGreaterThanOrEqual(7);
    expect(contrast(BRAND_COLORS.mastheadMuted, BRAND_COLORS.masthead)).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps action text readable on sheet, canvas, and wash", () => {
    expect(contrast(BRAND_COLORS.action, BRAND_COLORS.sheet)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(BRAND_COLORS.action, BRAND_COLORS.canvas)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(BRAND_COLORS.action, BRAND_COLORS.actionWash)).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps seal / certified / awaiting readable on their washes and on white", () => {
    expect(contrast(BRAND_COLORS.seal, BRAND_COLORS.sealWash)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(BRAND_COLORS.seal, BRAND_COLORS.sheet)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(BRAND_COLORS.certified, BRAND_COLORS.certifiedWash)).toBeGreaterThanOrEqual(
      4.5,
    );
    expect(contrast(BRAND_COLORS.certified, BRAND_COLORS.sheet)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(BRAND_COLORS.awaiting, BRAND_COLORS.awaitingWash)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(BRAND_COLORS.awaiting, BRAND_COLORS.sheet)).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps error text readable on its tint and on white", () => {
    expect(contrast(BRAND_COLORS.danger900, BRAND_COLORS.danger50)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(BRAND_COLORS.danger900, BRAND_COLORS.sheet)).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps rule-strong as a non-text AA operable stroke (3:1)", () => {
    expect(contrast(BRAND_COLORS.ruleStrong, BRAND_COLORS.canvas)).toBeGreaterThanOrEqual(3);
    expect(contrast(BRAND_COLORS.ruleStrong, BRAND_COLORS.sheet)).toBeGreaterThanOrEqual(3);
  });

  it("matches the 44px PWA and 36px desk control heights", () => {
    expect(MIN_TAP_TARGET_PX).toBe(44);
    expect(DESK_CONTROL_PX).toBe(36);
    expect(css).toContain("--spacing-tap: 2.75rem;");
    expect(css).toContain("--spacing-control: 2.25rem;");
  });

  it("uses 12px control and 16px panel radii (redesign canvases)", () => {
    expect(RADIUS_CONTROL_PX).toBe(12);
    expect(RADIUS_PANEL_PX).toBe(16);
    expect(css).toContain("--radius-control: 12px;");
    expect(css).toContain("--radius-panel: 16px;");
  });

  it("uses Inter for UI and JetBrains Mono for figures", () => {
    expect(css).toMatch(/--font-sans: var\(--font-inter, "Inter"\)/);
    expect(css).toMatch(/--font-mono:\s*\n?\s*var\(--font-jetbrains-mono, "JetBrains Mono"\)/);
  });

  it("uses Space Grotesk for headings, falling back to Inter", () => {
    expect(css).toMatch(
      /--font-heading:\s*\n?\s*var\(--font-space-grotesk, "Space Grotesk"\), var\(--font-inter, "Inter"\)/,
    );
  });

  it("uses Lilita One (the logo typeface) for display text", () => {
    expect(css).toMatch(/--font-display: var\(--font-lilita-one, "Lilita One"\)/);
  });

  it("ships a .dark theme identical to DARK_COLORS", () => {
    expect(darkBlock).toContain("color-scheme: dark;");
    for (const [name, value] of Object.entries(DARK_COLORS)) {
      expect(darkBlock, name).toContain(`${cssVariableFor(name)}: ${value};`);
    }
  });

  it("keeps the logo, turmeric and MagicRings colours the same in both themes", () => {
    for (const name of ["blue600", "yellow400", "accent", "magicInner", "magicOuter"]) {
      expect(DARK_COLORS, name).not.toHaveProperty(name);
    }
    expect(BRAND_COLORS.magicInner).toBe("#a855f7");
    expect(BRAND_COLORS.magicOuter).toBe("#6366f1");
    expect(MAGIC_RINGS.dark).toEqual({ color: "#a855f7", colorTwo: "#6366f1" });
  });

  it("keeps buttons on action blue in both themes, never logo blue or purple", () => {
    for (const theme of THEME_NAMES) {
      const c = themeColors(theme);
      expect(c.action, theme).toBe("#1971c2");
      expect(contrast("#ffffff", c.action), theme).toBeGreaterThanOrEqual(4.5);
      expect(contrast("#ffffff", c.actionHover), theme).toBeGreaterThanOrEqual(4.5);
      for (const purple of [c.aura, c.auraRing, c.magicInner, c.magicOuter, c.chartPurple]) {
        expect(c.action).not.toBe(purple);
      }
    }
  });

  describe.each(THEME_NAMES)("the %s theme", (theme) => {
    const c = themeColors(theme);
    const surfaces = [c.sheet, c.canvas, c.sheetAlt];

    it("keeps body, secondary and faint text readable on every surface (AA)", () => {
      for (const surface of surfaces) {
        expect(contrast(c.ink, surface)).toBeGreaterThanOrEqual(7);
        expect(contrast(c.inkMuted, surface)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(c.inkFaint, surface)).toBeGreaterThanOrEqual(4.5);
      }
    });

    it("keeps link text readable on surfaces and on the action wash", () => {
      for (const surface of [...surfaces, c.actionWash]) {
        expect(contrast(c.link, surface)).toBeGreaterThanOrEqual(4.5);
      }
    });

    it("keeps the purple labels readable and selected chips legible", () => {
      for (const surface of surfaces) expect(contrast(c.aura, surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c.aura, c.auraWash)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c.auraStrong, c.auraWash)).toBeGreaterThanOrEqual(4.5);
    });

    it("keeps status text readable on its wash and on the sheet", () => {
      for (const [ink, wash] of [
        [c.seal, c.sealWash],
        [c.certified, c.certifiedWash],
        [c.awaiting, c.awaitingWash],
        [c.danger900, c.danger50],
      ] as const) {
        expect(contrast(ink, wash)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(ink, c.sheet)).toBeGreaterThanOrEqual(4.5);
      }
    });

    it("keeps operable strokes, focus rings and chart marks at 3:1 (WCAG 1.4.11)", () => {
      for (const surface of surfaces) {
        expect(contrast(c.ruleStrong, surface)).toBeGreaterThanOrEqual(3);
        expect(contrast(c.auraRing, surface)).toBeGreaterThanOrEqual(3);
        expect(contrast(c.chartPurple, surface)).toBeGreaterThanOrEqual(3);
        expect(contrast(c.chartSky, surface)).toBeGreaterThanOrEqual(3);
        for (const swatch of [
          c.tagPurple,
          c.tagIndigo,
          c.tagSky,
          c.tagGreen,
          c.tagAmber,
          c.tagPink,
          c.tagRed,
          c.tagBrown,
        ]) {
          expect(contrast(swatch, surface), swatch).toBeGreaterThanOrEqual(3);
        }
      }
    });

    it("keeps app-bar and rail text readable", () => {
      expect(contrast(c.mastheadInk, c.masthead)).toBeGreaterThanOrEqual(7);
      expect(contrast(c.mastheadMuted, c.masthead)).toBeGreaterThanOrEqual(4.5);
    });

    it("keeps the Lilita wordmark at large-text AA on the app bar and canvas", () => {
      expect(contrast(c.wordmark, c.masthead)).toBeGreaterThanOrEqual(3);
      expect(contrast(c.wordmark, c.canvas)).toBeGreaterThanOrEqual(3);
    });

    it("keeps the chart purple and sky apart for protan, deutan and tritan viewers", () => {
      expect(worstColourBlindDistance(c.chartPurple, c.chartSky)).toBeGreaterThanOrEqual(25);
    });
  });

  it("rejects purple + indigo for charts: they merge for colour-blind viewers", () => {
    expect(worstColourBlindDistance(BRAND_COLORS.magicInner, BRAND_COLORS.magicOuter)).toBeLessThan(
      25,
    );
  });

  it("darkens the chart sky on light backgrounds", () => {
    expect(luminance(BRAND_COLORS.chartSky)).toBeLessThan(luminance(DARK_COLORS.chartSky));
  });
});
