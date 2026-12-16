import { AreaCreateSchema, AreaUpdateSchema, ConsoleAreasQuerySchema } from "@klikgo/types";
import { describe, expect, it } from "vitest";
import { AuthorizationService } from "../auth/authorization-service";
import { ConsoleAccess } from "../ops/console-access";
import {
  FakeClock,
  FakeConsoleAreas,
  MemoryAuditLog,
  MemoryEntityActivity,
  OpsState,
  sessionUser,
  type FakeArea,
} from "../testing";
import { ConsoleAreasService } from "./areas";

const NOW = new Date("2026-12-16T05:30:00Z");
const admin = sessionUser("admin-1", [{ role: "admin" }]);
const coordinator = sessionUser("coord-1", [{ role: "coordinator", zoneId: "makati" }]);
const outsider = sessionUser("coord-2", [{ role: "coordinator", zoneId: "nowhere" }]);
const SQUARE: [number, number][] = [
  [121.01, 14.55],
  [121.03, 14.55],
  [121.03, 14.57],
  [121.01, 14.57],
];

function area(over: Partial<FakeArea> & { id: string }): FakeArea {
  return {
    name: "Makati CBD",
    slug: over.id,
    city: "Makati City",
    region: "Metro Manila",
    zoneType: "city",
    launchesOn: null,
    baseFeeCentavos: 3900,
    perKmCentavos: 1000,
    maxRadiusKm: 8,
    ridersOnline: 64,
    riders: 80,
    merchants: 218,
    coordinatorName: "Cora",
    isActive: true,
    ring: SQUARE,
    ...over,
  };
}

function world() {
  const clock = new FakeClock(NOW);
  const state = new OpsState(() => clock.now());
  const access = new ConsoleAccess(new AuthorizationService(), new MemoryAuditLog(state));
  const query = new FakeConsoleAreas();
  const service = new ConsoleAreasService({
    access,
    query,
    activity: new MemoryEntityActivity(state),
    clock,
  });
  return { state, query, service };
}

const parse = (input: Record<string, unknown> = {}) => ConsoleAreasQuerySchema.parse(input);
const newArea = (input: Record<string, unknown> = {}) =>
  AreaCreateSchema.parse({
    name: "BGC, Taguig",
    city: "Taguig City",
    region: "Metro Manila",
    zoneType: "city",
    baseFeeCentavos: 3900,
    perKmCentavos: 1000,
    maxRadiusKm: 8,
    status: "live",
    ring: SQUARE,
    ...input,
  });

describe("ConsoleAreasService.list", () => {
  it("sorts areas into live, paused and coming soon, and filters by region", async () => {
    const { query, service } = world();
    query.areas.push(
      area({ id: "makati" }),
      area({ id: "antipolo", name: "Antipolo", region: "Rizal", isActive: false }),
      area({
        id: "laguna",
        name: "Santa Rosa",
        region: "Laguna",
        isActive: false,
        launchesOn: "2027-01-10",
      }),
    );

    const all = await service.list(admin, parse());
    const rizal = await service.list(admin, parse({ region: "Rizal" }));

    expect(all.ok && all.value.counts).toEqual({ all: 3, live: 1, paused: 1, coming_soon: 1 });
    expect(rizal.ok && rizal.value.rows.map((r) => [r.name, r.status])).toEqual([
      ["Antipolo", "paused"],
    ]);
  });

  it("shows a coordinator their own areas only, and their outlines for the map", async () => {
    const { query, service } = world();
    query.areas.push(area({ id: "makati" }), area({ id: "cebu", name: "Cebu IT Park" }));

    const mine = await service.list(coordinator, parse());
    const outlines = await service.outlines(coordinator);
    const none = await service.list(outsider, parse());

    expect(mine.ok && mine.value.rows.map((r) => r.id)).toEqual(["makati"]);
    expect(outlines.ok && outlines.value.map((o) => [o.id, o.status])).toEqual([
      ["makati", "live"],
    ]);
    expect(none.ok && none.value.total).toBe(0);
  });
});

describe("ConsoleAreasService.create", () => {
  it("adds a live area with its outline and records it", async () => {
    const { query, service, state } = world();

    const result = await service.create(admin, newArea());

    expect(result.ok && query.areas[0]).toMatchObject({
      slug: "bgc-taguig",
      isActive: true,
      launchesOn: null,
    });
    expect(state.audit[0]).toMatchObject({ action: "zone.create", meta: { status: "live" } });
  });

  it("adds a coming-soon area only with a launch day after today", async () => {
    const { query, service } = world();
    const past = await service.create(
      admin,
      newArea({ status: "coming_soon", launchesOn: "2026-12-16" }),
    );
    const future = await service.create(
      admin,
      newArea({ status: "coming_soon", launchesOn: "2027-01-10" }),
    );
    expect(!past.ok && past.error.code).toBe("VALIDATION_FAILED");
    expect(future.ok && query.areas[0]).toMatchObject({
      isActive: false,
      launchesOn: "2027-01-10",
    });
  });

  it("checks the radius for the zone type, the outline, and a name already in use", async () => {
    const { query, service } = world();
    const radius = await service.create(admin, newArea({ zoneType: "barangay", maxRadiusKm: 8 }));
    const crossing = await service.create(
      admin,
      newArea({
        ring: [
          [121.01, 14.55],
          [121.03, 14.57],
          [121.03, 14.55],
          [121.01, 14.57],
        ],
      }),
    );
    query.rejectNextOutline = true;
    const postgis = await service.create(admin, newArea());
    await service.create(admin, newArea());
    const taken = await service.create(admin, newArea());

    expect(!radius.ok && radius.error.message).toContain("3–5 km");
    expect(!crossing.ok && crossing.error.code).toBe("VALIDATION_FAILED");
    expect(!postgis.ok && postgis.error.message).toContain("not a valid area");
    expect(!taken.ok && taken.error.code).toBe("CONFLICT");
  });

  it("is for admins only", async () => {
    const { service } = world();
    const result = await service.create(coordinator, newArea());
    expect(!result.ok && result.error.code).toBe("FORBIDDEN");
  });
});

describe("ConsoleAreasService.update", () => {
  it("edits fees and place names with a reason", async () => {
    const { query, service, state } = world();
    query.areas.push(area({ id: "makati" }));

    const result = await service.update(
      admin,
      "makati",
      AreaUpdateSchema.parse({ baseFeeCentavos: 4500, city: "Makati", reason: "Fuel prices" }),
    );

    expect(result.ok && query.areas[0]?.baseFeeCentavos).toBe(4500);
    expect(state.audit[0]?.meta).toMatchObject({
      reason: "Fuel prices",
      fields: "city,baseFeeCentavos",
      baseFeeCentavos: 4500,
    });
  });

  it("checks the radius against the new zone type and refuses a past launch day", async () => {
    const { query, service } = world();
    query.areas.push(area({ id: "makati" }));
    const radius = await service.update(
      admin,
      "makati",
      AreaUpdateSchema.parse({ zoneType: "provincial", reason: "Bigger" }),
    );
    const day = await service.update(
      admin,
      "makati",
      AreaUpdateSchema.parse({ launchesOn: "2026-12-01", reason: "Relaunch" }),
    );
    const missing = await service.update(
      admin,
      "nope",
      AreaUpdateSchema.parse({ name: "Nowhere", reason: "Rename" }),
    );
    expect(!radius.ok && radius.error.message).toContain("20–40 km");
    expect(!day.ok && day.error.code).toBe("VALIDATION_FAILED");
    expect(!missing.ok && missing.error.code).toBe("NOT_FOUND");
  });
});

describe("ConsoleAreasService.pause and resume", () => {
  it("pauses a live area, clears a coming-soon launch day, and resumes with reasons", async () => {
    const { query, service } = world();
    query.areas.push(
      area({ id: "antipolo" }),
      area({ id: "laguna", isActive: false, launchesOn: "2027-01-10" }),
    );

    const paused = await service.pause(admin, "antipolo", "Rider shortage");
    const again = await service.pause(admin, "antipolo", "Again");
    const cancelled = await service.pause(admin, "laguna", "Launch postponed");
    const resumed = await service.resume(admin, "antipolo", "Riders back");
    const live = await service.resume(admin, "antipolo", "Again");
    const activity = await service.activity(admin, "antipolo");

    expect(paused.ok && cancelled.ok && resumed.ok).toBe(true);
    expect(!again.ok && again.error.code).toBe("CONFLICT");
    expect(!live.ok && live.error.code).toBe("CONFLICT");
    expect(query.areas[1]).toMatchObject({ isActive: false, launchesOn: null });
    expect(activity.ok && activity.value.map((a) => [a.action, a.reason])).toEqual([
      ["zone.resume", "Riders back"],
      ["zone.pause", "Rider shortage"],
    ]);
  });

  it("lets a coordinator read their area's activity; another area reads as not found", async () => {
    const { query, service } = world();
    query.areas.push(area({ id: "makati" }), area({ id: "cebu" }));
    const mine = await service.activity(coordinator, "makati");
    const theirs = await service.activity(coordinator, "cebu");
    const pause = await service.pause(coordinator, "makati", "Rain");
    expect(mine.ok).toBe(true);
    expect(!theirs.ok && theirs.error.code).toBe("NOT_FOUND");
    expect(!pause.ok && pause.error.code).toBe("FORBIDDEN");
  });
});

describe("ConsoleAreasService.exportCsv", () => {
  it("downloads the areas with fees and audits the download", async () => {
    const { query, service, state } = world();
    query.areas.push(area({ id: "makati" }));

    const csv = await service.exportCsv(admin, {
      tab: "all",
      q: undefined,
      region: undefined,
      zoneType: undefined,
    });

    expect(csv.ok && csv.value.body).toContain(
      `"Makati CBD","Makati City","Metro Manila","city","live",,39.00,10.00,8,64,80,218,"Cora"`,
    );
    expect(state.audit.map((a) => a.action)).toEqual(["console.export"]);
  });
});
