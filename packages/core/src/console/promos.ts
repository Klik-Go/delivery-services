import {
  type ConsolePromosQuery,
  type ConsolePromoTab,
  type PromoType,
  type PromoUpdateInput,
} from "@klikgo/types";
import type { SessionUser } from "../auth/session-user";
import type { CsvFile } from "../finance/payout-service";
import type { ConsoleAccess } from "../ops/console-access";
import { manilaMidnight } from "../pilot/kpi-service";
import type { Clock } from "../ports/clock";
import { ConflictError, NotFoundError, ValidationError, type AppError } from "../shared/errors";
import { err, ok, type Result } from "../shared/result";
import {
  ACTIVITY_LIMIT,
  promoStatus,
  type ActivityEntry,
  type IEntityActivity,
  type PromoStatus,
  type PromoStatusFacts,
} from "./catalog";
import { promosCsv } from "./exports";
import {
  auditedExport,
  EXPORT_LIMIT,
  pageWindow,
  type PageWindow,
  type RecordPage,
} from "./records";

const DAY_MS = 86_400_000;

export interface ConsolePromoRow extends PromoStatusFacts {
  readonly id: string;
  readonly code: string;
  readonly description: string | null;
  readonly type: PromoType;
  readonly discountBps: number | null;
  readonly discountCentavos: number | null;
  readonly maxDiscountCentavos: number | null;
  readonly minSubtotalCentavos: number;
  readonly perUserLimit: number;
  readonly firstOrders: number | null;
  readonly zoneId: string | null;
  readonly zoneName: string | null;
  readonly merchantId: string | null;
  readonly merchantName: string | null;
  readonly fundedBy: string;
  readonly status: PromoStatus;
  readonly createdAt: Date;
}

export interface ConsolePromoStats {
  readonly active: number;
  /** Active codes whose end falls in the next seven days. */
  readonly endingThisWeek: number;
  readonly redemptionsToday: number;
  /** Orders placed today (Manila), to show redemptions as a share. */
  readonly ordersToday: number;
  readonly discountTodayCentavos: number;
  /** Average order total over the last 30 days, with and without a campaign code. */
  readonly promoAvgOrderCentavos: number | null;
  readonly otherAvgOrderCentavos: number | null;
}

export interface ConsolePromoFilter {
  readonly tab: ConsolePromoTab;
  readonly q: string | undefined;
  readonly zoneId: string | undefined;
  readonly discount: PromoType | undefined;
  readonly now: Date;
}

export interface PromoPatch {
  readonly description?: string | null | undefined;
  readonly discountCentavos?: number | undefined;
  readonly discountBps?: number | undefined;
  readonly maxDiscountCentavos?: number | null | undefined;
  readonly minSubtotalCentavos?: number | undefined;
  readonly startsAt?: Date | undefined;
  readonly endsAt?: Date | undefined;
  readonly maxRedemptions?: number | null | undefined;
  readonly perUserLimit?: number | undefined;
  readonly budgetCentavos?: number | null | undefined;
  readonly zoneId?: string | null | undefined;
}

export interface IConsolePromosQuery {
  rows(filter: ConsolePromoFilter, window: PageWindow): Promise<ConsolePromoRow[]>;
  counts(filter: Omit<ConsolePromoFilter, "tab">): Promise<Record<ConsolePromoTab, number>>;
  stats(now: Date, todayStart: Date): Promise<ConsolePromoStats>;
  /** A campaign code (personal vouchers are not managed here). */
  promo(promoId: string): Promise<(PromoStatusFacts & { readonly type: PromoType }) | null>;
  zoneExists(zoneId: string): Promise<boolean>;
  update(promoId: string, patch: PromoPatch): Promise<boolean>;
  setActive(promoId: string, isActive: boolean): Promise<boolean>;
}

export type ConsolePromosPage = RecordPage<ConsolePromoRow, ConsolePromoTab, ConsolePromoStats>;

const invalid = (path: string, message: string): ValidationError =>
  new ValidationError(message, [{ path, message }]);

/**
 * The console's Promo codes screen (admins only): every campaign code with its use, cost and
 * status. New codes go through RetentionAdminService.createPromo; this service edits, pauses and
 * resumes them. A code is never deleted (customers may have saved it): pausing is the undoable
 * stop, and both directions need a reason for the activity log.
 */
export class ConsolePromosService {
  constructor(
    private readonly deps: {
      readonly access: ConsoleAccess;
      readonly query: IConsolePromosQuery;
      readonly activity: IEntityActivity;
      readonly clock: Clock;
    },
  ) {}

  async list(
    user: SessionUser | null,
    input: ConsolePromosQuery,
  ): Promise<Result<ConsolePromosPage, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const now = this.deps.clock.now();
    const window = pageWindow(input.page);
    const filter = this.filter(input, now);
    const [rows, counts, stats] = await Promise.all([
      this.deps.query.rows(filter, window),
      this.deps.query.counts(filter),
      this.deps.query.stats(now, manilaMidnight(now)),
    ]);
    return ok({
      rows,
      total: counts[input.tab],
      page: input.page,
      pageSize: window.limit,
      counts,
      stats,
    });
  }

  async activity(
    user: SessionUser | null,
    promoId: string,
  ): Promise<Result<ActivityEntry[], AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    if (!(await this.deps.query.promo(promoId))) return err(new NotFoundError("Promo", promoId));
    return ok(await this.deps.activity.recent("promos", promoId, ACTIVITY_LIMIT));
  }

  async update(
    user: SessionUser | null,
    promoId: string,
    input: PromoUpdateInput,
  ): Promise<Result<{ readonly promoId: string }, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const promo = await this.deps.query.promo(promoId);
    if (!promo) return err(new NotFoundError("Promo", promoId));
    if (input.discountBps !== undefined && promo.type !== "percent_off") {
      return err(invalid("discountBps", "Only percent-off codes take a percent."));
    }
    if (input.discountCentavos !== undefined && promo.type !== "fixed_off") {
      return err(invalid("discountCentavos", "Only fixed-amount codes take an amount."));
    }
    const startsAt = input.startsAt === undefined ? undefined : new Date(input.startsAt);
    const endsAt = input.endsAt === undefined ? undefined : new Date(input.endsAt);
    if ((endsAt ?? promo.endsAt) <= (startsAt ?? promo.startsAt)) {
      return err(invalid("endsAt", "End after the start."));
    }
    if (
      input.maxRedemptions !== undefined &&
      input.maxRedemptions !== null &&
      input.maxRedemptions < promo.redemptions
    ) {
      return err(
        invalid(
          "maxRedemptions",
          `This code has been used ${String(promo.redemptions)} times already.`,
        ),
      );
    }
    if (input.zoneId && !(await this.deps.query.zoneExists(input.zoneId))) {
      return err(new NotFoundError("Zone", input.zoneId));
    }
    const { reason, ...rest } = input;
    const patch: PromoPatch = { ...rest, startsAt, endsAt };
    if (!(await this.deps.query.update(promoId, patch))) {
      return err(new NotFoundError("Promo", promoId));
    }
    await this.deps.access.record(
      admin.value,
      "promo.update",
      { type: "promos", id: promoId },
      {
        reason,
        fields: Object.entries(rest)
          .filter(([, value]) => value !== undefined)
          .map(([key]) => key)
          .join(","),
      },
    );
    return ok({ promoId });
  }

  /** Stops new orders using the code; it keeps its history and can be resumed. */
  async pause(
    user: SessionUser | null,
    promoId: string,
    reason: string,
  ): Promise<Result<{ readonly promoId: string }, AppError>> {
    return this.switch(user, promoId, reason, false);
  }

  async resume(
    user: SessionUser | null,
    promoId: string,
    reason: string,
  ): Promise<Result<{ readonly promoId: string }, AppError>> {
    return this.switch(user, promoId, reason, true);
  }

  async exportCsv(
    user: SessionUser | null,
    input: Omit<ConsolePromosQuery, "page">,
  ): Promise<Result<CsvFile, AppError>> {
    const admin = this.deps.access.platform(user);
    const now = this.deps.clock.now();
    const rows: Result<ConsolePromoRow[], AppError> = admin.ok
      ? ok(await this.deps.query.rows(this.filter(input, now), { offset: 0, limit: EXPORT_LIMIT }))
      : admin;
    return auditedExport(this.deps.access, user, "promos", input.tab, rows, (all) =>
      promosCsv(all, now),
    );
  }

  private filter(input: Omit<ConsolePromosQuery, "page">, now: Date): ConsolePromoFilter {
    return {
      tab: input.tab,
      q: input.q,
      zoneId: input.zoneId,
      discount: input.discount,
      now,
    };
  }

  private async switch(
    user: SessionUser | null,
    promoId: string,
    reason: string,
    isActive: boolean,
  ): Promise<Result<{ readonly promoId: string }, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const promo = await this.deps.query.promo(promoId);
    if (!promo) return err(new NotFoundError("Promo", promoId));
    const status = promoStatus(promo, this.deps.clock.now());
    if (status === "expired") {
      return err(
        new ConflictError(
          "This code has ended. Extend its end date, uses or budget before resuming it.",
        ),
      );
    }
    if (promo.isActive === isActive) {
      return err(
        new ConflictError(isActive ? "This code is already on." : "This code is already paused."),
      );
    }
    await this.deps.query.setActive(promoId, isActive);
    await this.deps.access.record(
      admin.value,
      isActive ? "promo.activate" : "promo.deactivate",
      { type: "promos", id: promoId },
      { reason },
    );
    return ok({ promoId });
  }
}

/** The seven-day window "ending this week" reads (exported for the repository and tests). */
export const ENDING_SOON_MS = 7 * DAY_MS;
