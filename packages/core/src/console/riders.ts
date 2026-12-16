import type { CsvFile } from "../finance/payout-service";
import { ridersCsv } from "./exports";
import {
  CONSOLE_RIDER_TABS,
  type ConsoleRiderCreateInput,
  type ConsoleRiderTab,
  type ConsoleRidersQuery,
  type RiderProfileUpdateInput,
  type VehicleType,
} from "@klikgo/types";
import { normalizePhilippineMobile } from "../auth/phone";
import type { SessionUser } from "../auth/session-user";
import type { ConsoleAccess } from "../ops/console-access";
import type { IRiderOnboardingRepository, ZoneScope } from "../ops/ports";
import { manilaMidnight } from "../pilot/kpi-service";
import type { Clock } from "../ports/clock";
import { ConflictError, NotFoundError, ValidationError, type AppError } from "../shared/errors";
import { err, ok, type Result } from "../shared/result";
import {
  auditedExport,
  EXPORT_LIMIT,
  narrowScope,
  pageWindow,
  zeroCounts,
  type PageWindow,
  type RecordPage,
} from "./records";

/** Where a rider's five KYC documents stand, worst first. */
export type RiderDocumentsState = "rejected" | "missing" | "pending" | "verified";

export interface ConsoleRiderRow {
  readonly id: string;
  readonly name: string | null;
  readonly phone: string | null;
  readonly zoneId: string;
  readonly zoneName: string;
  readonly vehicleType: VehicleType;
  readonly plateNo: string | null;
  readonly status: "pending_kyc" | "active" | "suspended";
  readonly isOnline: boolean;
  /** Carrying an order right now. */
  readonly onDelivery: boolean;
  readonly ratingAvg: number;
  readonly ratingCount: number;
  readonly deliveriesToday: number;
  readonly documents: RiderDocumentsState;
  readonly appliedAt: Date;
}

export interface ConsoleRiderStats {
  readonly online: number;
  readonly active: number;
  readonly pending: number;
  /** Applicants waiting more than two days. */
  readonly pendingOverTwoDays: number;
  /** Uploaded documents nobody has reviewed yet. */
  readonly documentsToReview: number;
  /** Weighted by number of ratings; null before the first rating. */
  readonly avgRating: number | null;
  readonly ratings: number;
}

export interface ConsoleRiderFilter {
  readonly scope: ZoneScope;
  readonly tab: ConsoleRiderTab;
  readonly q: string | undefined;
  readonly vehicle: VehicleType | undefined;
  readonly todayStart: Date;
}

export interface RiderProfilePatch {
  readonly vehicleType?: VehicleType | undefined;
  readonly plateNo?: string | null | undefined;
  readonly zoneId?: string | undefined;
}

export interface IConsoleRidersQuery {
  rows(filter: ConsoleRiderFilter, window: PageWindow): Promise<ConsoleRiderRow[]>;
  counts(filter: Omit<ConsoleRiderFilter, "tab">): Promise<Record<ConsoleRiderTab, number>>;
  stats(scope: ZoneScope, now: Date): Promise<ConsoleRiderStats>;
  /** The rider's zone and whether they carry an order right now. */
  rider(
    riderId: string,
  ): Promise<{ readonly zoneId: string; readonly activeOrderId: string | null } | null>;
  updateProfile(riderId: string, patch: RiderProfilePatch): Promise<boolean>;
  /** The active account with this E.164 number. */
  userIdByPhone(phone: string): Promise<string | null>;
}

export type ConsoleRidersPage = RecordPage<ConsoleRiderRow, ConsoleRiderTab, ConsoleRiderStats>;

/**
 * The console's Riders screen: the whole fleet with KYC and status at a glance, edits to vehicle
 * and home zone, and signing up an existing account as an applicant. Approval, document review
 * and suspension stay with RiderAdminService (Appendix B checklist, reasons, audit).
 */
export class ConsoleRidersService {
  constructor(
    private readonly deps: {
      readonly access: ConsoleAccess;
      readonly query: IConsoleRidersQuery;
      readonly onboarding: Pick<IRiderOnboardingRepository, "apply" | "zoneExists">;
      readonly clock: Clock;
    },
  ) {}

  async list(
    user: SessionUser | null,
    input: ConsoleRidersQuery,
  ): Promise<Result<ConsoleRidersPage, AppError>> {
    const allowed = this.deps.access.scope(user);
    if (!allowed.ok) return allowed;
    const window = pageWindow(input.page);
    const scope = narrowScope(allowed.value.scope, input.zoneId);
    const now = this.deps.clock.now();
    if (!scope) {
      return ok({
        rows: [],
        total: 0,
        page: input.page,
        pageSize: window.limit,
        counts: zeroCounts(CONSOLE_RIDER_TABS),
        stats: {
          online: 0,
          active: 0,
          pending: 0,
          pendingOverTwoDays: 0,
          documentsToReview: 0,
          avgRating: null,
          ratings: 0,
        },
      });
    }
    const filter = {
      scope,
      tab: input.tab,
      q: input.q,
      vehicle: input.vehicle,
      todayStart: manilaMidnight(now),
    };
    const [rows, counts, stats] = await Promise.all([
      this.deps.query.rows(filter, window),
      this.deps.query.counts(filter),
      this.deps.query.stats(scope, now),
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

  async exportRows(
    user: SessionUser | null,
    input: Omit<ConsoleRidersQuery, "page">,
  ): Promise<Result<ConsoleRiderRow[], AppError>> {
    const allowed = this.deps.access.scope(user);
    if (!allowed.ok) return allowed;
    const scope = narrowScope(allowed.value.scope, input.zoneId);
    if (!scope) return ok([]);
    return ok(
      await this.deps.query.rows(
        {
          scope,
          tab: input.tab,
          q: input.q,
          vehicle: input.vehicle,
          todayStart: manilaMidnight(this.deps.clock.now()),
        },
        { offset: 0, limit: EXPORT_LIMIT },
      ),
    );
  }

  async update(
    user: SessionUser | null,
    riderId: string,
    input: RiderProfileUpdateInput,
  ): Promise<Result<{ readonly riderId: string }, AppError>> {
    const allowed = this.deps.access.scope(user);
    if (!allowed.ok) return allowed;
    const rider = await this.deps.query.rider(riderId);
    if (!rider) return err(new NotFoundError("Rider", riderId));
    const inZone = this.deps.access.inZone(allowed.value.user, rider.zoneId, "Rider", riderId);
    if (!inZone.ok) return inZone;
    const movesZone = input.zoneId !== undefined && input.zoneId !== rider.zoneId;
    if (movesZone && input.zoneId) {
      const target = this.deps.access.inZone(inZone.value, input.zoneId, "Zone", input.zoneId);
      if (!target.ok) return target;
      if (!(await this.deps.onboarding.zoneExists(input.zoneId))) {
        return err(new NotFoundError("Zone", input.zoneId));
      }
      if (rider.activeOrderId) {
        return err(new ConflictError("Move the rider after they finish their current delivery."));
      }
    }
    const patch: RiderProfilePatch = {
      vehicleType: input.vehicleType,
      plateNo: input.plateNo,
      zoneId: input.zoneId,
    };
    await this.deps.query.updateProfile(riderId, patch);
    await this.deps.access.record(
      inZone.value,
      "rider.update",
      { type: "riders", id: riderId },
      {
        reason: input.reason,
        vehicleType: input.vehicleType ?? null,
        plateNo: input.plateNo ?? null,
        zoneId: input.zoneId ?? null,
        previousZoneId: movesZone ? rider.zoneId : null,
      },
    );
    return ok({ riderId });
  }

  async create(
    user: SessionUser | null,
    input: ConsoleRiderCreateInput,
  ): Promise<Result<{ readonly riderId: string }, AppError>> {
    const allowed = this.deps.access.scope(user);
    if (!allowed.ok) return allowed;
    const inZone = this.deps.access.inZone(allowed.value.user, input.zoneId, "Zone", input.zoneId);
    if (!inZone.ok) return inZone;
    if (!(await this.deps.onboarding.zoneExists(input.zoneId))) {
      return err(new NotFoundError("Zone", input.zoneId));
    }
    const phone = normalizePhilippineMobile(input.phone);
    if (!phone.ok) return phone;
    const userId = await this.deps.query.userIdByPhone(phone.value);
    if (!userId) {
      const message =
        "No KlikGo account has this number. Ask them to sign in to the rider app once first.";
      return err(new ValidationError(message, [{ path: "phone", message }]));
    }
    const riderId = await this.deps.onboarding.apply({
      userId,
      zoneId: input.zoneId,
      vehicleType: input.vehicleType,
      plateNo: input.plateNo ?? null,
      fullName: input.fullName,
      payoutAccountName: input.payoutAccountName,
    });
    if (!riderId) return err(new ConflictError("This person already rides with KlikGo."));
    await this.deps.access.record(
      inZone.value,
      "rider.create",
      { type: "riders", id: riderId },
      { zoneId: input.zoneId },
    );
    return ok({ riderId });
  }

  /** The current tab and filters as a CSV download (audited). */
  async exportCsv(
    user: SessionUser | null,
    input: Omit<ConsoleRidersQuery, "page">,
  ): Promise<Result<CsvFile, AppError>> {
    return auditedExport(
      this.deps.access,
      user,
      "riders",
      input.tab,
      await this.exportRows(user, input),
      (rows) => ridersCsv(rows, this.deps.clock.now()),
    );
  }
}
