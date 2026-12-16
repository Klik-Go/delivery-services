"use client";

import type { ConsoleOverview } from "@klikgo/core";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { fetchData } from "@/lib/post-json";
import type { Wire } from "@/components/admin/wire";

/** How often the overview refreshes (the canvas's live table says "every 10 seconds"). */
export const OVERVIEW_REFRESH_MS = 10_000;

/** The console overview, shared by the dashboard and the bell so both read one request. */
export function useConsoleOverview(
  fallbackMessage: string,
  initialData?: Wire<ConsoleOverview>,
): UseQueryResult<Wire<ConsoleOverview>> {
  return useQuery({
    queryKey: ["console-overview"],
    queryFn: () => fetchData<Wire<ConsoleOverview>>("/api/admin/overview", fallbackMessage),
    refetchInterval: OVERVIEW_REFRESH_MS,
    staleTime: OVERVIEW_REFRESH_MS / 2,
    ...(initialData ? { initialData } : {}),
  });
}
