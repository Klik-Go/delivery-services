import { describe, expect, it } from "vitest";
import {
  OrderTimesRolloutSchema,
  PointsRolloutSchema,
  SETTING_GROUPS,
  StoresRolloutSchema,
  UnpaidOrdersRolloutSchema,
  settingGroupOf,
  shownValue,
  storedValue,
} from "./business-settings";
import { FLAG_ROLLOUT_SCHEMAS } from "./ops";

/** Today's values of every row the Settings page knows (as the migrations seed them). */
const TODAY: Readonly<Record<string, Readonly<Record<string, unknown>>>> = {
  order_times: {
    default_prep_minutes: 15,
    pickup_minutes: 10,
    ride_minutes: 30,
    target_minutes: 35,
  },
  merchant_sla: { sms_after_s: 60, flag_after_s: 120, cancel_after_s: 180 },
  unpaid_orders: { cancel_after_minutes: 25 },
  dispatch: {
    offer_seconds: 30,
    max_attempts: 5,
    max_distance_m: 5000,
    start: "accept",
    lead_minutes: 10,
    pin_threshold_centavos: 50000,
    rider_base_centavos: 3500,
    rider_per_km_centavos: 1000,
    rider_free_km: 2,
    avg_speed_kph: 20,
  },
  rider_coaching: { min_rating: 3.5, min_ratings: 5 },
  stores: { default_commission_bps: 2000, strike_alert_count: 3, strike_window_days: 7 },
  pabili: {
    max_item_centavos: 150000,
    service_fee_centavos: 4900,
    max_items: 20,
    max_trip_m: 5000,
  },
  kyc_retention: { rejected_days: 180, inactive_days: 730 },
  invite_only: { max_customers: 200 },
  pilot_scope: { categories: ["food"] },
  points: { centavos_per_point: 1000, silver_points: 500, gold_points: 1500 },
};

describe("business settings (Phase 14.6)", () => {
  it("shows every field of every known row, and today's values pass the server's checks", () => {
    for (const group of SETTING_GROUPS) {
      const today = TODAY[group.flag];
      expect(today, group.flag).toBeDefined();
      expect(group.fields.map((f) => f.key).sort(), group.flag).toEqual(
        Object.keys(today ?? {}).sort(),
      );
      expect(FLAG_ROLLOUT_SCHEMAS[group.flag]?.safeParse(today).success, group.flag).toBe(true);
    }
    expect(settingGroupOf("stores")?.switchable).toBe(false);
    expect(settingGroupOf("online_payments")).toBeUndefined();
  });

  it("turns stored values into what people type and back", () => {
    expect(shownValue("centavos", 3500)).toBe(35);
    expect(storedValue("centavos", 35.5)).toBe(3550);
    expect(shownValue("seconds_as_minutes", 180)).toBe(3);
    expect(storedValue("seconds_as_minutes", 2.5)).toBe(150);
    expect(shownValue("bps", 2000)).toBe(20);
    expect(storedValue("bps", 17.5)).toBe(1750);
    expect(shownValue("metres_as_km", 5000)).toBe(5);
    expect(storedValue("metres_as_km", 0.3)).toBe(300);
    expect(storedValue("same", 3.5)).toBe(3.5);
    expect(shownValue("same", 0.1 + 0.2)).toBe(0.3);
  });

  it("keeps the unpaid-order wait under PayMongo's 30-minute checkout", () => {
    expect(UnpaidOrdersRolloutSchema.safeParse({ cancel_after_minutes: 29 }).success).toBe(true);
    const tooLong = UnpaidOrdersRolloutSchema.safeParse({ cancel_after_minutes: 30 });
    expect(!tooLong.success && tooLong.error.issues[0]?.message).toBe(
      "Keep it under 30 minutes, the time PayMongo keeps a checkout open.",
    );
  });

  it("rejects a whole-order target shorter than the ride", () => {
    const parsed = OrderTimesRolloutSchema.safeParse({ ...TODAY.order_times, target_minutes: 20 });
    expect(!parsed.success && parsed.error.issues[0]?.path).toEqual(["target_minutes"]);
  });

  it("caps the default commission at 50% and needs whole basis points", () => {
    const ok = { default_commission_bps: 2000, strike_alert_count: 3, strike_window_days: 7 };
    expect(StoresRolloutSchema.safeParse(ok).success).toBe(true);
    expect(StoresRolloutSchema.safeParse({ ...ok, default_commission_bps: 5001 }).success).toBe(
      false,
    );
    expect(StoresRolloutSchema.safeParse({ ...ok, default_commission_bps: 12.5 }).success).toBe(
      false,
    );
  });

  it("needs Gold above Silver and a whole-centavo earning rate (Phase 14.10)", () => {
    const ok = { centavos_per_point: 1000, silver_points: 500, gold_points: 1500 };
    expect(PointsRolloutSchema.safeParse(ok).success).toBe(true);
    const same = PointsRolloutSchema.safeParse({ ...ok, gold_points: 500 });
    expect(!same.success && same.error.issues[0]?.path).toEqual(["gold_points"]);
    expect(PointsRolloutSchema.safeParse({ ...ok, centavos_per_point: 0 }).success).toBe(false);
    expect(PointsRolloutSchema.safeParse({ ...ok, centavos_per_point: 99.5 }).success).toBe(false);
    expect(settingGroupOf("points")?.switchable).toBe(true);
  });
});
