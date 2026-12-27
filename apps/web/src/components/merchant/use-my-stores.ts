"use client";

import type { MyStores } from "@klikgo/core";
import { useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { useCallback } from "react";
import { fetchData } from "@/lib/post-json";
import { useLiveTopic } from "@/lib/realtime";

/** Shared by the store picker, the waiting-orders banner and the order board's alarm. */
export const MY_STORES_KEY = ["merchant-stores"] as const;

/**
 * The person's stores with the orders waiting at each. Polls every 15 s as a safety net; each
 * store's Realtime topic refreshes it at once (see {@link StoreLiveRefresh}).
 */
export function useMyStores(failed: string): UseQueryResult<MyStores> {
  return useQuery({
    queryKey: MY_STORES_KEY,
    queryFn: () => fetchData<MyStores>("/api/merchant/stores", failed),
    refetchInterval: 15_000,
  });
}

/** Refreshes the store list whenever an order of this store changes. Renders nothing. */
export function StoreLiveRefresh({ merchantId }: { readonly merchantId: string }): null {
  const queryClient = useQueryClient();
  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: MY_STORES_KEY });
  }, [queryClient]);
  useLiveTopic(`merchant:${merchantId}`, refresh);
  return null;
}
