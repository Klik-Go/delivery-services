import { describe, expect, it } from "vitest";
import { AuthorizationService } from "../auth/authorization-service";
import { ConsoleAccess } from "../ops/console-access";
import {
  FakeClock,
  FakeOverviewQuery,
  InMemoryBusinessSettings,
  MemoryAuditLog,
  OpsState,
  emptyDay,
  emptySnapshot,
  sessionUser,
} from "../testing";
import type { DayFigures } from "./overview-ports";
import { ConsoleOverviewService, attentionItems, changeBps, peak } from "./overview-service";

// 13:30 in Manila on 2026-11-14 (UTC+8).
const NOW = new Date("2026-11-14T05:30:00Z");
const admin = sessionUser("admin-1", [{ role: "admin" }]);
const coordinator = sessionUser("coord-1", [{ role: "coordinator", zoneId: "makati" }]);

function hours(entries: Record<number, number>): number[] {
  return Array.from({ length: 24 }, (_, hour) => entries[hour] ?? 0);
}

function day(over: Partial<DayFigures>): DayFigures {
  return { ...emptyDay(), ...over };
}

function world() {
  const clock = new FakeClock(NOW);
  const state = new OpsState(() => clock.now());
  const access = new ConsoleAccess(new AuthorizationService(), new MemoryAuditLog(state));
  const query = new FakeOverviewQuery();
  const settings = new InMemoryBusinessSettings();
  return {
    query,
    settings,
    service: new ConsoleOverviewService({ access, query, settings, clock }),
  };
}

describe("ConsoleOverviewService", () => {
  it("refuses people who may not open the console", async () => {
    const { service } = world();
    const anon = await service.overview(null);
    const customer = await service.overview(sessionUser("c", [{ role: "customer" }]));
    const noTotp = await service.overview(sessionUser("a", [{ role: "admin" }], "aal1"));

    expect(anon.ok ? null : anon.error.code).toBe("UNAUTHORIZED");
    expect(customer.ok ? null : customer.error.code).toBe("FORBIDDEN");
    expect(noTotp.ok ? null : noTotp.error.message).toMatch(/authenticator/);
  });

  it("compares today with the same hours of the same weekday last week, from Manila midnight", async () => {
    const { query, service } = world();

    await service.overview(admin);

    expect(query.calls[0]).toMatchObject({
      scope: "all",
      todayStart: new Date("2026-11-13T16:00:00Z"),
      weekAgoStart: new Date("2026-11-06T16:00:00Z"),
      now: NOW,
    });
  });

  it("compares delivery time with the target from the admin's settings", async () => {
    const { query, settings, service } = world();
    settings.value = {
      ...settings.value,
      orderTimes: { ...settings.value.orderTimes, targetMinutes: 25 },
    };
    query.snapshotValue = { ...emptySnapshot(), today: day({ avgDeliveryMinutes: 31 }) };
    const result = await service.overview(admin);
    expect(result.ok && result.value.deliveryMinutes).toEqual({
      value: 31,
      vsTarget: 6,
      target: 25,
    });
  });

  it("greets the viewer and reports today's figures against last week", async () => {
    const { query, service } = world();
    query.names.set("admin-1", "Jha Reyes");
    query.snapshotValue = {
      ...emptySnapshot(),
      liveOrders: 18,
      ridersActive: 30,
      ridersOnline: 12,
      ridersOnDelivery: 8,
      merchantsOpen: 41,
      today: day({
        grossCentavos: 1_120_000,
        orders: 100,
        cancelled: 3,
        avgDeliveryMinutes: 27.6,
        ordersByHour: hours({ 8: 4, 11: 20, 12: 31, 13: 9 }),
        grossByHour: hours({ 8: 40_000, 11: 200_000 }),
      }),
      sameDayLastWeek: day({ grossCentavos: 1_000_000, orders: 80, cancelled: 4 }),
    };

    const result = await service.overview(admin);
    if (!result.ok) throw result.error;
    const o = result.value;

    expect(o).toMatchObject({
      role: "admin",
      name: "Jha Reyes",
      liveOrders: 18,
      merchantsOpen: 41,
    });
    expect(o.gross).toMatchObject({ value: 1_120_000, changeBps: 1_200 });
    expect(o.orders.changeBps).toBe(2_500);
    // One point per hour so far (00:00–13:00), climbing.
    expect(o.orders.trend).toHaveLength(14);
    expect(o.orders.trend.at(-1)).toBe(64);
    expect(o.gross.trend[11]).toBe(240_000);
    // The whole-order target is 35 minutes by default (OPEN_QUESTIONS Q40).
    expect(o.deliveryMinutes).toEqual({ value: 28, vsTarget: -7, target: 35 });
    expect(o.cancellation).toEqual({ bps: 300, changeBps: -200 });
    expect(o.lunchPeak).toEqual({ hour: 12, orders: 31 });
    expect(o.dinnerPeak).toBeNull();
    expect(o.fleet).toMatchObject({ onDelivery: 8, waiting: 4, offline: 18, total: 30 });
  });

  it("shows no comparison when last week had nothing to compare with", async () => {
    const { query, service } = world();
    query.snapshotValue = { ...emptySnapshot(), today: day({ orders: 5, grossCentavos: 5_000 }) };

    const result = await service.overview(admin);
    if (!result.ok) throw result.error;

    expect(result.value.orders.changeBps).toBeNull();
    expect(result.value.cancellation).toEqual({ bps: 0, changeBps: null });
    expect(result.value.deliveryMinutes.value).toBeNull();
  });

  it("flags areas where live orders outrun the riders online", async () => {
    const { query, service } = world();
    query.snapshotValue = {
      ...emptySnapshot(),
      zones: [
        { zoneId: "makati", zoneName: "Makati City", ridersOnline: 4, liveOrders: 6 },
        { zoneId: "pampanga", zoneName: "San Fernando", ridersOnline: 1, liveOrders: 4 },
        { zoneId: "tarlac", zoneName: "Tarlac", ridersOnline: 0, liveOrders: 2 },
        { zoneId: "quiet", zoneName: "Quiet", ridersOnline: 0, liveOrders: 0 },
      ],
    };

    const result = await service.overview(admin);
    if (!result.ok) throw result.error;

    expect(result.value.fleet.zones.map((z) => [z.zoneId, z.ordersPerRider, z.short])).toEqual([
      ["makati", 1.5, false],
      ["pampanga", 4, true],
      ["tarlac", null, true],
      ["quiet", null, false],
    ]);
  });

  it("shows a coordinator only their own areas and no platform items", async () => {
    const { query, service } = world();
    query.snapshotValue = {
      ...emptySnapshot(),
      zones: [
        { zoneId: "makati", zoneName: "Makati City", ridersOnline: 2, liveOrders: 1 },
        { zoneId: "pampanga", zoneName: "San Fernando", ridersOnline: 1, liveOrders: 1 },
      ],
      failedPayouts: 2,
      promosNearLimit: [{ code: "LUNCH50", used: 95, limit: 100 }],
      inactiveZones: [
        { zoneId: "makati", zoneName: "Makati City" },
        { zoneId: "pampanga", zoneName: "San Fernando" },
      ],
    };

    const result = await service.overview(coordinator);
    if (!result.ok) throw result.error;

    expect(query.calls[0]?.scope).toEqual(["makati"]);
    expect(result.value.role).toBe("coordinator");
    expect(result.value.fleet.zones.map((z) => z.zoneId)).toEqual(["makati"]);
    expect(result.value.attention.map((a) => a.kind)).toEqual(["zone_paused"]);
  });
});

describe("ConsoleOverviewService.viewer", () => {
  it("names the person and the role they act in", async () => {
    const { query, service } = world();
    query.names.set("coord-1", "Mara Cruz");

    const coord = await service.viewer(coordinator);
    const nameless = await service.viewer(admin);
    const refused = await service.viewer(null);

    expect(coord.ok && coord.value).toEqual({ name: "Mara Cruz", role: "coordinator" });
    expect(nameless.ok && nameless.value).toEqual({ name: null, role: "admin" });
    expect(refused.ok).toBe(false);
  });
});

describe("attentionItems", () => {
  it("lists what needs a person, most urgent first, and leaves out what is fine", () => {
    const since = new Date("2026-11-12T01:00:00Z");
    const items = attentionItems(
      {
        ...emptySnapshot(),
        failedPayouts: 2,
        pendingApplications: 3,
        oldestApplicationAt: since,
        pendingKycDocuments: 4,
        promosNearLimit: [
          { code: "LUNCH50", used: 92, limit: 100 },
          { code: "FAR", used: 10, limit: 100 },
        ],
        inactiveZones: [{ zoneId: "tarlac", zoneName: "Tarlac City" }],
      },
      true,
    );

    expect(items.map((i) => [i.kind, i.count, i.subject])).toEqual([
      ["payouts_failed", 2, null],
      ["merchant_applications", 3, null],
      ["rider_documents", 4, null],
      ["promo_near_limit", 1, "LUNCH50"],
      ["zone_paused", 1, "Tarlac City"],
    ]);
    expect(items[1]?.since).toEqual(since);
    expect(items[3]?.usedBps).toBe(9_200);
    expect(attentionItems(emptySnapshot(), true)).toEqual([]);
  });
});

describe("changeBps and peak", () => {
  it("expresses change in basis points and needs a baseline", () => {
    expect(changeBps(110, 100)).toBe(1_000);
    expect(changeBps(90, 100)).toBe(-1_000);
    expect(changeBps(5, 0)).toBeNull();
  });

  it("finds the busiest hour inside a window", () => {
    const byHour = hours({ 11: 5, 12: 9, 18: 7, 19: 7 });
    expect(peak(byHour, 10, 15)).toEqual({ hour: 12, orders: 9 });
    expect(peak(byHour, 17, 22)).toEqual({ hour: 18, orders: 7 });
    expect(peak(byHour, 0, 6)).toBeNull();
  });
});
