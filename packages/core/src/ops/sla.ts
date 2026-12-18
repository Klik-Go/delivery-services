import type { OrderStatus } from "@klikgo/types";
import { DEFAULT_BUSINESS_SETTINGS, type BusinessSettings } from "./business-settings";
import type { OpsOrder } from "./ports";

/** How each live status is timed (docs/BUILD_PLAN.md Phase 8: amber at 80%, red at 100%). */
export interface SlaTargets {
  /** The store confirms within this many seconds (3 minutes, docs/BUSINESS.md §5.4). */
  readonly placedSeconds: number;
  /** A ready order is picked up within this many seconds. */
  readonly readySeconds: number;
  /** Delivery takes at most this many seconds after pickup. */
  readonly pickedUpSeconds: number;
  /** Used when a store did not give a prep time. */
  readonly defaultPrepMinutes: number;
}

/** The board's timers from the admin's order-time settings (Phase 14.6). */
export function slaTargetsOf(times: BusinessSettings["orderTimes"]): SlaTargets {
  return {
    placedSeconds: times.confirmSeconds,
    readySeconds: times.pickupMinutes * 60,
    pickedUpSeconds: times.rideMinutes * 60,
    defaultPrepMinutes: times.defaultPrepMinutes,
  };
}

/** The timers with today's default settings. */
export const SLA_TARGETS: SlaTargets = slaTargetsOf(DEFAULT_BUSINESS_SETTINGS.orderTimes);

export type SlaState = "on_time" | "at_risk" | "late";

export interface Sla {
  readonly state: SlaState;
  /** When the current step should be done. */
  readonly dueAt: Date;
  /** Share of the target used so far (1 = due now). */
  readonly used: number;
}

function startAndTarget(
  order: OpsOrder,
  targets: SlaTargets,
): { start: Date; seconds: number } | null {
  const status: OrderStatus = order.status;
  switch (status) {
    case "placed":
      return order.placedAt ? { start: order.placedAt, seconds: targets.placedSeconds } : null;
    case "accepted":
    case "preparing":
      return order.acceptedAt
        ? {
            start: order.acceptedAt,
            seconds: (order.prepMinutes ?? targets.defaultPrepMinutes) * 60,
          }
        : null;
    case "ready":
      return order.readyAt ? { start: order.readyAt, seconds: targets.readySeconds } : null;
    case "picked_up":
      return order.pickedUpAt
        ? { start: order.pickedUpAt, seconds: targets.pickedUpSeconds }
        : null;
    case "awaiting_payment":
    case "delivered":
    case "rejected":
    case "cancelled":
    case "failed_delivery":
      return null;
  }
}

/** The order's timer for its current step, or null for finished orders. */
export function slaOf(order: OpsOrder, now: Date, targets: SlaTargets = SLA_TARGETS): Sla | null {
  const timing = startAndTarget(order, targets);
  if (!timing) return null;
  const used = (now.getTime() - timing.start.getTime()) / (timing.seconds * 1000);
  return {
    state: used >= 1 ? "late" : used >= 0.8 ? "at_risk" : "on_time",
    dueAt: new Date(timing.start.getTime() + timing.seconds * 1000),
    used: Math.max(0, used),
  };
}
