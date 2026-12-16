"use client";

import { keepPreviousData, useQuery, type UseQueryResult } from "@tanstack/react-query";
import { fetchData } from "@/lib/post-json";

/** Filter values as the list routes read them; empty values are left out of the URL. */
export type RecordParams = Readonly<Record<string, string | number | undefined>>;

/** `/api/admin/console/<list>[/export]?…` with only the filters that are set. */
export function recordsUrl(path: string, params: RecordParams): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "") continue;
    query.set(key, String(value));
  }
  const text = query.toString();
  return text ? `${path}?${text}` : path;
}

/** How often an open list refreshes (orders move every few seconds; the rest barely change). */
export const RECORDS_REFRESH_MS = 15_000;

/**
 * One page of a console list. The previous page stays on screen while the next one loads, so
 * switching tabs or typing a search never flashes an empty table.
 */
export function useRecords<T>(
  list: string,
  params: RecordParams,
  fallbackMessage: string,
): UseQueryResult<T> {
  return useQuery({
    queryKey: ["console-records", list, params],
    queryFn: () => fetchData<T>(recordsUrl(`/api/admin/console/${list}`, params), fallbackMessage),
    placeholderData: keepPreviousData,
    refetchInterval: RECORDS_REFRESH_MS,
    staleTime: RECORDS_REFRESH_MS / 3,
  });
}
