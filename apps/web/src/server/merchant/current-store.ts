import "server-only";
import type { SessionUser } from "@klikgo/core";
import { cookies } from "next/headers";
import { chooseStore, MERCHANT_STORE_COOKIE } from "@/lib/merchant-store-cookie";
import { getContainer } from "../container";

/**
 * The store a merchant page works on: the `?store=` one when the person belongs to it, else the
 * store they opened last (cookie set by the proxy), else their first store. Null when they belong
 * to none (e.g. an admin without a store role).
 */
export async function currentStoreId(
  user: SessionUser,
  requested?: string | string[],
): Promise<string | null> {
  const stores = getContainer().authz.merchantIdsOf(user);
  const wanted = typeof requested === "string" ? requested : undefined;
  const remembered = (await cookies()).get(MERCHANT_STORE_COOKIE)?.value;
  return chooseStore(stores, wanted, remembered);
}
