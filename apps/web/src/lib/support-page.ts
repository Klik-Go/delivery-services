/**
 * The KlikGo support page that every "Get help" opens in the in-app web view (Phase 14.3).
 * `NEXT_PUBLIC_SUPPORT_PAGE_URL` sets it; until it is set (or if it is not https) the app shows
 * a placeholder, so a typo can never open the CSP to plain http or another scheme.
 */
export function supportPageUrl(configured: string | undefined): string | null {
  if (!configured) return null;
  try {
    const url = new URL(configured);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** The origin the CSP must allow in frame-src for {@link supportPageUrl}, if one is set. */
export function supportPageOrigin(configured: string | undefined): string | undefined {
  const url = supportPageUrl(configured);
  return url ? new URL(url).origin : undefined;
}
