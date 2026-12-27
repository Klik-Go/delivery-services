import {
  OWNER_SALES_MAX_DAYS,
  type OrderStatus,
  type OwnerSalesQuery,
  type PaymentMethod,
} from "@klikgo/types";
import type { AuthorizationService } from "../auth/authorization-service";
import { authorize } from "../auth/authorize";
import type { SessionUser } from "../auth/session-user";
import type { CsvFile } from "../finance/payout-service";
import type { Clock } from "../ports/clock";
import { toCsv, type CsvCell } from "../shared/csv";
import { ForbiddenError, type AppError } from "../shared/errors";
import type { Centavos } from "../shared/money";
import { err, ok, type Result } from "../shared/result";
import { formatManilaDateTime, manilaDate } from "../shared/time";

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
/** Manila is UTC+8 all year (no daylight saving). */
const MANILA_OFFSET_MS = 8 * HOUR_MS;

/** Orders listed on the page; the CSV holds up to {@link EXPORT_ROWS}. */
export const PAGE_ROWS = 200;
export const EXPORT_ROWS = 5000;
/** Best sellers shown. */
export const TOP_ITEMS = 10;

/** Half-open time range [from, to). */
export interface TimeRange {
  readonly from: Date;
  readonly to: Date;
}

/** The period the page shows and the one before it, of the same length. */
export interface SalesPeriod extends TimeRange {
  readonly period: OwnerSalesQuery["period"];
  /** First and last Manila day shown, both included (YYYY-MM-DD). */
  readonly fromDay: string;
  readonly toDay: string;
  readonly days: number;
  /** One day is drawn by hour, longer periods by day. */
  readonly bucket: "day" | "hour";
  readonly previous: TimeRange;
}

/** Money of delivered orders in a range, from the same ledger the weekly payout uses. */
export interface OwnerSalesMoney {
  /** Item subtotals of delivered orders: the store's sales, before fees and tips. */
  readonly grossCentavos: Centavos;
  readonly orders: number;
  /** Klik Go's commission on those orders. */
  readonly commissionCentavos: Centavos;
  /** What the ledger owes the store for those orders (subtotal less commission and its promos). */
  readonly earnedCentavos: Centavos;
  /** Manual credits (+) and charges (−) to the stores, booked in the range. */
  readonly adjustmentsCentavos: Centavos;
  /** Refunds to customers on these stores' orders. Klik Go covers them; the store keeps its pay. */
  readonly refundsCentavos: Centavos;
  readonly refunds: number;
}

/** What happened to orders placed in a range. */
export interface OwnerSalesOutcomes {
  /** Orders that reached the store (paid or cash). */
  readonly placed: number;
  readonly accepted: number;
  readonly rejected: number;
  /** Auto-cancelled because nobody confirmed in time (merchant_timeout). */
  readonly missed: number;
  /** Cancelled for other reasons, by the customer or Klik Go. */
  readonly cancelled: number;
  /** Item value of rejected, missed and cancelled orders. */
  readonly lostCentavos: Centavos;
  /** Accepted → ready, in minutes. */
  readonly prepMedianMinutes: number | null;
  readonly prepP90Minutes: number | null;
  readonly ratingAverage: number | null;
  readonly ratings: number;
}

export interface OwnerSalesBucket {
  readonly start: Date;
  readonly grossCentavos: Centavos;
  readonly orders: number;
}

/** Delivered orders by Manila weekday (0 = Monday) and hour they were placed. */
export interface OwnerSalesHour {
  readonly weekday: number;
  readonly hour: number;
  readonly orders: number;
}

export interface OwnerSalesPayment {
  readonly method: PaymentMethod;
  readonly orders: number;
  readonly grossCentavos: Centavos;
}

export interface OwnerSalesItem {
  readonly name: string;
  readonly quantity: number;
  readonly salesCentavos: Centavos;
}

export interface OwnerSalesStoreRow {
  readonly merchantId: string;
  readonly name: string;
  readonly money: OwnerSalesMoney;
  readonly outcomes: OwnerSalesOutcomes;
}

export type LostReason = "rejected" | "missed" | "cancelled";

export interface OwnerSalesLost {
  readonly reason: LostReason;
  /** The store's reject reason, or the cancel reason. */
  readonly detail: string | null;
  readonly orders: number;
  readonly subtotalCentavos: Centavos;
}

/** One order on the owner's list. No customer name, phone or address (docs/BUSINESS.md: data ownership). */
export interface OwnerSaleRow {
  readonly orderId: string;
  readonly code: string;
  readonly storeName: string;
  readonly placedAt: Date;
  readonly deliveredAt: Date | null;
  readonly status: OrderStatus;
  readonly items: number;
  readonly method: PaymentMethod;
  readonly subtotalCentavos: Centavos;
  /** Known once the order is delivered. */
  readonly commissionCentavos: Centavos | null;
  readonly earnedCentavos: Centavos | null;
}

/** Reads the owner's sales; every method is limited to the given stores. */
export interface IOwnerSalesQuery {
  /** Delivered orders by delivery time; refunds and adjustments by when they were booked. */
  money(stores: readonly string[], range: TimeRange): Promise<OwnerSalesMoney>;
  /** Orders by the time they were placed; ratings by when they were given. */
  outcomes(stores: readonly string[], range: TimeRange): Promise<OwnerSalesOutcomes>;
  byStore(stores: readonly string[], range: TimeRange): Promise<OwnerSalesStoreRow[]>;
  series(
    stores: readonly string[],
    range: TimeRange,
    bucket: "day" | "hour",
  ): Promise<OwnerSalesBucket[]>;
  hours(stores: readonly string[], range: TimeRange): Promise<OwnerSalesHour[]>;
  payments(stores: readonly string[], range: TimeRange): Promise<OwnerSalesPayment[]>;
  items(stores: readonly string[], range: TimeRange, limit: number): Promise<OwnerSalesItem[]>;
  lost(stores: readonly string[], range: TimeRange): Promise<OwnerSalesLost[]>;
  /** Orders placed in the range, newest first. */
  orders(stores: readonly string[], range: TimeRange, limit: number): Promise<OwnerSaleRow[]>;
  /** Names of the given stores (the page's store filter). */
  storeNames(stores: readonly string[]): Promise<{ merchantId: string; name: string }[]>;
}

/** Headline figures for one period. */
export interface OwnerSalesFigures {
  readonly money: OwnerSalesMoney;
  readonly outcomes: OwnerSalesOutcomes;
  /** Earned plus adjustments: what the payout will carry for this period. */
  readonly netCentavos: Centavos;
  readonly averageOrderCentavos: Centavos | null;
  /** Accepted ÷ (accepted + rejected + missed), in basis points. */
  readonly acceptanceBps: number | null;
}

export interface OwnerSales {
  readonly period: SalesPeriod;
  /** Every store the person owns, for the filter. */
  readonly stores: readonly { merchantId: string; name: string }[];
  /** The store shown, or null for all of them. */
  readonly storeId: string | null;
  readonly current: OwnerSalesFigures;
  readonly previous: OwnerSalesFigures;
  readonly series: readonly OwnerSalesBucket[];
  readonly hours: readonly OwnerSalesHour[];
  readonly payments: readonly OwnerSalesPayment[];
  readonly items: readonly OwnerSalesItem[];
  /** One row per store; empty when one store is shown. */
  readonly byStore: readonly OwnerSalesStoreRow[];
  readonly lost: readonly OwnerSalesLost[];
  readonly orders: readonly OwnerSaleRow[];
  /** True when the period has more orders than the page lists (the CSV has them). */
  readonly ordersTruncated: boolean;
}

/** Midnight in Manila of the day `at` falls on, as a UTC instant. */
function manilaMidnight(at: Date): Date {
  const local = at.getTime() + MANILA_OFFSET_MS;
  return new Date(local - (local % DAY_MS) - MANILA_OFFSET_MS);
}

/** Midnight in Manila at the start of a YYYY-MM-DD day. */
function dayStart(day: string): Date {
  return new Date(Date.parse(`${day}T00:00:00Z`) - MANILA_OFFSET_MS);
}

/** The first day of the Manila month `at` falls in, shifted by `months`. */
function monthStart(at: Date, months: number): Date {
  const local = new Date(at.getTime() + MANILA_OFFSET_MS);
  return new Date(
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + months, 1) - MANILA_OFFSET_MS,
  );
}

/**
 * The period a query asks for, in Manila days, and the period of the same length before it.
 * "This month" runs to the end of today; "today" to now is compared with yesterday's whole day.
 */
export function salesPeriod(query: OwnerSalesQuery, now: Date): SalesPeriod {
  const today = manilaMidnight(now);
  const tomorrow = new Date(today.getTime() + DAY_MS);
  let from: Date;
  let to: Date;
  switch (query.period) {
    case "today":
      [from, to] = [today, tomorrow];
      break;
    case "yesterday":
      [from, to] = [new Date(today.getTime() - DAY_MS), today];
      break;
    case "7d":
      [from, to] = [new Date(tomorrow.getTime() - 7 * DAY_MS), tomorrow];
      break;
    case "30d":
      [from, to] = [new Date(tomorrow.getTime() - 30 * DAY_MS), tomorrow];
      break;
    case "this_month":
      [from, to] = [monthStart(now, 0), tomorrow];
      break;
    case "last_month":
      [from, to] = [monthStart(now, -1), monthStart(now, 0)];
      break;
    case "custom": {
      // The schema makes sure both days are there and in order; fall back to today otherwise.
      from = query.from ? dayStart(query.from) : today;
      to = query.to ? new Date(dayStart(query.to).getTime() + DAY_MS) : tomorrow;
      const longest = new Date(from.getTime() + OWNER_SALES_MAX_DAYS * DAY_MS);
      if (to > longest) to = longest;
      if (to <= from) to = new Date(from.getTime() + DAY_MS);
      break;
    }
  }
  const days = Math.round((to.getTime() - from.getTime()) / DAY_MS);
  const length = to.getTime() - from.getTime();
  return {
    period: query.period,
    from,
    to,
    fromDay: manilaDate(from),
    toDay: manilaDate(new Date(to.getTime() - 1)),
    days,
    bucket: days === 1 ? "hour" : "day",
    previous: { from: new Date(from.getTime() - length), to: from },
  };
}

/** Derived figures, kept pure for tests. */
export function figuresOf(money: OwnerSalesMoney, outcomes: OwnerSalesOutcomes): OwnerSalesFigures {
  const decided = outcomes.accepted + outcomes.rejected + outcomes.missed;
  return {
    money,
    outcomes,
    netCentavos: money.earnedCentavos + money.adjustmentsCentavos,
    averageOrderCentavos: money.orders > 0 ? Math.round(money.grossCentavos / money.orders) : null,
    acceptanceBps: decided > 0 ? Math.round((outcomes.accepted / decided) * 10_000) : null,
  };
}

/** One bucket per hour or day of the period, zero where nothing sold. */
export function fillSeries(
  buckets: readonly OwnerSalesBucket[],
  period: SalesPeriod,
): OwnerSalesBucket[] {
  const step = period.bucket === "hour" ? HOUR_MS : DAY_MS;
  const count = Math.round((period.to.getTime() - period.from.getTime()) / step);
  const byStart = new Map(buckets.map((bucket) => [bucket.start.getTime(), bucket]));
  return Array.from({ length: count }, (_, index) => {
    const start = new Date(period.from.getTime() + index * step);
    const found = byStart.get(start.getTime());
    return { start, grossCentavos: found?.grossCentavos ?? 0, orders: found?.orders ?? 0 };
  });
}

/**
 * The merchant owner's sales dashboard (docs/BUSINESS.md §9.2.2 "Analytics", Phase 15.2): sales
 * that came through Klik Go for one store or all of the owner's stores. Owners only: branch staff
 * and admins (who have the console) are refused. Money comes from the ledger, so "net to you"
 * matches the weekly payout statement; the order list carries no customer personal data.
 */
export class OwnerSalesService {
  constructor(
    private readonly deps: {
      readonly query: IOwnerSalesQuery;
      readonly authz: AuthorizationService;
      readonly clock: Clock;
    },
  ) {}

  /** The page's data for the signed-in owner. */
  async sales(
    user: SessionUser | null,
    query: OwnerSalesQuery,
  ): Promise<Result<OwnerSales, AppError>> {
    const scope = this.scope(user, query.store);
    if (!scope.ok) return scope;
    const { stores, owned } = scope.value;
    const period = salesPeriod(query, this.deps.clock.now());
    const q = this.deps.query;
    const all = query.store === undefined;
    const [
      money,
      outcomes,
      prevMoney,
      prevOutcomes,
      series,
      hours,
      payments,
      items,
      byStore,
      lost,
      orders,
      names,
    ] = await Promise.all([
      q.money(stores, period),
      q.outcomes(stores, period),
      q.money(stores, period.previous),
      q.outcomes(stores, period.previous),
      q.series(stores, period, period.bucket),
      q.hours(stores, period),
      q.payments(stores, period),
      q.items(stores, period, TOP_ITEMS),
      all && stores.length > 1 ? q.byStore(stores, period) : Promise.resolve([]),
      q.lost(stores, period),
      q.orders(stores, period, PAGE_ROWS + 1),
      q.storeNames(owned),
    ]);
    return ok({
      period,
      stores: [...names].sort((a, b) => a.name.localeCompare(b.name)),
      storeId: query.store ?? null,
      current: figuresOf(money, outcomes),
      previous: figuresOf(prevMoney, prevOutcomes),
      series: fillSeries(series, period),
      hours,
      payments,
      items,
      byStore: [...byStore].sort((a, b) => b.money.grossCentavos - a.money.grossCentavos),
      lost,
      orders: orders.slice(0, PAGE_ROWS),
      ordersTruncated: orders.length > PAGE_ROWS,
    });
  }

  /** The period's orders as a CSV for the owner's bookkeeping (no customer personal data). */
  async exportCsv(
    user: SessionUser | null,
    query: OwnerSalesQuery,
  ): Promise<Result<CsvFile, AppError>> {
    const scope = this.scope(user, query.store);
    if (!scope.ok) return scope;
    const period = salesPeriod(query, this.deps.clock.now());
    const rows = await this.deps.query.orders(scope.value.stores, period, EXPORT_ROWS);
    return ok(salesCsvOf(rows, period));
  }

  /** The stores this owner may see: the one asked for, or every store they own. */
  private scope(
    user: SessionUser | null,
    store: string | undefined,
  ): Result<{ stores: string[]; owned: string[] }, AppError> {
    const surface = authorize(this.deps.authz, user, { type: "surface.open", surface: "merchant" });
    if (!surface.ok) return surface;
    const owned = this.deps.authz.ownedMerchantIdsOf(surface.value);
    if (owned.length === 0) return err(new ForbiddenError("Only store owners see sales."));
    if (store !== undefined) {
      const allowed = authorize(this.deps.authz, user, {
        type: "merchant.sales",
        merchantId: store,
      });
      if (!allowed.ok) return allowed;
    }
    return ok({ stores: store === undefined ? owned : [store], owned });
  }
}

/** One line per order; amounts are bare peso numbers so a spreadsheet can total them. */
export function salesCsvOf(rows: readonly OwnerSaleRow[], period: SalesPeriod): CsvFile {
  const peso = (centavos: Centavos | null): CsvCell => (centavos === null ? null : { centavos });
  return {
    filename: `klikgo-sales-${period.fromDay}-to-${period.toDay}.csv`,
    body: toCsv(
      [
        "Order",
        "Store",
        "Placed (Manila)",
        "Delivered (Manila)",
        "Status",
        "Items",
        "Payment",
        "Item subtotal (PHP)",
        "Klik Go commission (PHP)",
        "Earned (PHP)",
      ],
      rows.map((row): CsvCell[] => [
        row.code,
        row.storeName,
        formatManilaDateTime(row.placedAt),
        row.deliveredAt ? formatManilaDateTime(row.deliveredAt) : null,
        row.status,
        row.items,
        row.method,
        peso(row.subtotalCentavos),
        peso(row.commissionCentavos),
        peso(row.earnedCentavos),
      ]),
    ),
  };
}
