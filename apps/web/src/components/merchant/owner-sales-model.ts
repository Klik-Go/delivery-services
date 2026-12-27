import type { OwnerSalesPeriod } from "@klikgo/types";

/** What the owner picked on the sales page. Empty strings mean "not chosen". */
export interface SalesFilter {
  readonly period: OwnerSalesPeriod;
  readonly from: string;
  readonly to: string;
  readonly store: string;
}

/** The query string for /api/merchant/sales (and its CSV export). */
export function salesSearch(filter: SalesFilter): string {
  const params = new URLSearchParams({ period: filter.period });
  if (filter.period === "custom") {
    if (filter.from) params.set("from", filter.from);
    if (filter.to) params.set("to", filter.to);
  }
  if (filter.store) params.set("store", filter.store);
  return params.toString();
}

/** Whole-percent change from `before` to `now`; null when there is nothing to compare with. */
export function changeOf(now: number | null, before: number | null): number | null {
  if (now === null || before === null || before === 0) return null;
  return Math.round(((now - before) / Math.abs(before)) * 100);
}

/** Shade 0–4 for a busiest-hours cell: 0 is no orders, 4 the busiest hour. */
export function heatLevel(orders: number, max: number): number {
  if (orders <= 0 || max <= 0) return 0;
  return Math.max(1, Math.ceil((orders / max) * 4));
}
