import {
  CONSOLE_AREA_TABS,
  CONSOLE_PROMO_TABS,
  CONSOLE_TAG_TABS,
  type ConsoleAreaTab,
  type ConsolePromoTab,
  type ConsoleTagTab,
} from "@klikgo/types";
import type {
  AreaFields,
  AreaOutline,
  AreaPatch,
  AreaState,
  ConsoleAreaFilter,
  ConsoleAreaRow,
  ConsoleAreaStats,
  IConsoleAreasQuery,
} from "../console/areas";
import {
  areaStatus,
  promoStatus,
  type ActivityEntry,
  type IEntityActivity,
  type PromoStatusFacts,
} from "../console/catalog";
import type {
  ConsolePromoFilter,
  ConsolePromoRow,
  ConsolePromoStats,
  IConsolePromosQuery,
  PromoPatch,
} from "../console/promos";
import type { PageWindow } from "../console/records";
import type {
  ConsoleTagFilter,
  ConsoleTagRow,
  ConsoleTagStats,
  IConsoleTagsQuery,
  TagFields,
  TagPatch,
} from "../console/tags";
import type { ZoneScope } from "../ops/ports";
import type { OpsState } from "./ops-fakes";

const page = <T>(rows: readonly T[], window: PageWindow): T[] =>
  rows.slice(window.offset, window.offset + window.limit);
const inScope = (scope: ZoneScope, zoneId: string): boolean =>
  scope === "all" || scope.includes(zoneId);
const matches = (q: string | undefined, ...fields: (string | null)[]): boolean =>
  !q || fields.some((field) => field?.toLowerCase().includes(q.toLowerCase()));
/** The activity log as the drawers read it, straight from the in-memory audit entries. */
export class MemoryEntityActivity implements IEntityActivity {
  constructor(private readonly s: OpsState) {}

  recent(entityType: string, entityId: string, limit: number): Promise<ActivityEntry[]> {
    const entries = this.s.audit
      .filter((entry) => entry.entityType === entityType && entry.entityId === entityId)
      .reverse()
      .slice(0, limit)
      .map((entry) => ({
        action: entry.action,
        at: this.s.now(),
        actorName: entry.actorId,
        reason: typeof entry.meta.reason === "string" ? entry.meta.reason : null,
      }));
    return Promise.resolve(entries);
  }
}

// ---------------------------------------------------------------------------
// Product tags
// ---------------------------------------------------------------------------

export function tagInTab(row: ConsoleTagRow, tab: ConsoleTagTab): boolean {
  if (tab === "archived") return row.archivedAt !== null;
  if (row.archivedAt !== null) return false;
  return tab === "all" || row.type === tab;
}

export class FakeConsoleTags implements IConsoleTagsQuery {
  readonly tags: ConsoleTagRow[] = [];
  statsValue: ConsoleTagStats = {
    total: 0,
    addedThisMonth: 0,
    taggedProducts: 0,
    allProducts: 0,
    hidden: 0,
    mostUsed: null,
  };

  constructor(private readonly now: () => Date = () => new Date()) {}

  private filtered(filter: Omit<ConsoleTagFilter, "tab">): ConsoleTagRow[] {
    return this.tags.filter(
      (row) =>
        matches(filter.q, row.name, row.slug) &&
        (!filter.visibility || row.isVisible === (filter.visibility === "visible")),
    );
  }

  rows(filter: ConsoleTagFilter, window: PageWindow): Promise<ConsoleTagRow[]> {
    const rows = this.filtered(filter).filter((row) => tagInTab(row, filter.tab));
    return Promise.resolve(page(rows, window));
  }

  counts(filter: Omit<ConsoleTagFilter, "tab">): Promise<Record<ConsoleTagTab, number>> {
    const rows = this.filtered(filter);
    return Promise.resolve(
      Object.fromEntries(
        CONSOLE_TAG_TABS.map((tab) => [tab, rows.filter((row) => tagInTab(row, tab)).length]),
      ) as Record<ConsoleTagTab, number>,
    );
  }

  stats(): Promise<ConsoleTagStats> {
    return Promise.resolve(this.statsValue);
  }

  tag(tagId: string): Promise<{ id: string; name: string; archived: boolean } | null> {
    const row = this.tags.find((t) => t.id === tagId);
    return Promise.resolve(
      row ? { id: row.id, name: row.name, archived: row.archivedAt !== null } : null,
    );
  }

  create(fields: TagFields): Promise<string | null> {
    if (this.tags.some((t) => t.slug === fields.slug)) return Promise.resolve(null);
    const id = `tag-${String(this.tags.length + 1)}`;
    this.tags.push({
      id,
      ...fields,
      archivedAt: null,
      products: 0,
      merchants: 0,
      updatedAt: this.now(),
    });
    return Promise.resolve(id);
  }

  update(tagId: string, patch: TagPatch): Promise<"ok" | "missing" | "slug_taken"> {
    const index = this.tags.findIndex((t) => t.id === tagId);
    const row = this.tags[index];
    if (!row) return Promise.resolve("missing");
    if (patch.slug && this.tags.some((t) => t.slug === patch.slug && t.id !== tagId)) {
      return Promise.resolve("slug_taken");
    }
    this.tags[index] = {
      ...row,
      name: patch.name ?? row.name,
      slug: patch.slug ?? row.slug,
      type: patch.type ?? row.type,
      color: patch.color ?? row.color,
      isVisible: patch.isVisible ?? row.isVisible,
      description: patch.description === undefined ? row.description : patch.description,
      updatedAt: this.now(),
    };
    return Promise.resolve("ok");
  }

  setArchived(tagId: string, archived: boolean): Promise<boolean> {
    const index = this.tags.findIndex((t) => t.id === tagId);
    const row = this.tags[index];
    if (!row) return Promise.resolve(false);
    this.tags[index] = { ...row, archivedAt: archived ? this.now() : null };
    return Promise.resolve(true);
  }
}

// ---------------------------------------------------------------------------
// Promo codes
// ---------------------------------------------------------------------------

export class FakeConsolePromos implements IConsolePromosQuery {
  readonly promos: ConsolePromoRow[] = [];
  readonly zones = new Set<string>();
  statsValue: ConsolePromoStats = {
    active: 0,
    endingThisWeek: 0,
    redemptionsToday: 0,
    ordersToday: 0,
    discountTodayCentavos: 0,
    promoAvgOrderCentavos: null,
    otherAvgOrderCentavos: null,
  };

  private filtered(filter: Omit<ConsolePromoFilter, "tab">): ConsolePromoRow[] {
    return this.promos
      .filter(
        (row) =>
          matches(filter.q, row.code, row.description) &&
          (!filter.zoneId || row.zoneId === filter.zoneId) &&
          (!filter.discount || row.type === filter.discount),
      )
      .map((row) => ({ ...row, status: promoStatus(row, filter.now) }));
  }

  rows(filter: ConsolePromoFilter, window: PageWindow): Promise<ConsolePromoRow[]> {
    const rows = this.filtered(filter).filter(
      (row) => filter.tab === "all" || row.status === filter.tab,
    );
    return Promise.resolve(page(rows, window));
  }

  counts(filter: Omit<ConsolePromoFilter, "tab">): Promise<Record<ConsolePromoTab, number>> {
    const rows = this.filtered(filter);
    return Promise.resolve(
      Object.fromEntries(
        CONSOLE_PROMO_TABS.map((tab) => [
          tab,
          rows.filter((row) => tab === "all" || row.status === tab).length,
        ]),
      ) as Record<ConsolePromoTab, number>,
    );
  }

  stats(): Promise<ConsolePromoStats> {
    return Promise.resolve(this.statsValue);
  }

  promo(promoId: string): Promise<(PromoStatusFacts & { type: ConsolePromoRow["type"] }) | null> {
    return Promise.resolve(this.promos.find((p) => p.id === promoId) ?? null);
  }

  zoneExists(zoneId: string): Promise<boolean> {
    return Promise.resolve(this.zones.has(zoneId));
  }

  update(promoId: string, patch: PromoPatch): Promise<boolean> {
    const index = this.promos.findIndex((p) => p.id === promoId);
    const row = this.promos[index];
    if (!row) return Promise.resolve(false);
    const defined = Object.fromEntries(
      Object.entries(patch).filter(([, value]) => value !== undefined),
    ) as Partial<ConsolePromoRow>;
    this.promos[index] = { ...row, ...defined };
    return Promise.resolve(true);
  }

  setActive(promoId: string, isActive: boolean): Promise<boolean> {
    const index = this.promos.findIndex((p) => p.id === promoId);
    const row = this.promos[index];
    if (!row) return Promise.resolve(false);
    this.promos[index] = { ...row, isActive };
    return Promise.resolve(true);
  }
}

// ---------------------------------------------------------------------------
// Allowed areas
// ---------------------------------------------------------------------------

/** An area as the fake stores it: the row plus its switch and outline. */
export type FakeArea = Omit<ConsoleAreaRow, "status"> & {
  readonly isActive: boolean;
  readonly ring: readonly (readonly [number, number])[];
};

export class FakeConsoleAreas implements IConsoleAreasQuery {
  readonly areas: FakeArea[] = [];
  statsValue: ConsoleAreaStats = {
    live: 0,
    regions: 0,
    regionNames: [],
    paused: 0,
    firstPaused: null,
    comingSoon: 0,
    nextLaunch: null,
    avgBaseFeeCentavos: null,
    minBaseFeeCentavos: null,
  };
  /** Makes the next create fail the PostGIS outline check. */
  rejectNextOutline = false;

  private filtered(filter: Omit<ConsoleAreaFilter, "tab">): ConsoleAreaRow[] {
    return this.areas
      .filter(
        (area) =>
          inScope(filter.scope, area.id) &&
          matches(filter.q, area.name, area.city) &&
          (!filter.region || area.region === filter.region) &&
          (!filter.zoneType || area.zoneType === filter.zoneType),
      )
      .map(({ isActive, ring: _ring, ...rest }) => ({
        ...rest,
        status: areaStatus({ isActive, launchesOn: rest.launchesOn }, filter.today),
      }));
  }

  rows(filter: ConsoleAreaFilter, window: PageWindow): Promise<ConsoleAreaRow[]> {
    const rows = this.filtered(filter).filter(
      (row) => filter.tab === "all" || row.status === filter.tab,
    );
    return Promise.resolve(page(rows, window));
  }

  counts(filter: Omit<ConsoleAreaFilter, "tab">): Promise<Record<ConsoleAreaTab, number>> {
    const rows = this.filtered(filter);
    return Promise.resolve(
      Object.fromEntries(
        CONSOLE_AREA_TABS.map((tab) => [
          tab,
          rows.filter((row) => tab === "all" || row.status === tab).length,
        ]),
      ) as Record<ConsoleAreaTab, number>,
    );
  }

  stats(): Promise<ConsoleAreaStats> {
    return Promise.resolve(this.statsValue);
  }

  outlines(scope: ZoneScope, today: string): Promise<AreaOutline[]> {
    return Promise.resolve(
      this.areas
        .filter((area) => inScope(scope, area.id))
        .map((area) => ({
          id: area.id,
          name: area.name,
          status: areaStatus(area, today),
          ring: area.ring,
        })),
    );
  }

  area(zoneId: string): Promise<AreaState | null> {
    const area = this.areas.find((a) => a.id === zoneId);
    return Promise.resolve(
      area
        ? {
            id: area.id,
            zoneType: area.zoneType,
            maxRadiusKm: area.maxRadiusKm,
            isActive: area.isActive,
            launchesOn: area.launchesOn,
          }
        : null,
    );
  }

  create(fields: AreaFields): Promise<{ id: string } | "slug_taken" | "invalid"> {
    if (this.rejectNextOutline) {
      this.rejectNextOutline = false;
      return Promise.resolve("invalid");
    }
    if (this.areas.some((a) => a.slug === fields.slug)) return Promise.resolve("slug_taken");
    const id = `zone-${String(this.areas.length + 1)}`;
    this.areas.push({
      id,
      name: fields.name,
      slug: fields.slug,
      city: fields.city,
      region: fields.region,
      zoneType: fields.zoneType,
      launchesOn: fields.launchesOn,
      baseFeeCentavos: fields.baseFeeCentavos,
      perKmCentavos: fields.perKmCentavos,
      maxRadiusKm: fields.maxRadiusKm,
      ridersOnline: 0,
      riders: 0,
      merchants: 0,
      coordinatorName: null,
      isActive: fields.isActive,
      ring: fields.ring,
    });
    return Promise.resolve({ id });
  }

  update(zoneId: string, patch: AreaPatch): Promise<boolean> {
    const index = this.areas.findIndex((a) => a.id === zoneId);
    const area = this.areas[index];
    if (!area) return Promise.resolve(false);
    const defined = Object.fromEntries(
      Object.entries(patch).filter(([, value]) => value !== undefined),
    ) as Partial<FakeArea>;
    this.areas[index] = { ...area, ...defined };
    return Promise.resolve(true);
  }

  setStatus(zoneId: string, isActive: boolean, launchesOn: string | null): Promise<boolean> {
    const index = this.areas.findIndex((a) => a.id === zoneId);
    const area = this.areas[index];
    if (!area) return Promise.resolve(false);
    this.areas[index] = { ...area, isActive, launchesOn };
    return Promise.resolve(true);
  }
}
