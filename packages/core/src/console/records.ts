import { CONSOLE_PAGE_SIZE } from "@klikgo/types";
import type { ZoneScope } from "../ops/ports";

/** One page of a console list, with the count behind each tab and the page's headline figures. */
export interface RecordPage<Row, Tab extends string, Stats> {
  readonly rows: readonly Row[];
  /** Rows matching the tab, search and filters (all pages). */
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
  readonly counts: Readonly<Record<Tab, number>>;
  readonly stats: Stats;
}

/** Where a page starts and how many rows it holds. */
export interface PageWindow {
  readonly offset: number;
  readonly limit: number;
}

export function pageWindow(page: number): PageWindow {
  return { offset: (Math.max(1, page) - 1) * CONSOLE_PAGE_SIZE, limit: CONSOLE_PAGE_SIZE };
}

/** Most rows a CSV export carries; bigger pulls go through the bookkeeper's ledger export. */
export const EXPORT_LIMIT = 5000;

/**
 * The zones a list may read: the person's scope, narrowed to the chosen zone. Null when the chosen
 * zone is outside their scope (the list is then empty rather than an error, like a filter).
 */
export function narrowScope(scope: ZoneScope, zoneId: string | undefined): ZoneScope | null {
  if (!zoneId) return scope;
  if (scope === "all" || scope.includes(zoneId)) return [zoneId];
  return null;
}

/** Every tab at zero, for an empty scope. */
export function zeroCounts<Tab extends string>(tabs: readonly Tab[]): Record<Tab, number> {
  return Object.fromEntries(tabs.map((tab) => [tab, 0])) as Record<Tab, number>;
}
