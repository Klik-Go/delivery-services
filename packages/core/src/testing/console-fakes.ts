import type { ZoneScope } from "../ops/ports";
import type {
  DayFigures,
  IConsoleOverviewQuery,
  OverviewSnapshot,
} from "../console/overview-ports";
import type { IConsoleSearchQuery, SearchMatch } from "../console/search";

/** A day with no orders. */
export function emptyDay(): DayFigures {
  return {
    grossCentavos: 0,
    orders: 0,
    cancelled: 0,
    avgDeliveryMinutes: null,
    ordersByHour: Array.from({ length: 24 }, () => 0),
    grossByHour: Array.from({ length: 24 }, () => 0),
  };
}

/** An overview of a platform with nothing happening yet. */
export function emptySnapshot(): OverviewSnapshot {
  return {
    liveOrders: 0,
    ridersActive: 0,
    ridersOnline: 0,
    ridersOnDelivery: 0,
    merchantsOpen: 0,
    today: emptyDay(),
    sameDayLastWeek: emptyDay(),
    zones: [],
    recentOrders: [],
    pendingApplications: 0,
    oldestApplicationAt: null,
    pendingKycDocuments: 0,
    failedPayouts: 0,
    promosNearLimit: [],
    inactiveZones: [],
  };
}

const visible = (scope: ZoneScope, zoneId: string): boolean =>
  scope === "all" || scope.includes(zoneId);

/**
 * In-memory overview read model: holds the platform-wide snapshot and narrows the per-zone parts
 * (zones, orders, paused zones) to the caller's scope, as the real query does.
 */
export class FakeOverviewQuery implements IConsoleOverviewQuery {
  snapshotValue: OverviewSnapshot = emptySnapshot();
  readonly names = new Map<string, string>();
  readonly calls: Parameters<IConsoleOverviewQuery["snapshot"]>[0][] = [];

  snapshot(input: Parameters<IConsoleOverviewQuery["snapshot"]>[0]): Promise<OverviewSnapshot> {
    this.calls.push(input);
    const s = this.snapshotValue;
    return Promise.resolve({
      ...s,
      zones: s.zones.filter((zone) => visible(input.scope, zone.zoneId)),
      recentOrders: s.recentOrders.filter((order) => visible(input.scope, order.zoneId)),
      inactiveZones: s.inactiveZones.filter((zone) => visible(input.scope, zone.zoneId)),
    });
  }

  viewerName(userId: string): Promise<string | null> {
    return Promise.resolve(this.names.get(userId) ?? null);
  }
}

/** A searchable record for {@link FakeConsoleSearch}: a match plus the zone it belongs to. */
export interface FakeSearchRecord extends SearchMatch {
  /** Null for platform-wide records (staff, promos). */
  readonly zoneId: string | null;
}

/** In-memory search: case-insensitive "contains", per-kind limit, scope and admin-only kinds. */
export class FakeConsoleSearch implements IConsoleSearchQuery {
  readonly records: FakeSearchRecord[] = [];

  search(input: Parameters<IConsoleSearchQuery["search"]>[0]): Promise<SearchMatch[]> {
    const term = input.term.toLowerCase();
    const counts = new Map<string, number>();
    const out: SearchMatch[] = [];
    for (const record of this.records) {
      if (!record.title.toLowerCase().includes(term)) continue;
      if (record.kind === "promo" && !input.promos) continue;
      if (record.kind === "person" && record.detail !== "rider" && !input.staff) continue;
      if (record.zoneId !== null && !visible(input.scope, record.zoneId)) continue;
      if (record.zoneId === null && input.scope !== "all") continue;
      const used = counts.get(record.kind) ?? 0;
      if (used >= input.limit) continue;
      counts.set(record.kind, used + 1);
      const { zoneId: _zone, ...match } = record;
      out.push(match);
    }
    return Promise.resolve(out);
  }
}
