import { z } from "zod";

/** Colour themes. Light is the default; dark is opt-in (Account → Appearance). Light is listed first. */
export const THEME_PREFERENCES = ["light", "dark"] as const;
export const ThemePreferenceSchema = z.enum(THEME_PREFERENCES);
export type ThemePreference = z.infer<typeof ThemePreferenceSchema>;

/** Name of the per-device cookie that remembers the theme (read by the root layout, no flash). */
export const THEME_COOKIE_NAME = "kg_theme";

/** How long the theme choice is remembered on this device: one year, in seconds. */
export const THEME_COOKIE_MAX_AGE_S = 60 * 60 * 24 * 365;

/** The theme a cookie value asks for; anything missing or unknown is light (the default). */
export function themeFromCookie(raw: string | null | undefined): ThemePreference {
  const parsed = ThemePreferenceSchema.safeParse(raw);
  return parsed.success ? parsed.data : "light";
}
