import { ConsoleSalesQuerySchema } from "@klikgo/types";
import { describe, expect, it } from "vitest";
import { AuthorizationService } from "../auth/authorization-service";
import { ConsoleAccess } from "../ops/console-access";
import { FakeClock, FakeConsoleSales, MemoryAuditLog, OpsState, sessionUser } from "../testing";
import type { ConsoleAdjustmentRow, ConsoleSaleRow } from "./sales";
import { ConsoleSalesService, EMPTY_SALES_FIGURES, chartOf } from "./sales";

// 13:30 in Manila on Wednesday 2026-12-16; Manila midnight is 16:00Z the day before.
const NOW = new Date("2026-12-16T05:30:00Z");
const TODAY = new Date("2026-12-15T16:00:00Z");
const DAY = 86_400_000;
const admin = sessionUser("admin-1", [{ role: "admin" }]);
const coordinator = sessionUser("coord-1", [{ role: "coordinator", zoneId: "makati" }]);

const sale = (over: Partial<ConsoleSaleRow>): ConsoleSaleRow => ({
  kind: "order",
  id: "order-1",
  reference: "TX-1A2B3C4D",
  orderCode: "KG-20418",
  merchantName: "Kusina ni Mang Ben",
  zoneName: "Makati CBD",
  placedAt: NOW,
  totalCentavos: 68_500,
  commissionCentavos: 8_200,
  refundedCentavos: 0,
  method: "gcash",
  status: "paid",
  ...over,
});

const adjustment = (over: Partial<ConsoleAdjustmentRow>): ConsoleAdjustmentRow => ({
  kind: "adjustment",
  id: "adj-1",
  reference: "ADJ-1001",
  partyType: "merchant",
  partyId: "m-1",
  partyName: "Brew Lab Café",
  orderCode: null,
  amountCentavos: 5_000,
  reason: "Missing item goodwill",
  createdAt: NOW,
  createdByName: "Jha",
  reversesReference: null,
  reversedByReference: null,
  ...over,
});

function world() {
  const clock = new FakeClock(NOW);
  const state = new OpsState(() => clock.now());
  const access = new ConsoleAccess(new AuthorizationService(), new MemoryAuditLog(state));
  const query = new FakeConsoleSales();
  return { query, service: new ConsoleSalesService({ access, query, clock }) };
}

const parse = (input: Record<string, unknown> = {}) => ConsoleSalesQuerySchema.parse(input);

describe("ConsoleSalesService", () => {
  it("is for admins only", async () => {
    const { service } = world();
    const result = await service.list(coordinator, parse());
    const exported = await service.exportRows(coordinator, { tab: "all" } as never);
    expect(result.ok ? null : result.error.code).toBe("FORBIDDEN");
    expect(exported.ok).toBe(false);
  });

  it("splits payments by status and lists adjustments in their own tab", async () => {
    const { query, service } = world();
    query.sales.push(
      sale({ status: "paid" }),
      sale({ status: "pending", method: "cod" }),
      sale({ status: "processing" }),
      sale({ status: "partially_refunded" }),
      sale({ status: "refunded" }),
      adjustment({}),
    );

    const result = await service.list(admin, parse({ tab: "refunded" }));

    expect(result.ok && result.value.counts).toEqual({
      all: 6,
      paid: 1,
      pending: 2,
      refunded: 2,
      adjustments: 1,
    });
    expect(result.ok && result.value.rows.map((row) => row.kind === "order" && row.status)).toEqual(
      ["partially_refunded", "refunded"],
    );
  });

  it("filters payments by method and searches references, orders and names", async () => {
    const { query, service } = world();
    query.sales.push(sale({ method: "cod" }), sale({ method: "card" }), adjustment({}));

    const cod = await service.list(admin, parse({ method: "cod" }));
    const search = await service.list(admin, parse({ q: "brew" }));

    expect(cod.ok && cod.value.counts.all).toBe(2);
    expect(search.ok && search.value.rows.map((row) => row.reference)).toEqual(["ADJ-1001"]);
  });

  it("compares today with the same hours last week and averages the past 7 days", async () => {
    const { query, service } = world();
    query.figuresByFrom.set(TODAY.toISOString(), {
      ...EMPTY_SALES_FIGURES,
      grossCentavos: 48_692_000,
      orders: 1_180,
    });
    query.figuresByFrom.set(new Date(TODAY.getTime() - 7 * DAY).toISOString(), {
      ...EMPTY_SALES_FIGURES,
      grossCentavos: 280_000_000,
      orders: 7_000,
    });

    const result = await service.list(admin, parse());

    expect(result.ok && result.value.stats.today.grossCentavos).toBe(48_692_000);
    expect(result.ok && result.value.stats.avgOrderLastWeekCentavos).toBe(40_000);
  });

  it("draws one bar per day for the chosen range, filling quiet days with zero", async () => {
    const { query, service } = world();
    query.seriesValue = [{ start: new Date(TODAY.getTime() - DAY), grossCentavos: 9_000 }];

    const result = await service.list(admin, parse({ days: 7 }));

    expect(query.seriesCalls[0]).toEqual({
      from: new Date(TODAY.getTime() - 6 * DAY),
      bucket: "day",
    });
    expect(result.ok && result.value.stats.chart.buckets.map((b) => b.grossCentavos)).toEqual([
      0, 0, 0, 0, 0, 9_000, 0,
    ]);
    expect(result.ok && result.value.stats.avgOrderLastWeekCentavos).toBeNull();
  });

  it("draws today hour by hour", async () => {
    const { query, service } = world();
    const result = await service.list(admin, parse({ days: 1 }));
    expect(query.seriesCalls[0]).toEqual({ from: TODAY, bucket: "hour" });
    expect(result.ok && result.value.stats.chart.buckets).toHaveLength(24);
    expect(result.ok && result.value.stats.chart.weekendLiftBps).toBeNull();
  });

  it("exports the current tab without paging", async () => {
    const { query, service } = world();
    for (let index = 0; index < 30; index += 1) query.sales.push(sale({}));
    const result = await service.exportRows(admin, { tab: "paid" } as never);
    expect(result.ok && result.value).toHaveLength(30);
  });
});

describe("chartOf", () => {
  it("finds the best day, the total and how much more weekends sell", () => {
    // 2026-12-12 and 13 are Saturday and Sunday in Manila.
    const start = (date: string) => new Date(`${date}T16:00:00Z`);
    const chart = chartOf(
      [
        { start: start("2026-12-10"), grossCentavos: 100 },
        { start: start("2026-12-11"), grossCentavos: 120 },
        { start: start("2026-12-12"), grossCentavos: 0 },
        { start: start("2026-12-13"), grossCentavos: 0 },
      ],
      4,
      "day",
    );
    // Dec 11 16:00Z is Saturday the 12th in Manila: weekend [120, 0], weekday [100, 0].
    expect(chart.totalCentavos).toBe(220);
    expect(chart.best?.grossCentavos).toBe(120);
    expect(chart.weekendLiftBps).toBe(2000);
  });

  it("has no best day or lift without sales", () => {
    const chart = chartOf([{ start: new Date(0), grossCentavos: 0 }], 1, "day");
    expect(chart.best).toBeNull();
    expect(chart.weekendLiftBps).toBeNull();
  });
});
