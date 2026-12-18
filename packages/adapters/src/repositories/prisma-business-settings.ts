import {
  DEFAULT_BUSINESS_SETTINGS,
  type BusinessSettings,
  type IBusinessSettings,
} from "@klikgo/core";
import type { PrismaClient } from "@klikgo/db";
import {
  MerchantSlaRolloutSchema,
  OrderTimesRolloutSchema,
  RiderCoachingRolloutSchema,
  StoresRolloutSchema,
  UnpaidOrdersRolloutSchema,
} from "@klikgo/types";
import type { z } from "zod";

const KEYS = ["merchant_sla", "order_times", "unpaid_orders", "rider_coaching", "stores"] as const;

/** A flag's settings when they are valid; a missing or broken row falls back to the defaults. */
function parse<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> | null {
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/**
 * The Settings page's business numbers (Phase 14.6), read from feature_flags and cached briefly
 * like the other switches, so a change applies on every server within seconds and at once here.
 */
export class PrismaBusinessSettings implements IBusinessSettings {
  private cache: { at: number; value: BusinessSettings } | null = null;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly ttlMs = 10_000,
    private readonly now: () => number = () => Date.now(),
  ) {}

  /** Drops the cache (an admin changed a flag on this server). */
  forget(): void {
    this.cache = null;
  }

  async current(): Promise<BusinessSettings> {
    if (this.cache && this.now() - this.cache.at <= this.ttlMs) return this.cache.value;
    const rows = await this.prisma.feature_flags.findMany({
      where: { key: { in: [...KEYS] } },
      select: { key: true, rollout: true },
    });
    const rollout = (key: (typeof KEYS)[number]): unknown =>
      rows.find((row) => row.key === key)?.rollout ?? null;
    const d = DEFAULT_BUSINESS_SETTINGS;
    const sla = parse(MerchantSlaRolloutSchema, rollout("merchant_sla"));
    const times = parse(OrderTimesRolloutSchema, rollout("order_times"));
    const unpaid = parse(UnpaidOrdersRolloutSchema, rollout("unpaid_orders"));
    const coaching = parse(RiderCoachingRolloutSchema, rollout("rider_coaching"));
    const stores = parse(StoresRolloutSchema, rollout("stores"));
    const value: BusinessSettings = {
      orderTimes: {
        confirmSeconds: sla?.cancel_after_s ?? d.orderTimes.confirmSeconds,
        defaultPrepMinutes: times?.default_prep_minutes ?? d.orderTimes.defaultPrepMinutes,
        pickupMinutes: times?.pickup_minutes ?? d.orderTimes.pickupMinutes,
        rideMinutes: times?.ride_minutes ?? d.orderTimes.rideMinutes,
        targetMinutes: times?.target_minutes ?? d.orderTimes.targetMinutes,
      },
      unpaidCancelMinutes: unpaid?.cancel_after_minutes ?? d.unpaidCancelMinutes,
      coaching: coaching
        ? { minRating: coaching.min_rating, minRatings: coaching.min_ratings }
        : d.coaching,
      stores: stores
        ? {
            defaultCommissionBps: stores.default_commission_bps,
            strikeAlertCount: stores.strike_alert_count,
            strikeWindowDays: stores.strike_window_days,
          }
        : d.stores,
    };
    this.cache = { at: this.now(), value };
    return value;
  }
}
