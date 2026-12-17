import type { AreaStatus, ConsolePromoTab } from "@klikgo/types";
import { slugify } from "../merchant/slug";
import { manilaDate } from "../shared/time";

/*
 * Rules shared by the console's catalog and coverage screens (Phase 14.2c): how a promo code's or
 * an area's status is read, how a tag's slug is made, and the recent activity a drawer shows.
 * The SQL behind each list applies the same rules; the tests pin both to these functions.
 */

/** One line of a record's history, from the activity (audit) log. */
export interface ActivityEntry {
  readonly action: string;
  readonly at: Date;
  readonly actorName: string | null;
  /** The reason given for the change, when it needed one. */
  readonly reason: string | null;
}

/** Most activity lines a drawer shows. */
export const ACTIVITY_LIMIT = 10;

export interface IEntityActivity {
  /** The latest changes to one record, newest first. */
  recent(entityType: string, entityId: string, limit: number): Promise<ActivityEntry[]>;
}

/**
 * A slug for a tag or an area, from its name ("Best Seller!" → "best-seller"), at most `max`
 * characters. Null when the name has no letters or digits to build one from.
 */
export function slugFor(name: string, max: number): string | null {
  const full = slugify(name);
  // slugify falls back to "store" for names without letters or digits.
  if (full === "store" && !name.toLowerCase().includes("store")) return null;
  let slug = full.slice(0, max);
  while (slug.endsWith("-")) slug = slug.slice(0, -1);
  return slug.length >= 2 ? slug : null;
}

/** The first moment of the Manila calendar month `now` falls in. */
export function manilaMonthStart(now: Date): Date {
  return new Date(`${manilaDate(now).slice(0, 7)}-01T00:00:00+08:00`);
}

export type PromoStatus = Exclude<ConsolePromoTab, "all">;

/** What the promo status rule reads. */
export interface PromoStatusFacts {
  readonly isActive: boolean;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly redemptions: number;
  readonly maxRedemptions: number | null;
  readonly discountGivenCentavos: number;
  readonly budgetCentavos: number | null;
}

/**
 * Expired wins (past its end, out of uses or out of budget: customers can no longer use it,
 * whatever its switch says); then paused (switched off); then scheduled (not started); else active.
 */
export function promoStatus(promo: PromoStatusFacts, now: Date): PromoStatus {
  const usedUp = promo.maxRedemptions !== null && promo.redemptions >= promo.maxRedemptions;
  const spent =
    promo.budgetCentavos !== null && promo.discountGivenCentavos >= promo.budgetCentavos;
  if (promo.endsAt <= now || usedUp || spent) return "expired";
  if (!promo.isActive) return "paused";
  if (promo.startsAt > now) return "scheduled";
  return "active";
}

/**
 * Live when switched on; otherwise "coming soon" while its launch day is still ahead (Manila),
 * else paused.
 */
export function areaStatus(
  area: { readonly isActive: boolean; readonly launchesOn: string | null },
  today: string,
): AreaStatus {
  if (area.isActive) return "live";
  if (area.launchesOn !== null && area.launchesOn > today) return "coming_soon";
  return "paused";
}
