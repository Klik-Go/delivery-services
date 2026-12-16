import "server-only";
import { THEME_COOKIE_NAME, themeFromCookie, type ThemePreference } from "@klikgo/types";
import { cookies } from "next/headers";

/** The theme this device chose (Account → Appearance); light when none was chosen. */
export async function readTheme(): Promise<ThemePreference> {
  return themeFromCookie((await cookies()).get(THEME_COOKIE_NAME)?.value);
}
