import {
  CONSOLE_AREA_TABS,
  type AreaCreateInput,
  type AreaStatus,
  type AreaUpdateInput,
  type ConsoleAreasQuery,
  type ConsoleAreaTab,
  type ZoneType,
} from "@klikgo/types";
import type { SessionUser } from "../auth/session-user";
import type { CsvFile } from "../finance/payout-service";
import type { ConsoleAccess } from "../ops/console-access";
import { ZONE_RADIUS_KM, type ZoneScope } from "../ops/ports";
import { checkOutline, type LngLat } from "../ops/zone-outline";
import type { Clock } from "../ports/clock";
import { ConflictError, NotFoundError, ValidationError, type AppError } from "../shared/errors";
import { err, ok, type Result } from "../shared/result";
import { manilaDate } from "../shared/time";
import {
  ACTIVITY_LIMIT,
  areaStatus,
  slugFor,
  type ActivityEntry,
  type IEntityActivity,
} from "./catalog";
import { areasCsv } from "./exports";
import {
  auditedExport,
  EXPORT_LIMIT,
  pageWindow,
  zeroCounts,
  type PageWindow,
  type RecordPage,
} from "./records";

export interface ConsoleAreaRow {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly city: string | null;
  readonly region: string | null;
  readonly zoneType: ZoneType;
  readonly status: AreaStatus;
  /** Planned launch day (Manila, YYYY-MM-DD). */
  readonly launchesOn: string | null;
  readonly baseFeeCentavos: number;
  readonly perKmCentavos: number;
  readonly maxRadiusKm: number;
  readonly ridersOnline: number;
  /** Approved riders whose home zone this is. */
  readonly riders: number;
  /** Live stores in the area. */
  readonly merchants: number;
  readonly coordinatorName: string | null;
}

export interface ConsoleAreaStats {
  readonly live: number;
  /** Regions with at least one live area. */
  readonly regions: number;
  /** Every region with an area the person may see (any status), for the Region filter. */
  readonly regionNames: readonly string[];
  readonly paused: number;
  readonly firstPaused: string | null;
  readonly comingSoon: number;
  readonly nextLaunch: string | null;
  /** Average and lowest base fee over live areas. */
  readonly avgBaseFeeCentavos: number | null;
  readonly minBaseFeeCentavos: number | null;
}

/** An area's outline for the coverage map. */
export interface AreaOutline {
  readonly id: string;
  readonly name: string;
  readonly status: AreaStatus;
  readonly ring: readonly LngLat[];
}

export interface ConsoleAreaFilter {
  readonly scope: ZoneScope;
  readonly tab: ConsoleAreaTab;
  readonly q: string | undefined;
  readonly region: string | undefined;
  readonly zoneType: ZoneType | undefined;
  /** Manila calendar day, for "coming soon". */
  readonly today: string;
}

export interface AreaFields {
  readonly name: string;
  readonly slug: string;
  readonly city: string;
  readonly region: string;
  readonly zoneType: ZoneType;
  readonly baseFeeCentavos: number;
  readonly perKmCentavos: number;
  readonly maxRadiusKm: number;
  readonly isActive: boolean;
  readonly launchesOn: string | null;
  readonly ring: readonly LngLat[];
}

export interface AreaPatch {
  readonly name?: string | undefined;
  readonly city?: string | undefined;
  readonly region?: string | undefined;
  readonly zoneType?: ZoneType | undefined;
  readonly baseFeeCentavos?: number | undefined;
  readonly perKmCentavos?: number | undefined;
  readonly maxRadiusKm?: number | undefined;
  readonly launchesOn?: string | null | undefined;
}

export interface AreaState {
  readonly id: string;
  readonly zoneType: ZoneType;
  readonly maxRadiusKm: number;
  readonly isActive: boolean;
  readonly launchesOn: string | null;
}

export interface IConsoleAreasQuery {
  rows(filter: ConsoleAreaFilter, window: PageWindow): Promise<ConsoleAreaRow[]>;
  counts(filter: Omit<ConsoleAreaFilter, "tab">): Promise<Record<ConsoleAreaTab, number>>;
  stats(scope: ZoneScope, today: string): Promise<ConsoleAreaStats>;
  outlines(scope: ZoneScope, today: string): Promise<AreaOutline[]>;
  area(zoneId: string): Promise<AreaState | null>;
  /** "slug_taken" when another area has the name's slug; "invalid" when PostGIS rejects the outline. */
  create(fields: AreaFields): Promise<{ readonly id: string } | "slug_taken" | "invalid">;
  update(zoneId: string, patch: AreaPatch): Promise<boolean>;
  setStatus(zoneId: string, isActive: boolean, launchesOn: string | null): Promise<boolean>;
}

export type ConsoleAreasPage = RecordPage<ConsoleAreaRow, ConsoleAreaTab, ConsoleAreaStats>;

const invalid = (path: string, message: string): ValidationError =>
  new ValidationError(message, [{ path, message }]);

function radiusProblem(zoneType: ZoneType, radiusKm: number): ValidationError | null {
  const [min, max] = ZONE_RADIUS_KM[zoneType];
  if (radiusKm >= min && radiusKm <= max) return null;
  return invalid("maxRadiusKm", `A ${zoneType} zone serves ${String(min)}–${String(max)} km.`);
}

/**
 * The console's Allowed areas screen: where KlikGo delivers (docs/BUSINESS.md §5.5). Coordinators
 * see their own areas; only admins add, edit, pause or resume one. An area is never deleted
 * (orders, riders and stores point at it): pausing stops new orders and takes its stores offline,
 * and is undone by resuming. Outlines, fee rules and coordinators stay on the zone editor.
 */
export class ConsoleAreasService {
  constructor(
    private readonly deps: {
      readonly access: ConsoleAccess;
      readonly query: IConsoleAreasQuery;
      readonly activity: IEntityActivity;
      readonly clock: Clock;
    },
  ) {}

  async list(
    user: SessionUser | null,
    input: ConsoleAreasQuery,
  ): Promise<Result<ConsoleAreasPage, AppError>> {
    const allowed = this.deps.access.scope(user);
    if (!allowed.ok) return allowed;
    const window = pageWindow(input.page);
    const today = manilaDate(this.deps.clock.now());
    const scope = allowed.value.scope;
    if (scope !== "all" && scope.length === 0) {
      return ok({
        rows: [],
        total: 0,
        page: input.page,
        pageSize: window.limit,
        counts: zeroCounts(CONSOLE_AREA_TABS),
        stats: {
          live: 0,
          regions: 0,
          regionNames: [],
          paused: 0,
          firstPaused: null,
          comingSoon: 0,
          nextLaunch: null,
          avgBaseFeeCentavos: null,
          minBaseFeeCentavos: null,
        },
      });
    }
    const filter = {
      scope,
      tab: input.tab,
      q: input.q,
      region: input.region,
      zoneType: input.zoneType,
      today,
    };
    const [rows, counts, stats] = await Promise.all([
      this.deps.query.rows(filter, window),
      this.deps.query.counts(filter),
      this.deps.query.stats(scope, today),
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

  /** Every area the person may see, for the coverage map. */
  async outlines(user: SessionUser | null): Promise<Result<AreaOutline[], AppError>> {
    const allowed = this.deps.access.scope(user);
    if (!allowed.ok) return allowed;
    return ok(
      await this.deps.query.outlines(allowed.value.scope, manilaDate(this.deps.clock.now())),
    );
  }

  async activity(
    user: SessionUser | null,
    zoneId: string,
  ): Promise<Result<ActivityEntry[], AppError>> {
    const allowed = this.deps.access.scope(user);
    if (!allowed.ok) return allowed;
    const inZone = this.deps.access.inZone(allowed.value.user, zoneId, "Zone", zoneId);
    if (!inZone.ok) return inZone;
    if (!(await this.deps.query.area(zoneId))) return err(new NotFoundError("Zone", zoneId));
    return ok(await this.deps.activity.recent("zones", zoneId, ACTIVITY_LIMIT));
  }

  async create(
    user: SessionUser | null,
    input: AreaCreateInput,
  ): Promise<Result<{ readonly zoneId: string }, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const radius = radiusProblem(input.zoneType, input.maxRadiusKm);
    if (radius) return err(radius);
    const today = manilaDate(this.deps.clock.now());
    if (input.status === "coming_soon" && (!input.launchesOn || input.launchesOn <= today)) {
      return err(invalid("launchesOn", "Pick a launch day after today."));
    }
    const outline = checkOutline(input.ring);
    if (!outline.ok) return err(invalid("ring", outline.reason));
    const slug = slugFor(input.name, 60);
    if (!slug) return err(invalid("name", "Name the area with letters or numbers."));
    const created = await this.deps.query.create({
      name: input.name,
      slug,
      city: input.city,
      region: input.region,
      zoneType: input.zoneType,
      baseFeeCentavos: input.baseFeeCentavos,
      perKmCentavos: input.perKmCentavos,
      maxRadiusKm: input.maxRadiusKm,
      isActive: input.status === "live",
      launchesOn: input.status === "coming_soon" ? (input.launchesOn ?? null) : null,
      ring: outline.ring,
    });
    if (created === "slug_taken") {
      return err(new ConflictError("An area with this name already exists."));
    }
    if (created === "invalid") {
      return err(invalid("ring", "That outline is not a valid area. Redraw it."));
    }
    await this.deps.access.record(
      admin.value,
      "zone.create",
      { type: "zones", id: created.id },
      {
        status: input.status,
        zoneType: input.zoneType,
        baseFeeCentavos: input.baseFeeCentavos,
        corners: outline.ring.length,
      },
    );
    return ok({ zoneId: created.id });
  }

  async update(
    user: SessionUser | null,
    zoneId: string,
    input: AreaUpdateInput,
  ): Promise<Result<{ readonly zoneId: string }, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const area = await this.deps.query.area(zoneId);
    if (!area) return err(new NotFoundError("Zone", zoneId));
    if (input.zoneType !== undefined || input.maxRadiusKm !== undefined) {
      const radius = radiusProblem(
        input.zoneType ?? area.zoneType,
        input.maxRadiusKm ?? area.maxRadiusKm,
      );
      if (radius) return err(radius);
    }
    if (input.launchesOn && input.launchesOn <= manilaDate(this.deps.clock.now())) {
      return err(invalid("launchesOn", "Pick a launch day after today."));
    }
    const { reason, ...patch } = input;
    await this.deps.query.update(zoneId, patch);
    await this.deps.access.record(
      admin.value,
      "zone.update",
      { type: "zones", id: zoneId },
      {
        reason,
        fields: Object.entries(patch)
          .filter(([, value]) => value !== undefined)
          .map(([key]) => key)
          .join(","),
        ...(patch.baseFeeCentavos === undefined ? {} : { baseFeeCentavos: patch.baseFeeCentavos }),
        ...(patch.perKmCentavos === undefined ? {} : { perKmCentavos: patch.perKmCentavos }),
      },
    );
    return ok({ zoneId });
  }

  /** Stops new orders in the area and takes its stores offline; undone by resuming. */
  async pause(
    user: SessionUser | null,
    zoneId: string,
    reason: string,
  ): Promise<Result<{ readonly zoneId: string }, AppError>> {
    return this.switch(user, zoneId, reason, false);
  }

  /** Opens a paused or coming-soon area for orders now. */
  async resume(
    user: SessionUser | null,
    zoneId: string,
    reason: string,
  ): Promise<Result<{ readonly zoneId: string }, AppError>> {
    return this.switch(user, zoneId, reason, true);
  }

  async exportCsv(
    user: SessionUser | null,
    input: Omit<ConsoleAreasQuery, "page">,
  ): Promise<Result<CsvFile, AppError>> {
    const allowed = this.deps.access.scope(user);
    const now = this.deps.clock.now();
    const rows: Result<ConsoleAreaRow[], AppError> = allowed.ok
      ? ok(
          await this.deps.query.rows(
            {
              scope: allowed.value.scope,
              tab: input.tab,
              q: input.q,
              region: input.region,
              zoneType: input.zoneType,
              today: manilaDate(now),
            },
            { offset: 0, limit: EXPORT_LIMIT },
          ),
        )
      : allowed;
    return auditedExport(this.deps.access, user, "zones", input.tab, rows, (all) =>
      areasCsv(all, now),
    );
  }

  private async switch(
    user: SessionUser | null,
    zoneId: string,
    reason: string,
    isActive: boolean,
  ): Promise<Result<{ readonly zoneId: string }, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const area = await this.deps.query.area(zoneId);
    if (!area) return err(new NotFoundError("Zone", zoneId));
    const before = areaStatus(area, manilaDate(this.deps.clock.now()));
    if (isActive && before === "live") return err(new ConflictError("This area is already live."));
    if (!isActive && before === "paused") {
      return err(new ConflictError("This area is already paused."));
    }
    // Pausing clears a launch day, so the area reads "paused" rather than "coming soon".
    await this.deps.query.setStatus(zoneId, isActive, isActive ? area.launchesOn : null);
    await this.deps.access.record(
      admin.value,
      isActive ? "zone.resume" : "zone.pause",
      { type: "zones", id: zoneId },
      { reason, from: before },
    );
    return ok({ zoneId });
  }
}
