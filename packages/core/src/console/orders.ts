import type { CsvFile } from "../finance/payout-service";
import { ordersCsv } from "./exports";
import {
  CONSOLE_ORDER_TABS,
  type ConsoleOrderTab,
  type ConsoleOrdersQuery,
  type OrderStatus,
  type PaymentMethod,
  type PaymentStatus,
} from "@klikgo/types";
import type { SessionUser } from "../auth/session-user";
import type { IBusinessSettings } from "../ops/business-settings";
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
  zeroCounts,
  type PageWindow,
  type RecordPage,
} from "./records";

/** One order in the console's Orders list. */
export interface ConsoleOrderRow {
  readonly id: string;
  readonly code: string;
  readonly status: OrderStatus;
  readonly zoneId: string;
  readonly zoneName: string;
  readonly customerName: string | null;
  readonly merchantName: string;
  readonly riderName: string | null;
  readonly totalCentavos: Centavos;
  readonly paymentMethod: PaymentMethod;
  readonly paymentStatus: PaymentStatus;
  readonly placedAt: Date | null;
  readonly scheduledFor: Date | null;
  /** The delivery address snapshot (street, barangay, city) for the drawer. */
  readonly address: string | null;
}

/** The headline cards and the stage strip above the Orders list. */
export interface ConsoleOrderStats {
  /** Placed through picked up. */
  readonly live: number;
  /** Placed in the last hour. */
  readonly placedLastHour: number;
  /** Placed → delivered, average over today's deliveries; null before the first one. */
  readonly avgDeliveryMinutes: number | null;
  /** Accepted by the store, no rider yet. */
  readonly unassigned: number;
  /** How long the oldest of those has waited since the store accepted. */
  readonly longestUnassignedMinutes: number | null;
  readonly cancelledToday: number;
  /** Every order that reached a store today (for the cancellation share). */
  readonly ordersToday: number;
  readonly stages: {
    readonly placed: number;
    readonly preparing: number;
    readonly ready: number;
    readonly findingRider: number;
    readonly onTheWay: number;
    readonly deliveredToday: number;
  };
}

export interface ConsoleOrderFilter {
  readonly scope: ZoneScope;
  readonly tab: ConsoleOrderTab;
  readonly q: string | undefined;
  readonly method: PaymentMethod | undefined;
  readonly now: Date;
}

export interface IConsoleOrdersQuery {
  rows(filter: ConsoleOrderFilter, window: PageWindow): Promise<ConsoleOrderRow[]>;
  /** Rows per tab for the same search and filters (the tab itself is ignored). */
  counts(filter: Omit<ConsoleOrderFilter, "tab">): Promise<Record<ConsoleOrderTab, number>>;
  stats(input: {
    readonly scope: ZoneScope;
    readonly todayStart: Date;
    readonly now: Date;
  }): Promise<ConsoleOrderStats>;
}

/** The stats with the placed → delivered target they are judged against (admin Settings). */
export type ConsoleOrderStatsView = ConsoleOrderStats & { readonly targetMinutes: number };

export type ConsoleOrdersPage = RecordPage<ConsoleOrderRow, ConsoleOrderTab, ConsoleOrderStatsView>;

const EMPTY_STATS: ConsoleOrderStats = {
  live: 0,
  placedLastHour: 0,
  avgDeliveryMinutes: null,
  unassigned: 0,
  longestUnassignedMinutes: null,
  cancelledToday: 0,
  ordersToday: 0,
  stages: { placed: 0, preparing: 0, ready: 0, findingRider: 0, onTheWay: 0, deliveredToday: 0 },
};

/**
 * Every order across KlikGo for the console's Orders screen (admins: all zones; coordinators:
 * theirs). Changing an order still goes through AdminOrderService (assign, cancel, refund, notes)
 * so each change keeps its reason, audit row and state-machine check.
 */
export class ConsoleOrdersService {
  constructor(
    private readonly deps: {
      readonly access: ConsoleAccess;
      readonly query: IConsoleOrdersQuery;
      /** The whole-order delivery target (Phase 14.6). */
      readonly settings: IBusinessSettings;
      readonly clock: Clock;
    },
  ) {}

  async list(
    user: SessionUser | null,
    input: ConsoleOrdersQuery,
  ): Promise<Result<ConsoleOrdersPage, AppError>> {
    const allowed = this.deps.access.scope(user);
    if (!allowed.ok) return allowed;
    const window = pageWindow(input.page);
    const scope = narrowScope(allowed.value.scope, input.zoneId);
    const { targetMinutes } = (await this.deps.settings.current()).orderTimes;
    if (!scope) {
      return ok({
        rows: [],
        total: 0,
        page: input.page,
        pageSize: window.limit,
        counts: zeroCounts(CONSOLE_ORDER_TABS),
        stats: { ...EMPTY_STATS, targetMinutes },
      });
    }
    const now = this.deps.clock.now();
    const filter = { scope, tab: input.tab, q: input.q, method: input.method, now };
    const [rows, counts, stats] = await Promise.all([
      this.deps.query.rows(filter, window),
      this.deps.query.counts(filter),
      this.deps.query.stats({ scope, todayStart: manilaMidnight(now), now }),
    ]);
    return ok({
      rows,
      total: counts[input.tab],
      page: input.page,
      pageSize: window.limit,
      counts,
      stats: { ...stats, targetMinutes },
    });
  }

  /** The rows of the current tab and filters for a CSV download (no paging, capped). */
  async exportRows(
    user: SessionUser | null,
    input: Omit<ConsoleOrdersQuery, "page">,
  ): Promise<Result<ConsoleOrderRow[], AppError>> {
    const allowed = this.deps.access.scope(user);
    if (!allowed.ok) return allowed;
    const scope = narrowScope(allowed.value.scope, input.zoneId);
    if (!scope) return ok([]);
    const filter = {
      scope,
      tab: input.tab,
      q: input.q,
      method: input.method,
      now: this.deps.clock.now(),
    };
    return ok(await this.deps.query.rows(filter, { offset: 0, limit: EXPORT_LIMIT }));
  }

  /** The current tab and filters as a CSV download (audited). */
  async exportCsv(
    user: SessionUser | null,
    input: Omit<ConsoleOrdersQuery, "page">,
  ): Promise<Result<CsvFile, AppError>> {
    return auditedExport(
      this.deps.access,
      user,
      "orders",
      input.tab,
      await this.exportRows(user, input),
      (rows) => ordersCsv(rows, this.deps.clock.now()),
    );
  }
}
