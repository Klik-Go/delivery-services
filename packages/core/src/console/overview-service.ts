import type { SessionUser } from "../auth/session-user";
import type { IBusinessSettings } from "../ops/business-settings";
import { actingRole, type ConsoleAccess } from "../ops/console-access";
import { manilaMidnight } from "../pilot/kpi-service";
import type { Clock } from "../ports/clock";
import type { AppError } from "../shared/errors";
import { ok, type Result } from "../shared/result";
import type {
  DayFigures,
  IConsoleOverviewQuery,
  OverviewOrder,
  OverviewSnapshot,
} from "./overview-ports";

const DAY_MS = 86_400_000;
/** A zone is short of riders when each online rider has more than this many live orders. */
export const SUPPLY_WARNING_ORDERS_PER_RIDER = 3;
/** A promo needs attention once this share of its limit is used (basis points). */
export const PROMO_NEAR_LIMIT_BPS = 9_000;

/** Change against a baseline in basis points (+1240 = +12.4%); null without a baseline. */
export function changeBps(now: number, before: number): number | null {
  if (before <= 0) return null;
  return Math.round(((now - before) * 10_000) / before);
}

/** The busiest hour in [from, to) and its order count; null when no orders. */
export function peak(
  byHour: readonly number[],
  from: number,
  to: number,
): { hour: number; orders: number } | null {
  let best: { hour: number; orders: number } | null = null;
  for (let hour = from; hour < to; hour++) {
    const orders = byHour[hour] ?? 0;
    if (orders > 0 && (!best || orders > best.orders)) best = { hour, orders };
  }
  return best;
}

/** A headline figure with its comparison to the same weekday last week. */
export interface OverviewMetric {
  readonly value: number;
  readonly changeBps: number | null;
  /** Points to draw (orders or centavos per hour so far today). */
  readonly trend: readonly number[];
}

export type AttentionKind =
  | "merchant_applications"
  | "rider_documents"
  | "payouts_failed"
  | "promo_near_limit"
  | "zone_paused";

/** One "needs your attention" item; the UI words it from the kind and figures. */
export interface AttentionItem {
  readonly kind: AttentionKind;
  readonly count: number;
  readonly href: string;
  /** Promo code or zone name, when the item is about one thing. */
  readonly subject: string | null;
  /** Share of a promo's limit already used (basis points). */
  readonly usedBps: number | null;
  /** When the oldest waiting item arrived. */
  readonly since: Date | null;
}

export interface FleetZone {
  readonly zoneId: string;
  readonly zoneName: string;
  readonly ridersOnline: number;
  readonly liveOrders: number;
  /** Live orders per online rider (one decimal); null with no riders online. */
  readonly ordersPerRider: number | null;
  /** Demand is outrunning riders here. */
  readonly short: boolean;
}

export interface ConsoleOverview {
  readonly checkedAt: Date;
  readonly role: "admin" | "coordinator";
  readonly name: string | null;
  readonly liveOrders: number;
  readonly ridersOnline: number;
  readonly merchantsOpen: number;
  readonly gross: OverviewMetric;
  readonly orders: OverviewMetric;
  readonly deliveryMinutes: {
    readonly value: number | null;
    readonly vsTarget: number | null;
    readonly target: number;
  };
  readonly cancellation: {
    readonly bps: number | null;
    /** Percentage-point change (in basis points) against last week. */
    readonly changeBps: number | null;
  };
  readonly ordersByHour: readonly number[];
  readonly lunchPeak: { readonly hour: number; readonly orders: number } | null;
  readonly dinnerPeak: { readonly hour: number; readonly orders: number } | null;
  readonly fleet: {
    readonly onDelivery: number;
    readonly waiting: number;
    readonly offline: number;
    readonly total: number;
    readonly zones: readonly FleetZone[];
  };
  readonly recentOrders: readonly OverviewOrder[];
  readonly attention: readonly AttentionItem[];
}

const bpsOf = (part: number, whole: number): number | null =>
  whole > 0 ? Math.round((part * 10_000) / whole) : null;

/** Cumulative totals so a trend line climbs through the day (one point per hour so far). */
function runningTotal(values: readonly number[], hours: number): number[] {
  const out: number[] = [];
  let sum = 0;
  for (let hour = 0; hour < hours; hour++) {
    sum += values[hour] ?? 0;
    out.push(sum);
  }
  return out;
}

/** Builds the attention list from raw counts, most urgent first; empty items are left out. */
export function attentionItems(s: OverviewSnapshot, admin: boolean): AttentionItem[] {
  const items: AttentionItem[] = [];
  const base = { subject: null, usedBps: null, since: null };
  if (s.failedPayouts > 0 && admin)
    items.push({ ...base, kind: "payouts_failed", count: s.failedPayouts, href: "/admin/finance" });
  if (s.pendingApplications > 0)
    items.push({
      ...base,
      kind: "merchant_applications",
      count: s.pendingApplications,
      href: "/admin/stores?tab=pending",
      since: s.oldestApplicationAt,
    });
  if (s.pendingKycDocuments > 0)
    items.push({
      ...base,
      kind: "rider_documents",
      count: s.pendingKycDocuments,
      href: "/admin/riders?tab=pending",
    });
  if (admin)
    for (const promo of s.promosNearLimit) {
      const usedBps = bpsOf(promo.used, promo.limit);
      if (usedBps !== null && usedBps >= PROMO_NEAR_LIMIT_BPS)
        items.push({
          ...base,
          kind: "promo_near_limit",
          count: 1,
          href: "/admin/promos",
          subject: promo.code,
          usedBps,
        });
    }
  for (const zone of s.inactiveZones)
    items.push({
      ...base,
      kind: "zone_paused",
      count: 1,
      href: "/admin/zones",
      subject: zone.zoneName,
    });
  return items;
}

function metric(today: number, before: number, trend: readonly number[]): OverviewMetric {
  return { value: today, changeBps: changeBps(today, before), trend };
}

/**
 * The console's home (admin canvas "Dashboard overview"): live counts, today's sales and orders
 * against the same weekday last week, orders by hour, rider supply by zone, the newest orders and
 * what needs attention. Coordinators see only their zones; platform items (payouts, promos) are
 * for admins.
 */
export class ConsoleOverviewService {
  constructor(
    private readonly deps: {
      readonly access: ConsoleAccess;
      readonly query: IConsoleOverviewQuery;
      /** The whole-order delivery target (admin Settings, Phase 14.6). */
      readonly settings: IBusinessSettings;
      readonly clock: Clock;
    },
  ) {}

  async overview(user: SessionUser | null): Promise<Result<ConsoleOverview, AppError>> {
    const allowed = this.deps.access.scope(user);
    if (!allowed.ok) return allowed;
    const { scope } = allowed.value;
    const now = this.deps.clock.now();
    const todayStart = manilaMidnight(now);
    const [snapshot, name, settings] = await Promise.all([
      this.deps.query.snapshot({
        scope,
        todayStart,
        weekAgoStart: new Date(todayStart.getTime() - 7 * DAY_MS),
        now,
      }),
      this.deps.query.viewerName(allowed.value.user.id),
      this.deps.settings.current(),
    ]);
    const admin = actingRole(allowed.value.user) === "admin";
    const hoursSoFar = Math.min(
      24,
      Math.floor((now.getTime() - todayStart.getTime()) / 3_600_000) + 1,
    );
    const targetMinutes = settings.orderTimes.targetMinutes;
    return ok(build(snapshot, { now, admin, hoursSoFar, name, targetMinutes }));
  }

  /** Who is signed in to the console, for the user card on every page. */
  async viewer(
    user: SessionUser | null,
  ): Promise<Result<{ name: string | null; role: "admin" | "coordinator" }, AppError>> {
    const allowed = this.deps.access.scope(user);
    if (!allowed.ok) return allowed;
    return ok({
      name: await this.deps.query.viewerName(allowed.value.user.id),
      role: actingRole(allowed.value.user) === "admin" ? "admin" : "coordinator",
    });
  }
}

/** Pure assembly of the overview from a snapshot (exported for tests). */
export function build(
  s: OverviewSnapshot,
  ctx: {
    readonly now: Date;
    readonly admin: boolean;
    readonly hoursSoFar: number;
    readonly name: string | null;
    /** Placed → delivered target in minutes (docs/BUSINESS.md §13.2, OPEN_QUESTIONS Q40). */
    readonly targetMinutes: number;
  },
): ConsoleOverview {
  const today: DayFigures = s.today;
  const before: DayFigures = s.sameDayLastWeek;
  const cancelToday = bpsOf(today.cancelled, today.orders);
  const cancelBefore = bpsOf(before.cancelled, before.orders);
  const delivery = today.avgDeliveryMinutes === null ? null : Math.round(today.avgDeliveryMinutes);
  const waiting = Math.max(0, s.ridersOnline - s.ridersOnDelivery);
  return {
    checkedAt: ctx.now,
    role: ctx.admin ? "admin" : "coordinator",
    name: ctx.name,
    liveOrders: s.liveOrders,
    ridersOnline: s.ridersOnline,
    merchantsOpen: s.merchantsOpen,
    gross: metric(
      today.grossCentavos,
      before.grossCentavos,
      runningTotal(today.grossByHour, ctx.hoursSoFar),
    ),
    orders: metric(today.orders, before.orders, runningTotal(today.ordersByHour, ctx.hoursSoFar)),
    deliveryMinutes: {
      value: delivery,
      vsTarget: delivery === null ? null : delivery - ctx.targetMinutes,
      target: ctx.targetMinutes,
    },
    cancellation: {
      bps: cancelToday,
      changeBps: cancelToday === null || cancelBefore === null ? null : cancelToday - cancelBefore,
    },
    ordersByHour: Array.from({ length: 24 }, (_, hour) => today.ordersByHour[hour] ?? 0),
    lunchPeak: peak(today.ordersByHour, 10, 15),
    dinnerPeak: peak(today.ordersByHour, 17, 22),
    fleet: {
      onDelivery: s.ridersOnDelivery,
      waiting,
      offline: Math.max(0, s.ridersActive - s.ridersOnline),
      total: s.ridersActive,
      zones: s.zones.map((zone) => {
        const ordersPerRider =
          zone.ridersOnline > 0
            ? Math.round((zone.liveOrders / zone.ridersOnline) * 10) / 10
            : null;
        return {
          ...zone,
          ordersPerRider,
          short:
            zone.liveOrders > 0 &&
            (ordersPerRider === null || ordersPerRider > SUPPLY_WARNING_ORDERS_PER_RIDER),
        };
      }),
    },
    recentOrders: s.recentOrders,
    attention: attentionItems(s, ctx.admin),
  };
}
