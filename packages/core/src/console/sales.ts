import type { CsvFile } from "../finance/payout-service";
import { salesCsv } from "./exports";
import {
  type ConsoleSalesQuery,
  type ConsoleSalesTab,
  type PaymentMethod,
  type PaymentStatus,
} from "@klikgo/types";
import type { SessionUser } from "../auth/session-user";
import type { ConsoleAccess } from "../ops/console-access";
import type { ZoneScope } from "../ops/ports";
import { manilaMidnight } from "../pilot/kpi-service";
import type { Clock } from "../ports/clock";
import type { AppError } from "../shared/errors";
import type { Centavos } from "../shared/money";
import { ok, type Result } from "../shared/result";
import {
  auditedExport,
  EXPORT_LIMIT,
  narrowScope,
  pageWindow,
  type PageWindow,
  type RecordPage,
} from "./records";

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

/** One order's money: what the customer paid, what KlikGo kept, and where the payment stands. */
export interface ConsoleSaleRow {
  readonly kind: "order";
  readonly id: string;
  /** TX- plus the start of the payment id (or the order id for a cash order without one). */
  readonly reference: string;
  readonly orderCode: string;
  readonly merchantName: string;
  readonly zoneName: string;
  readonly placedAt: Date | null;
  readonly totalCentavos: Centavos;
  /** The store's commission once delivery settled the order; null before that. */
  readonly commissionCentavos: Centavos | null;
  readonly refundedCentavos: Centavos;
  readonly method: PaymentMethod;
  readonly status: PaymentStatus;
}

/** A manual credit or charge to a store or rider, booked on the ledger. */
export interface ConsoleAdjustmentRow {
  readonly kind: "adjustment";
  readonly id: string;
  /** ADJ- plus a running number. */
  readonly reference: string;
  readonly partyType: "merchant" | "rider";
  readonly partyId: string;
  readonly partyName: string;
  readonly orderCode: string | null;
  /** Positive: KlikGo owes them more. Negative: taken back. */
  readonly amountCentavos: Centavos;
  readonly reason: string;
  readonly createdAt: Date;
  readonly createdByName: string | null;
  /** The adjustment this one undoes. */
  readonly reversesReference: string | null;
  /** The adjustment that undid this one. */
  readonly reversedByReference: string | null;
}

export type ConsoleSalesRow = ConsoleSaleRow | ConsoleAdjustmentRow;

/** One bar of the gross-sales chart: a Manila day (or hour, for "today"). */
export interface SalesBucket {
  readonly start: Date;
  readonly grossCentavos: Centavos;
}

export interface SalesFigures {
  readonly grossCentavos: Centavos;
  readonly orders: number;
  readonly commissionCentavos: Centavos;
  readonly refundsCentavos: Centavos;
  readonly refunds: number;
}

export interface ConsoleSalesStats {
  readonly today: SalesFigures;
  /** The same weekday a week ago, up to the same time of day. */
  readonly sameDayLastWeek: SalesFigures;
  /** Average order over the 7 days before today; null without orders. */
  readonly avgOrderLastWeekCentavos: Centavos | null;
  readonly chart: {
    readonly days: number;
    readonly bucket: "day" | "hour";
    readonly buckets: readonly SalesBucket[];
    readonly totalCentavos: Centavos;
    readonly best: SalesBucket | null;
    /** How much more an average weekend day sells than a weekday; null without both. */
    readonly weekendLiftBps: number | null;
  };
}

export interface ConsoleSalesFilter {
  readonly scope: ZoneScope;
  readonly tab: ConsoleSalesTab;
  readonly q: string | undefined;
  readonly method: PaymentMethod | undefined;
}

export interface IConsoleSalesQuery {
  rows(filter: ConsoleSalesFilter, window: PageWindow): Promise<ConsoleSalesRow[]>;
  counts(filter: Omit<ConsoleSalesFilter, "tab">): Promise<Record<ConsoleSalesTab, number>>;
  figures(scope: ZoneScope, from: Date, to: Date): Promise<SalesFigures>;
  series(
    scope: ZoneScope,
    from: Date,
    to: Date,
    bucket: "day" | "hour",
  ): Promise<readonly SalesBucket[]>;
}

export type ConsoleSalesPage = RecordPage<ConsoleSalesRow, ConsoleSalesTab, ConsoleSalesStats>;

/** No sales: the starting point for fakes and empty zones. */
export const EMPTY_SALES_FIGURES: SalesFigures = {
  grossCentavos: 0,
  orders: 0,
  commissionCentavos: 0,
  refundsCentavos: 0,
  refunds: 0,
};

/** Saturday or Sunday in Manila (UTC+8, no daylight saving). */
function isWeekend(start: Date): boolean {
  const day = new Date(start.getTime() + 8 * HOUR_MS).getUTCDay();
  return day === 0 || day === 6;
}

function average(values: readonly number[]): number | null {
  return values.length === 0 ? null : values.reduce((sum, v) => sum + v, 0) / values.length;
}

/** Fills missing buckets with zero so the chart always has one bar per day or hour. */
function fill(
  buckets: readonly SalesBucket[],
  from: Date,
  count: number,
  step: number,
): SalesBucket[] {
  const byStart = new Map(buckets.map((bucket) => [bucket.start.getTime(), bucket.grossCentavos]));
  return Array.from({ length: count }, (_, index) => {
    const start = new Date(from.getTime() + index * step);
    return { start, grossCentavos: byStart.get(start.getTime()) ?? 0 };
  });
}

export function chartOf(
  buckets: readonly SalesBucket[],
  days: number,
  bucket: "day" | "hour",
): ConsoleSalesStats["chart"] {
  const totalCentavos = buckets.reduce((sum, b) => sum + b.grossCentavos, 0);
  const best = buckets.reduce<SalesBucket | null>(
    (top, b) => (b.grossCentavos > 0 && (!top || b.grossCentavos > top.grossCentavos) ? b : top),
    null,
  );
  let weekendLiftBps: number | null = null;
  if (bucket === "day") {
    const weekend = average(buckets.filter((b) => isWeekend(b.start)).map((b) => b.grossCentavos));
    const weekday = average(buckets.filter((b) => !isWeekend(b.start)).map((b) => b.grossCentavos));
    if (weekend !== null && weekday !== null && weekday > 0) {
      weekendLiftBps = Math.round(((weekend - weekday) / weekday) * 10_000);
    }
  }
  return { days, bucket, buckets, totalCentavos, best, weekendLiftBps };
}

/**
 * The console's Sales screen (admins): every order's payment and commission, manual ledger
 * adjustments, and the gross-sales trend. Gross is subtotal plus delivery, service and small-order
 * fees of orders that reached a store, the same figure the overview shows. Money changes go
 * through RefundService (customers) and LedgerAdjustmentService (stores and riders).
 */
export class ConsoleSalesService {
  constructor(
    private readonly deps: {
      readonly access: ConsoleAccess;
      readonly query: IConsoleSalesQuery;
      readonly clock: Clock;
    },
  ) {}

  async list(
    user: SessionUser | null,
    input: ConsoleSalesQuery,
  ): Promise<Result<ConsoleSalesPage, AppError>> {
    const allowed = this.deps.access.platform(user);
    if (!allowed.ok) return allowed;
    const window = pageWindow(input.page);
    // Admins hold every zone, so narrowing never comes back empty.
    const zones = narrowScope("all", input.zoneId) ?? "all";
    const now = this.deps.clock.now();
    const todayStart = manilaMidnight(now);
    const weekAgo = new Date(todayStart.getTime() - 7 * DAY_MS);
    const filter = { scope: zones, tab: input.tab, q: input.q, method: input.method };
    const bucket = input.days === 1 ? "hour" : "day";
    const chartFrom =
      bucket === "hour" ? todayStart : new Date(todayStart.getTime() - (input.days - 1) * DAY_MS);
    const [rows, counts, today, lastWeek, week, series] = await Promise.all([
      this.deps.query.rows(filter, window),
      this.deps.query.counts(filter),
      this.deps.query.figures(zones, todayStart, now),
      this.deps.query.figures(zones, weekAgo, new Date(now.getTime() - 7 * DAY_MS)),
      this.deps.query.figures(zones, weekAgo, todayStart),
      this.deps.query.series(zones, chartFrom, now, bucket),
    ]);
    const buckets =
      bucket === "hour"
        ? fill(series, chartFrom, 24, HOUR_MS)
        : fill(series, chartFrom, input.days, DAY_MS);
    return ok({
      rows,
      total: counts[input.tab],
      page: input.page,
      pageSize: window.limit,
      counts,
      stats: {
        today,
        sameDayLastWeek: lastWeek,
        avgOrderLastWeekCentavos:
          week.orders > 0 ? Math.round(week.grossCentavos / week.orders) : null,
        chart: chartOf(buckets, input.days, bucket),
      },
    });
  }

  async exportRows(
    user: SessionUser | null,
    input: Omit<ConsoleSalesQuery, "page" | "days">,
  ): Promise<Result<ConsoleSalesRow[], AppError>> {
    const allowed = this.deps.access.platform(user);
    if (!allowed.ok) return allowed;
    const zones = narrowScope("all", input.zoneId) ?? "all";
    return ok(
      await this.deps.query.rows(
        { scope: zones, tab: input.tab, q: input.q, method: input.method },
        { offset: 0, limit: EXPORT_LIMIT },
      ),
    );
  }

  /** The current tab and filters as a CSV download (audited). */
  async exportCsv(
    user: SessionUser | null,
    input: Omit<ConsoleSalesQuery, "page" | "days">,
  ): Promise<Result<CsvFile, AppError>> {
    return auditedExport(
      this.deps.access,
      user,
      "sales",
      input.tab,
      await this.exportRows(user, input),
      (rows) => salesCsv(rows, this.deps.clock.now()),
    );
  }
}
