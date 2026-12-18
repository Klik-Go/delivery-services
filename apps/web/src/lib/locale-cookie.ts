import { LOCALE_COOKIE, type Locale } from "@/i18n/config";

/** A year: the language choice belongs to this device, like the theme. */
const LOCALE_COOKIE_MAX_AGE_S = 60 * 60 * 24 * 365;

/** The cookie string that remembers a UI language on this device (read by i18n/request.ts). */
export function localeCookie(locale: Locale, secure: boolean): string {
  return [
    `${LOCALE_COOKIE}=${locale}`,
    "Path=/",
    `Max-Age=${String(LOCALE_COOKIE_MAX_AGE_S)}`,
    "SameSite=Lax",
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}

/** Remembers the language on this device; the caller re-renders the page on the server. */
export function rememberLocale(locale: Locale): void {
  document.cookie = localeCookie(locale, window.location.protocol === "https:");
}
