import { describe, expect, it } from "vitest";
import { AuthorizationService } from "../auth/authorization-service";
import { ConsoleAccess } from "../ops/console-access";
import { FakeClock } from "../testing/fake-clock";
import { MemoryLogger } from "../testing/memory-logger";
import { MemoryAuditLog, OpsState } from "../testing/ops-fakes";
import { FakePointsSettings, InMemoryPointsLedger } from "../testing/points-fakes";
import { sessionUser } from "../testing/session-users";
import { PointsService, pointsForSubtotal, pointsToReverse, tierFor } from "./points-service";

const NOW = new Date("2026-12-27T05:00:00Z");

function setup(settings: ConstructorParameters<typeof FakePointsSettings>[0] = {}) {
  const clock = new FakeClock(NOW);
  const ledger = new InMemoryPointsLedger(() => clock.now());
  const points = new FakePointsSettings(settings);
  const service = new PointsService({
    ledger,
    reader: ledger,
    settings: points,
    access: new ConsoleAccess(
      new AuthorizationService(),
      new MemoryAuditLog(new OpsState(() => clock.now())),
    ),
    logger: new MemoryLogger(),
  });
  const deliver = (id: string, customerId: string, subtotalCentavos: number, minutesAgo = 0) =>
    ledger.orders.push({
      id,
      customerId,
      subtotalCentavos,
      paidCentavos: subtotalCentavos + 4900,
      deliveredAt: new Date(NOW.getTime() - minutesAgo * 60_000),
    });
  const refund = (id: string, orderId: string, amountCentavos: number, minutesAgo = 0) =>
    ledger.refunds.push({
      id,
      orderId,
      amountCentavos,
      createdAt: new Date(NOW.getTime() - minutesAgo * 60_000),
    });
  return {
    ledger,
    points,
    service,
    deliver,
    refund,
    carmen: sessionUser("carmen", [{ role: "customer" }], "aal1"),
    admin: sessionUser("admin-1", [{ role: "admin" }]),
    coordinator: sessionUser("coord", [{ role: "coordinator", zoneId: "makati" }]),
  };
}

describe("points rules", () => {
  it("earns one point per ₱10 of items, rounded down", () => {
    expect(pointsForSubtotal(35_000, 1000)).toBe(35);
    expect(pointsForSubtotal(9_999, 1000)).toBe(9);
    expect(pointsForSubtotal(900, 1000)).toBe(0);
    expect(pointsForSubtotal(0, 1000)).toBe(0);
    expect(pointsForSubtotal(35_000, 0)).toBe(0);
  });

  it("takes back points in proportion to the money refunded", () => {
    const base = { earnedPoints: 30, reversedPoints: 0, reversedCentavos: 0, paidCentavos: 35_000 };
    expect(pointsToReverse({ ...base, refundCentavos: 35_000 })).toBe(30);
    expect(pointsToReverse({ ...base, refundCentavos: 17_500 })).toBe(15);
    expect(pointsToReverse({ ...base, refundCentavos: 4_900 })).toBe(4);
  });

  it("never takes back more than the order earned, even when partial refunds add up", () => {
    const thirds = [11_667, 11_667, 11_666];
    let reversedPoints = 0;
    let reversedCentavos = 0;
    for (const refundCentavos of thirds) {
      const points = pointsToReverse({
        earnedPoints: 10,
        reversedPoints,
        reversedCentavos,
        refundCentavos,
        paidCentavos: 35_000,
      });
      reversedPoints += points;
      reversedCentavos += refundCentavos;
    }
    expect(reversedPoints).toBe(10);
    expect(
      pointsToReverse({
        earnedPoints: 10,
        reversedPoints: 10,
        reversedCentavos: 35_000,
        refundCentavos: 100,
        paidCentavos: 35_000,
      }),
    ).toBe(0);
  });

  it("takes back everything left when the order had no payment amount", () => {
    expect(
      pointsToReverse({
        earnedPoints: 12,
        reversedPoints: 2,
        reversedCentavos: 0,
        refundCentavos: 100,
        paidCentavos: 0,
      }),
    ).toBe(10);
  });

  it("puts customers in Silver and Gold from the thresholds", () => {
    const tiers = { silverPoints: 500, goldPoints: 1500 };
    expect(tierFor(0, tiers)).toBe("member");
    expect(tierFor(499, tiers)).toBe("member");
    expect(tierFor(500, tiers)).toBe("silver");
    expect(tierFor(1500, tiers)).toBe("gold");
  });
});

describe("PointsService", () => {
  it("records points for each delivered order once, even when the job runs twice", async () => {
    const { service, ledger, deliver } = setup();
    deliver("o1", "carmen", 35_000);
    deliver("o2", "carmen", 12_000);

    expect(await service.processDue()).toEqual({ earned: 2, reversed: 0 });
    expect(await service.processDue()).toEqual({ earned: 0, reversed: 0 });

    expect(await ledger.balance("carmen")).toBe(47);
    expect(ledger.entries.map((e) => [e.orderId, e.kind, e.points, e.basisCentavos])).toEqual([
      ["o1", "earn", 35, 35_000],
      ["o2", "earn", 12, 12_000],
    ]);
  });

  it("records small orders with no points so they are not picked up again", async () => {
    const { service, ledger, deliver } = setup();
    deliver("o1", "carmen", 800);
    await service.processDue();
    expect(ledger.entries.map((e) => e.points)).toEqual([0]);
    expect((await ledger.earningsDue(10)).length).toBe(0);
  });

  it("uses the earning rate in settings", async () => {
    const { service, ledger, deliver } = setup({ centavosPerPoint: 2000 });
    deliver("o1", "carmen", 35_000);
    await service.processDue();
    expect(await ledger.balance("carmen")).toBe(17);
  });

  it("removes an order's points when it is refunded in full", async () => {
    const { service, ledger, deliver, refund } = setup();
    deliver("o1", "carmen", 30_100);
    deliver("o2", "carmen", 10_000);
    await service.processDue();
    refund("r1", "o1", 35_000);

    expect(await service.processDue()).toEqual({ earned: 0, reversed: 1 });
    expect(await service.processDue()).toEqual({ earned: 0, reversed: 0 });
    expect(await ledger.balance("carmen")).toBe(10);
  });

  it("takes back a share for a partial refund", async () => {
    const { service, ledger, deliver, refund } = setup();
    deliver("o1", "carmen", 30_100);
    await service.processDue();
    refund("r1", "o1", 17_500);
    await service.processDue();
    expect(await ledger.balance("carmen")).toBe(15);
    refund("r2", "o1", 17_500);
    await service.processDue();
    expect(await ledger.balance("carmen")).toBe(0);
  });

  it("ignores refunds of orders that never earned points", async () => {
    const { service, ledger, refund } = setup();
    refund("r1", "cancelled-order", 20_000);
    expect(await service.processDue()).toEqual({ earned: 0, reversed: 0 });
    expect(ledger.entries).toEqual([]);
  });

  it("fills in past orders and gives the same totals as earning them live", async () => {
    const live = setup();
    const backfill = setup();
    const history: [string, number, number][] = [
      ["o1", 35_000, 600],
      ["o2", 12_345, 400],
      ["o3", 99_999, 300],
      ["o4", 800, 200],
    ];
    for (const [id, subtotal, minutesAgo] of history) {
      live.deliver(id, "carmen", subtotal, minutesAgo);
      await live.service.processDue();
    }
    live.refund("r1", "o3", 50_000, 100);
    await live.service.processDue();

    for (const [id, subtotal, minutesAgo] of history) {
      backfill.deliver(id, "carmen", subtotal, minutesAgo);
    }
    backfill.refund("r1", "o3", 50_000, 100);
    // Small batches, as the job does on its first runs after deploy.
    while ((await backfill.service.processDue(1)).earned > 0);
    await backfill.service.processDue(1);

    expect(await backfill.ledger.balance("carmen")).toBe(await live.ledger.balance("carmen"));
    const rows = (ledger: InMemoryPointsLedger): string[] =>
      ledger.entries.map((e) => `${e.orderId} ${e.kind} ${String(e.points)}`).sort();
    expect(rows(backfill.ledger)).toEqual(rows(live.ledger));
  });

  it("does not record points twice when another run wrote the row first", async () => {
    const { service, ledger, deliver } = setup();
    deliver("o1", "carmen", 35_000);
    const due = await ledger.earningsDue(10);
    await ledger.record({
      customerId: "carmen",
      orderId: "o1",
      refundId: null,
      kind: "earn",
      points: 35,
      basisCentavos: 35_000,
    });
    const racing = new PointsService({
      ledger: {
        earningsDue: () => Promise.resolve(due),
        reversalsDue: () => Promise.resolve([]),
        record: (entry) => ledger.record(entry),
      },
      reader: ledger,
      settings: new FakePointsSettings(),
      access: new ConsoleAccess(
        new AuthorizationService(),
        new MemoryAuditLog(new OpsState(() => NOW)),
      ),
      logger: new MemoryLogger(),
    });
    expect(await racing.processDue()).toEqual({ earned: 0, reversed: 0 });
    expect(await service.processDue()).toEqual({ earned: 0, reversed: 0 });
    expect(await ledger.balance("carmen")).toBe(35);
  });

  describe("what customers see", () => {
    it("shows nothing until points are launched", async () => {
      const { service, deliver, carmen } = setup();
      deliver("o1", "carmen", 35_000);
      await service.processDue();
      const shown = await service.forCustomer(carmen);
      expect(!shown.ok && shown.error.code).toBe("NOT_FOUND");
    });

    it("shows points, tier and the next tier once launched", async () => {
      const { service, deliver, carmen, points } = setup({ launched: true });
      deliver("o1", "carmen", 35_000);
      await service.processDue();
      expect(await service.forCustomer(carmen)).toEqual({
        ok: true,
        value: {
          points: 35,
          tier: "member",
          next: { tier: "silver", pointsToGo: 465 },
          centavosPerPoint: 1000,
        },
      });
      points.value = { ...points.value, silverPoints: 30, goldPoints: 100 };
      const silver = await service.forCustomer(carmen);
      expect(silver.ok && silver.value.next).toEqual({ tier: "gold", pointsToGo: 65 });
      points.value = { ...points.value, silverPoints: 10, goldPoints: 35 };
      const gold = await service.forCustomer(carmen);
      expect(gold.ok && [gold.value.tier, gold.value.next]).toEqual(["gold", null]);
    });

    it("asks to sign in", async () => {
      const { service } = setup({ launched: true });
      const shown = await service.forCustomer(null);
      expect(!shown.ok && shown.error.code).toBe("UNAUTHORIZED");
    });
  });

  describe("what admins see", () => {
    it("shows totals whether or not points are launched", async () => {
      const { service, deliver, admin } = setup({ silverPoints: 20, goldPoints: 40 });
      deliver("o1", "carmen", 35_000);
      deliver("o2", "ben", 45_000);
      deliver("o3", "lyn", 5_000);
      await service.processDue(2);
      const summary = await service.adminSummary(admin);
      expect(summary).toEqual({
        ok: true,
        value: {
          launched: false,
          customers: 2,
          points: 80,
          silver: 1,
          gold: 1,
          ordersToRecord: 1,
          lastRecordedAt: NOW,
        },
      });
    });

    it("refuses coordinators and customers", async () => {
      const { service, coordinator, carmen } = setup();
      for (const user of [coordinator, carmen]) {
        const summary = await service.adminSummary(user);
        expect(!summary.ok && summary.error.code).toBe("FORBIDDEN");
      }
    });
  });
});
