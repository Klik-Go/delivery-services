/**
 * Klik Go design tokens. The brand is the KGo logo (docs/BRAND.md): Open Color blue 6 (#228be6)
 * with yellow 4 (#ffd43b) lettering in Lilita One. Scales follow Open Color. Role tokens map those
 * colours onto the UI (ink, canvas, sheet, action, masthead, status), with a purple accent layer
 * from React Bits MagicRings (aura, magic-*) for backgrounds, rings, labels and charts. Light is
 * the default theme; DARK_COLORS restates the roles for the optional dark theme.
 * `tailwind/tokens.css` is what Tailwind reads; this file exposes the same values to TypeScript
 * (theme colour, icons, contrast tests). A unit test keeps the two in sync.
 */
export const BRAND_COLORS = {
  blue50: "#e7f5ff",
  blue100: "#d0ebff",
  blue200: "#a5d8ff",
  blue300: "#74c0fc",
  blue400: "#4dabf7",
  blue500: "#339af0",
  blue600: "#228be6",
  blue700: "#1c7ed6",
  blue800: "#1971c2",
  blue900: "#1864ab",
  yellow50: "#fff9db",
  yellow100: "#fff3bf",
  yellow200: "#ffec99",
  yellow300: "#ffe066",
  yellow400: "#ffd43b",
  yellow500: "#fcc419",
  yellow600: "#fab005",
  yellow700: "#f59f00",
  yellow800: "#f08c00",
  yellow900: "#e67700",
  danger50: "#fef2f2",
  danger900: "#b91c1c",
  ink: "#15131f",
  inkMuted: "#5a5870",
  inkFaint: "#66647e",
  canvas: "#f5f4fa",
  sheet: "#ffffff",
  sheetAlt: "#f7f6fb",
  rule: "#e4e2ef",
  ruleStrong: "#7c7996",
  masthead: "#ffffff",
  mastheadInk: "#15131f",
  mastheadMuted: "#5a5870",
  /** Lilita wordmark beside the logo (large display text only). */
  wordmark: "#1971c2",
  action: "#1971c2",
  actionHover: "#1864ab",
  actionWash: "#e7f5ff",
  link: "#1971c2",
  seal: "#b91c1c",
  sealWash: "#fef2f2",
  certified: "#047857",
  certifiedWash: "#ecfdf5",
  awaiting: "#b45309",
  awaitingWash: "#fffbeb",
  accent: "#ffd43b",
  magicInner: "#a855f7",
  magicOuter: "#6366f1",
  aura: "#7e22ce",
  auraStrong: "#6b21a8",
  auraWash: "#f3e8ff",
  auraRing: "#a855f7",
  chartPurple: "#9333ea",
  chartSky: "#0284c7",
  /** Product tag swatches: a dot beside the tag name (3:1 graphic contrast). */
  tagPurple: "#9333ea",
  tagIndigo: "#4f46e5",
  tagSky: "#0284c7",
  tagGreen: "#15803d",
  tagAmber: "#b45309",
  tagPink: "#db2777",
  tagRed: "#dc2626",
  tagBrown: "#92400e",
  /** @deprecated Prefer `sheet`. Kept for migration. */
  surface: "#ffffff",
  /** @deprecated Prefer `canvas`. Kept for migration. */
  surfaceMuted: "#f5f4fa",
} as const;

/**
 * The optional dark theme: role tokens restated under `.dark` in tokens.css (the root layout adds
 * the class from the `kg_theme` cookie). Logo ramps, turmeric and MagicRings colours do not change.
 */
export const DARK_COLORS = {
  danger50: "#2a1418",
  danger900: "#fca5a5",
  ink: "#f5f5fa",
  inkMuted: "#a1a1ba",
  inkFaint: "#8e8ea8",
  canvas: "#0a0a12",
  sheet: "#14141f",
  sheetAlt: "#181826",
  rule: "#22223a",
  ruleStrong: "#6e6c8c",
  masthead: "#0d0d17",
  mastheadInk: "#f5f5fa",
  mastheadMuted: "#a1a1ba",
  wordmark: "#ffd43b",
  action: "#1971c2",
  actionHover: "#1864ab",
  actionWash: "#13233a",
  link: "#74c0fc",
  seal: "#fca5a5",
  sealWash: "#2a1418",
  certified: "#6ee7b7",
  certifiedWash: "#0f2a22",
  awaiting: "#fcd34d",
  awaitingWash: "#2a2110",
  aura: "#d8b4fe",
  auraStrong: "#f3e8ff",
  auraWash: "#26183d",
  auraRing: "#a855f7",
  chartPurple: "#a855f7",
  chartSky: "#7dd3fc",
  tagPurple: "#c084fc",
  tagIndigo: "#a5b4fc",
  tagSky: "#7dd3fc",
  tagGreen: "#86efac",
  tagAmber: "#fcd34d",
  tagPink: "#f9a8d4",
  tagRed: "#fca5a5",
  tagBrown: "#d6a77a",
  surface: "#14141f",
  surfaceMuted: "#0a0a12",
} as const satisfies Partial<Record<keyof typeof BRAND_COLORS, string>>;

/** The two themes. Light is the default; dark is opt-in (Account → Appearance). */
export const THEMES = ["light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

/** Cookie that remembers the theme on this device (read by the root layout, no flash). */
export const THEME_COOKIE = "kg_theme";

/** Colours of a theme with the light values as the base. */
export function themeColors(theme: Theme): Record<keyof typeof BRAND_COLORS, string> {
  return theme === "dark" ? { ...BRAND_COLORS, ...DARK_COLORS } : { ...BRAND_COLORS };
}

/** MagicRings colours per theme (inner blends to outer; the light theme uses a deeper purple). */
export const MAGIC_RINGS = {
  light: { color: "#9333ea", colorTwo: BRAND_COLORS.magicOuter },
  dark: { color: BRAND_COLORS.magicInner, colorTwo: BRAND_COLORS.magicOuter },
} as const;

/** Logo background blue. Large surfaces, icons, PWA theme-color; not for small text on white. */
export const LOGO_BLUE = BRAND_COLORS.blue600;

/** Logo lettering yellow. Highlights and badges with ink text; never small text on white. */
export const LOGO_YELLOW = BRAND_COLORS.yellow400;

/**
 * Blue for primary buttons and links. The logo blue gives white text only 3.6:1, so actions
 * use the darker step (5.0:1, WCAG AA). Same as `BRAND_COLORS.action`.
 */
export const ACTION_COLOR = BRAND_COLORS.action;

/** Colour for `<meta name="theme-color">` and the PWA manifest (browser chrome matches the logo). */
export const THEME_COLOR = LOGO_BLUE;

/** Masthead / institutional band. Same as ink. */
export const MASTHEAD_COLOR = BRAND_COLORS.masthead;

/** Minimum tap target in CSS px for phone-first surfaces (docs/BUILD_PLAN.md §3). */
export const MIN_TAP_TARGET_PX = 44;

/** Dense desk control height in CSS px (from `lg` up on coordinator/admin). */
export const DESK_CONTROL_PX = 36;

/** Smallest viewport we design for, in CSS px. */
export const MOBILE_BASE_WIDTH_PX = 360;

/** Control corner radius in CSS px (buttons, inputs, chips). */
export const RADIUS_CONTROL_PX = 12;

/** Panel corner radius in CSS px (cards, sheets, panels). */
export const RADIUS_PANEL_PX = 16;

export type BrandColorName = keyof typeof BRAND_COLORS;
