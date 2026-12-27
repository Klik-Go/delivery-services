import { z } from "zod";

// ---------------------------------------------------------------------------
// Business settings (Phase 14.6): the numbers the owner adjusts on the console's Settings page.
// They are stored as feature_flags rows (key + rollout object); these are the new rows. The
// existing `merchant_sla`, `dispatch` and `pabili` rows keep their own schemas.
// ---------------------------------------------------------------------------

/** PayMongo's checkout session lasts 30 minutes, so an unpaid order must be cancelled sooner. */
export const PAYMONGO_SESSION_MINUTES = 30;

/** `order_times`: how long each step of an order should take (docs/BUSINESS.md §5.2, §13.2). */
export const OrderTimesRolloutSchema = z
  .strictObject({
    default_prep_minutes: z.number().int().min(1).max(120),
    pickup_minutes: z.number().int().min(1, "Give riders at least a minute.").max(60),
    ride_minutes: z.number().int().min(5).max(120),
    target_minutes: z.number().int().min(10).max(180),
  })
  .refine((r) => r.target_minutes >= r.ride_minutes, {
    message: "The whole-order target can't be shorter than the ride.",
    path: ["target_minutes"],
  });
export type OrderTimesRollout = z.infer<typeof OrderTimesRolloutSchema>;

/** `unpaid_orders`: when an online order that was never paid is cancelled (OPEN_QUESTIONS Q21). */
export const UnpaidOrdersRolloutSchema = z.strictObject({
  cancel_after_minutes: z
    .number()
    .int()
    .min(5, "Give customers at least 5 minutes to pay.")
    .max(
      PAYMONGO_SESSION_MINUTES - 1,
      "Keep it under 30 minutes, the time PayMongo keeps a checkout open.",
    ),
});
export type UnpaidOrdersRollout = z.infer<typeof UnpaidOrdersRolloutSchema>;

/** `rider_coaching`: who appears on the coaching list (docs/BUSINESS.md §5.3). */
export const RiderCoachingRolloutSchema = z.strictObject({
  min_rating: z.number().min(1).max(5, "Ratings go up to 5 stars."),
  min_ratings: z.number().int().min(1).max(100),
});
export type RiderCoachingRollout = z.infer<typeof RiderCoachingRolloutSchema>;

/** `stores`: the default commission and the missed-confirmation strikes (Q18, Q26). */
export const StoresRolloutSchema = z.strictObject({
  default_commission_bps: z.number().int().min(0).max(5000, "Keep the default at 50% or less."),
  strike_alert_count: z.number().int().min(1).max(50),
  strike_window_days: z.number().int().min(1).max(90),
});
export type StoresRollout = z.infer<typeof StoresRolloutSchema>;

/**
 * `points` (Phase 14.10, OPEN_QUESTIONS Q42): how customers earn points and where the tiers
 * start. The row's switch is "Launch points": off, customers see nothing; points are recorded
 * either way so tiers have history on launch day.
 */
export const PointsRolloutSchema = z
  .strictObject({
    // ₱1 to ₱1,000 of items per point.
    centavos_per_point: z
      .number()
      .int("Use whole centavos.")
      .min(100, "Give at least ₱1 per point.")
      .max(100_000, "Keep it at ₱1,000 per point or less."),
    silver_points: z.number().int().min(1, "Silver starts at 1 point or more.").max(10_000_000),
    gold_points: z.number().int().min(2).max(10_000_000),
  })
  .refine((r) => r.gold_points > r.silver_points, {
    message: "Gold has to start above Silver.",
    path: ["gold_points"],
  });
export type PointsRollout = z.infer<typeof PointsRolloutSchema>;

// ---------------------------------------------------------------------------
// How each value is shown on the Settings page. The page turns stored values (centavos,
// seconds, basis points, metres) into what people type (pesos, minutes, percent, km) and back.
// ---------------------------------------------------------------------------

/** What the field shows next to the number. */
export type SettingUnit =
  | "pesos"
  | "minutes"
  | "seconds"
  | "percent"
  | "km"
  | "kph"
  | "stars"
  | "days"
  | "count"
  | "points";

/** How the stored number relates to the number on screen. */
export type SettingStorage = "same" | "centavos" | "seconds_as_minutes" | "bps" | "metres_as_km";

export type SettingField =
  | {
      readonly kind: "number";
      /** The key inside the flag's rollout object. */
      readonly key: string;
      readonly unit: SettingUnit;
      readonly stored: SettingStorage;
      /** The smallest change the field accepts, in screen units. */
      readonly step: number;
    }
  | { readonly kind: "choice"; readonly key: string; readonly choices: readonly string[] }
  | { readonly kind: "choices"; readonly key: string; readonly choices: readonly string[] };

/** One box on the Settings page: one feature_flags row. */
export interface SettingGroup {
  readonly flag: string;
  /** Rows that are only numbers have no on/off switch (they are always on). */
  readonly switchable: boolean;
  readonly fields: readonly SettingField[];
}

const num = (
  key: string,
  unit: SettingUnit,
  stored: SettingStorage = "same",
  step = 1,
): SettingField => ({ kind: "number", key, unit, stored, step });

/** Every known settings row in the order the page shows them, grouped by area. */
export const SETTING_GROUPS: readonly SettingGroup[] = [
  {
    flag: "order_times",
    switchable: false,
    fields: [
      num("default_prep_minutes", "minutes"),
      num("pickup_minutes", "minutes"),
      num("ride_minutes", "minutes"),
      num("target_minutes", "minutes"),
    ],
  },
  {
    flag: "merchant_sla",
    switchable: true,
    fields: [
      num("sms_after_s", "minutes", "seconds_as_minutes", 0.25),
      num("flag_after_s", "minutes", "seconds_as_minutes", 0.25),
      num("cancel_after_s", "minutes", "seconds_as_minutes", 0.25),
    ],
  },
  {
    flag: "unpaid_orders",
    switchable: false,
    fields: [num("cancel_after_minutes", "minutes")],
  },
  {
    flag: "dispatch",
    switchable: true,
    fields: [
      num("rider_base_centavos", "pesos", "centavos", 0.01),
      num("rider_per_km_centavos", "pesos", "centavos", 0.01),
      num("rider_free_km", "km", "same", 0.1),
      num("offer_seconds", "seconds"),
      num("max_attempts", "count"),
      num("max_distance_m", "km", "metres_as_km", 0.1),
      { kind: "choice", key: "start", choices: ["accept", "before_ready"] },
      num("lead_minutes", "minutes"),
      num("pin_threshold_centavos", "pesos", "centavos", 0.01),
      num("avg_speed_kph", "kph", "same", 1),
    ],
  },
  {
    flag: "rider_coaching",
    switchable: false,
    fields: [num("min_rating", "stars", "same", 0.1), num("min_ratings", "count")],
  },
  {
    flag: "stores",
    switchable: false,
    fields: [
      num("default_commission_bps", "percent", "bps", 0.01),
      num("strike_alert_count", "count"),
      num("strike_window_days", "days"),
    ],
  },
  {
    flag: "pabili",
    switchable: true,
    fields: [
      num("max_item_centavos", "pesos", "centavos", 0.01),
      num("service_fee_centavos", "pesos", "centavos", 0.01),
      num("max_items", "count"),
      num("max_trip_m", "km", "metres_as_km", 0.1),
    ],
  },
  {
    flag: "points",
    switchable: true,
    fields: [
      num("centavos_per_point", "pesos", "centavos", 0.01),
      num("silver_points", "points"),
      num("gold_points", "points"),
    ],
  },
  {
    flag: "kyc_retention",
    switchable: true,
    fields: [num("rejected_days", "days"), num("inactive_days", "days")],
  },
  { flag: "invite_only", switchable: true, fields: [num("max_customers", "count")] },
  {
    flag: "pilot_scope",
    switchable: true,
    fields: [{ kind: "choices", key: "categories", choices: ["food", "grocery", "pharmacy"] }],
  },
];

/** The group for a flag, if the page knows it. */
export function settingGroupOf(flag: string): SettingGroup | undefined {
  return SETTING_GROUPS.find((group) => group.flag === flag);
}

const FACTOR: Readonly<Record<SettingStorage, number>> = {
  same: 1,
  centavos: 100,
  seconds_as_minutes: 60,
  bps: 100,
  metres_as_km: 1000,
};

/** A stored value as the field shows it (3500 centavos → 35 pesos, 180 s → 3 minutes). */
export function shownValue(stored: SettingStorage, value: number): number {
  // Rounded to 4 places so 0.1 steps don't show as 0.30000000000000004.
  return Math.round((value / FACTOR[stored]) * 10_000) / 10_000;
}

/**
 * What the field holds, as it is stored (35 pesos → 3500 centavos). Values stored as whole
 * units (centavos, seconds, basis points, metres) are rounded to whole numbers.
 */
export function storedValue(stored: SettingStorage, value: number): number {
  const raw = value * FACTOR[stored];
  return stored === "same" ? raw : Math.round(raw);
}
