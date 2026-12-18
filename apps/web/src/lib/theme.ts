import { THEME_COOKIE_MAX_AGE_S, THEME_COOKIE_NAME, type ThemePreference } from "@klikgo/types";

/** Event fired on <html> when the theme changes, so live visuals (MagicRings) can follow. */
export const THEME_CHANGE_EVENT = "kg:themechange";

/** The cookie string that remembers a theme on this device for a year. */
export function themeCookie(theme: ThemePreference, secure: boolean): string {
  return [
    `${THEME_COOKIE_NAME}=${theme}`,
    "Path=/",
    `Max-Age=${String(THEME_COOKIE_MAX_AGE_S)}`,
    "SameSite=Lax",
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}

/** The theme currently shown, from the class the root layout set on <html>. */
export function currentTheme(root: HTMLElement = document.documentElement): ThemePreference {
  return root.classList.contains("dark") ? "dark" : "light";
}

/**
 * Switches the theme now and remembers it on this device. Colours ease for a moment (no easing
 * under reduced motion; globals.css shortens every transition there).
 */
export function applyTheme(
  theme: ThemePreference,
  root: HTMLElement = document.documentElement,
): void {
  root.classList.add("theme-easing");
  root.classList.toggle("dark", theme === "dark");
  document.cookie = themeCookie(theme, window.location.protocol === "https:");
  root.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: theme }));
  window.setTimeout(() => root.classList.remove("theme-easing"), 260);
}

/** Subscribes to theme changes on <html> (for `useSyncExternalStore`); returns the unsubscribe. */
export function subscribeTheme(onChange: () => void): () => void {
  const root = document.documentElement;
  root.addEventListener(THEME_CHANGE_EVENT, onChange);
  return () => root.removeEventListener(THEME_CHANGE_EVENT, onChange);
}
