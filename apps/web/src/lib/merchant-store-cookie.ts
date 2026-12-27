/**
 * Remembers the store a merchant last opened, so a link without `?store=` (a push alert, the
 * home screen icon) opens that store instead of the first one. The value is only a hint: the
 * server checks it against the person's own stores on every request.
 */
export const MERCHANT_STORE_COOKIE = "kgo_store";

/** Kept for 90 days; renewed each time a store is opened. */
export const MERCHANT_STORE_COOKIE_MAX_AGE = 90 * 24 * 60 * 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The store id a merchant page URL asks for, when it looks like one; otherwise null. */
export function requestedStore(pathname: string, search: URLSearchParams): string | null {
  if (pathname !== "/merchant" && !pathname.startsWith("/merchant/")) return null;
  const store = search.get("store");
  return store !== null && UUID.test(store) ? store.toLowerCase() : null;
}

/**
 * The store a merchant page works on: the one asked for in the URL, else the remembered one,
 * else the first. Only stores the person works for are ever chosen; null when they have none.
 */
export function chooseStore(
  stores: readonly string[],
  requested: string | undefined,
  remembered: string | undefined,
): string | null {
  if (requested && stores.includes(requested)) return requested;
  if (remembered && stores.includes(remembered)) return remembered;
  return stores[0] ?? null;
}
