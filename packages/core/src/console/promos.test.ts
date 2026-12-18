import { ConsolePromosQuerySchema, PromoUpdateSchema } from "@klikgo/types";
import { describe, expect, it } from "vitest";
import { AuthorizationService } from "../auth/authorization-service";
import { ConsoleAccess } from "../ops/console-access";
import {
  FakeClock,
  FakeConsolePromos,
  MemoryAuditLog,
  MemoryEntityActivity,
  OpsState,
  sessionUser,
} from "../testing";
import { ConsolePromosService, type ConsolePromoRow } from "./promos";

const NOW = new Date("2026-12-16T05:30:00Z");
const admin = sessionUser("admin-1", [{ role: "admin" }]);
const coordinator = sessionUser("coord-1", [{ role: "coordinator", zoneId: "makati" }]);
const ZONE = "1b2c3d4e-5f60-4718-8a9b-0c1d2e3f4a5b";

let sequence = 0;
function promo(over: Partial<ConsolePromoRow>): ConsolePromoRow {
  sequence += 1;
  return {
    id: `promo-${String(sequence)}`,
    code: `HOLIDAY${String(sequence)}`,
    description: null,
    type: "fixed_off",
    discountBps: null,
    discountCentavos: 5000,
    maxDiscountCentavos: null,
    minSubtotalCentavos: 30000,
    startsAt: new Date("2026-12-01T00:00:00+08:00"),
    endsAt: new Date("2026-12-31T23:59:00+08:00"),
    maxRedemptions: 1000,
    perUserLimit: 1,
    budgetCentavos: null,
    firstOrders: null,
    zoneId: null,
    zoneName: null,
    merchantId: null,
    merchantName: null,
    fundedBy: "platform",
    isActive: true,
    redemptions: 940,
    discountGivenCentavos: 4_700_000,
    status: "active",
    createdAt: NOW,
    ...over,
  };
}

function world() {
  const clock = new FakeClock(NOW);
  const state = new OpsState(() => clock.now());
  const access = new ConsoleAccess(new AuthorizationService(), new MemoryAuditLog(state));
  const query = new FakeConsolePromos();
  const service = new ConsolePromosService({
    access,
    query,
    activity: new MemoryEntityActivity(state),
    clock,
  });
  return { state, query, service };
}

const parse = (input: Record<string, unknown> = {}) => ConsolePromosQuerySchema.parse(input);
const edit = (input: Record<string, unknown>) =>
  PromoUpdateSchema.parse({ reason: "Holiday rush", ...input });

describe("ConsolePromosService.list", () => {
  it("sorts codes into active, scheduled, paused and expired, and filters by discount type", async () => {
    const { query, service } = world();
    query.promos.push(
      promo({ code: "HOLIDAY50" }),
      promo({ code: "NOCHEBUENA", startsAt: new Date("2026-12-24T00:00:00+08:00") }),
      promo({ code: "CEBUFIESTA", isActive: false }),
      promo({ code: "NOVSALE", endsAt: new Date("2026-11-30T23:59:00+08:00") }),
      promo({ code: "FREEDEL", type: "free_delivery", discountCentavos: null }),
    );

    const all = await service.list(admin, parse());
    const free = await service.list(admin, parse({ discount: "free_delivery" }));
    const scheduled = await service.list(admin, parse({ tab: "scheduled" }));

    expect(all.ok && all.value.counts).toEqual({
      all: 5,
      active: 2,
      scheduled: 1,
      paused: 1,
      expired: 1,
    });
    expect(free.ok && free.value.rows.map((r) => r.code)).toEqual(["FREEDEL"]);
    expect(scheduled.ok && scheduled.value.rows.map((r) => r.code)).toEqual(["NOCHEBUENA"]);
  });

  it("is for admins only", async () => {
    const { service } = world();
    const result = await service.list(coordinator, parse());
    expect(!result.ok && result.error.code).toBe("FORBIDDEN");
  });
});

describe("ConsolePromosService.update", () => {
  it("changes limits and dates, and records the reason and fields", async () => {
    const { query, service, state } = world();
    query.promos.push(promo({ id: "p1" }));

    const result = await service.update(
      admin,
      "p1",
      edit({ maxRedemptions: 2000, endsAt: "2027-01-15T23:59:00+08:00" }),
    );

    expect(result.ok).toBe(true);
    expect(query.promos[0]?.maxRedemptions).toBe(2000);
    expect(query.promos[0]?.endsAt.toISOString()).toBe("2027-01-15T15:59:00.000Z");
    expect(state.audit[0]).toMatchObject({
      action: "promo.update",
      meta: { reason: "Holiday rush", fields: "endsAt,maxRedemptions" },
    });
  });

  it("refuses a discount field that does not fit the code's type", async () => {
    const { query, service } = world();
    query.promos.push(promo({ id: "p1" }));
    const percent = await service.update(admin, "p1", edit({ discountBps: 1500 }));
    expect(!percent.ok && percent.error.code).toBe("VALIDATION_FAILED");
  });

  it("refuses an end before the start and a use limit below the uses so far", async () => {
    const { query, service } = world();
    query.promos.push(promo({ id: "p1" }));
    const early = await service.update(admin, "p1", edit({ endsAt: "2026-11-01T00:00:00+08:00" }));
    const low = await service.update(admin, "p1", edit({ maxRedemptions: 500 }));
    expect(!early.ok && early.error.code).toBe("VALIDATION_FAILED");
    expect(!low.ok && low.error.message).toContain("used 940 times");
  });

  it("moves the code to a known area only", async () => {
    const { query, service } = world();
    query.promos.push(promo({ id: "p1" }));
    const unknown = await service.update(admin, "p1", edit({ zoneId: ZONE }));
    query.zones.add(ZONE);
    const known = await service.update(admin, "p1", edit({ zoneId: ZONE }));
    expect(!unknown.ok && unknown.error.code).toBe("NOT_FOUND");
    expect(known.ok && query.promos[0]?.zoneId).toBe(ZONE);
  });

  it("reports a code that does not exist", async () => {
    const { service } = world();
    const result = await service.update(admin, "nope", edit({ perUserLimit: 2 }));
    expect(!result.ok && result.error.code).toBe("NOT_FOUND");
  });
});

describe("ConsolePromosService.pause and resume", () => {
  it("pauses and resumes with a reason, which shows in the code's activity", async () => {
    const { query, service } = world();
    query.promos.push(promo({ id: "p1" }));

    const paused = await service.pause(admin, "p1", "Budget review");
    const again = await service.pause(admin, "p1", "Again");
    const resumed = await service.resume(admin, "p1", "Budget approved");
    const activity = await service.activity(admin, "p1");

    expect(paused.ok && resumed.ok).toBe(true);
    expect(!again.ok && again.error.code).toBe("CONFLICT");
    expect(query.promos[0]?.isActive).toBe(true);
    expect(activity.ok && activity.value.map((a) => [a.action, a.reason])).toEqual([
      ["promo.activate", "Budget approved"],
      ["promo.deactivate", "Budget review"],
    ]);
  });

  it("will not resume an expired code until its end date or limit is extended", async () => {
    const { query, service } = world();
    query.promos.push(promo({ id: "p1", isActive: false, redemptions: 1000 }));
    const result = await service.resume(admin, "p1", "Run it again");
    expect(!result.ok && result.error.message).toContain("Extend its end date");
  });

  it("reports a missing code to pause or read", async () => {
    const { service } = world();
    const pause = await service.pause(admin, "nope", "Stop");
    const activity = await service.activity(admin, "nope");
    const refused = await service.activity(coordinator, "nope");
    expect(!pause.ok && pause.error.code).toBe("NOT_FOUND");
    expect(!activity.ok && activity.error.code).toBe("NOT_FOUND");
    expect(!refused.ok && refused.error.code).toBe("FORBIDDEN");
  });
});

describe("ConsolePromosService.exportCsv", () => {
  it("downloads codes with their limits and cost, and audits the download", async () => {
    const { query, service, state } = world();
    query.promos.push(promo({ code: "HOLIDAY50" }));

    const csv = await service.exportCsv(admin, {
      tab: "all",
      q: undefined,
      zoneId: undefined,
      discount: undefined,
    });

    expect(csv.ok && csv.value.body).toContain(
      `"HOLIDAY50","active","fixed_off",,50.00,,300.00,940,1000,1,47000.00`,
    );
    expect(csv.ok && csv.value.body).toContain(`"All areas"`);
    expect(state.audit.map((a) => a.action)).toEqual(["console.export"]);
  });
});
