import type { OrderStatus } from "@klikgo/types";
import type { ZoneScope } from "../ops/ports";
import type { Centavos } from "../shared/money";

/** Orders and money for one Manila day (all hours so far for today). */
export interface DayFigures {
  readonly grossCentavos: Centavos;
  /** Orders placed that day (any outcome). */
  readonly orders: number;
  readonly cancelled: number;
  /** Placed → delivered, for orders delivered that day; null when none were delivered. */
  readonly avgDeliveryMinutes: number | null;
  /** Orders placed in each Manila hour, 0–23. */
  readonly ordersByHour: readonly number[];
  /** Gross in each Manila hour, 0–23 (for the sales sparkline). */
  readonly grossByHour: readonly Centavos[];
}

/** Rider supply against demand in one zone. */
export interface ZoneSupply {
  readonly zoneId: string;
  readonly zoneName: string;
  readonly ridersOnline: number;
  readonly liveOrders: number;
}

/** One row of the overview's live-orders table. */
export interface OverviewOrder {
  readonly id: string;
  readonly code: string;
  readonly zoneId: string;
  readonly status: OrderStatus;
  readonly merchantName: string;
  readonly zoneName: string;
  readonly riderName: string | null;
  readonly totalCentavos: Centavos;
  readonly placedAt: Date | null;
}

/** A promo that is close to its redemption limit. */
export interface PromoNearLimit {
  readonly code: string;
  readonly used: number;
  readonly limit: number;
}

/** Raw counts the overview is built from (one database round trip per group). */
export interface OverviewSnapshot {
  readonly liveOrders: number;
  readonly ridersActive: number;
  readonly ridersOnline: number;
  readonly ridersOnDelivery: number;
  readonly merchantsOpen: number;
  readonly today: DayFigures;
  readonly sameDayLastWeek: DayFigures;
  readonly zones: readonly ZoneSupply[];
  readonly recentOrders: readonly OverviewOrder[];
  readonly pendingApplications: number;
  readonly oldestApplicationAt: Date | null;
  readonly pendingKycDocuments: number;
  readonly failedPayouts: number;
  readonly promosNearLimit: readonly PromoNearLimit[];
  readonly inactiveZones: readonly { readonly zoneId: string; readonly zoneName: string }[];
}

/** Read model for the console overview. */
export interface IConsoleOverviewQuery {
  /**
   * Everything the overview shows for the zones in `scope`. `todayStart` and `weekAgoStart` are
   * Manila midnights (UTC instants); "last week" covers the same hours as today so far.
   */
  snapshot(input: {
    readonly scope: ZoneScope;
    readonly todayStart: Date;
    readonly weekAgoStart: Date;
    readonly now: Date;
  }): Promise<OverviewSnapshot>;

  /** The person's profile name (for the greeting and the console's user card). */
  viewerName(userId: string): Promise<string | null>;
}
