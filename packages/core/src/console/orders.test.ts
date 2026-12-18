import { ConsoleOrdersQuerySchema } from "@klikgo/types";
import { describe, expect, it } from "vitest";
import { AuthorizationService } from "../auth/authorization-service";
import { ConsoleAccess } from "../ops/console-access";
import {
  FakeClock,
  FakeConsoleOrders,
  InMemoryBusinessSettings,
  MemoryAuditLog,
  OpsState,
  sessionUser,
} from "../testing";
import type { ConsoleOrderRow } from "./orders";
import { ConsoleOrdersService } from "./orders";

// 13:30 in Manila on 2026-12-16.
const NOW = new Date("2026-12-16T05:30:00Z");
const admin = sessionUser("admin-1", [{ role: "admin" }]);
const coordinator = sessionUser("coord-1", [{ role: "coordinator", zoneId: "makati" }]);

let sequence = 0;
function order(over: Partial<ConsoleOrderRow>): ConsoleOrderRow {
  sequence += 1;
  return {
    id: `order-${String(sequence)}`,
    code: `KG-${String(20_000 + sequence)}`,
    status: "placed",
    zoneId: "makati",
    zoneName: "Makati CBD",
    customerName: "Bea Navarro",
    merchantName: "Kusina ni Mang Ben",
    riderName: null,
    totalCentavos: 68_500,
    paymentMethod: "cod",
    paymentStatus: "pending",
    placedAt: NOW,
    scheduledFor: null,
    address: "12 Jupiter St, Bel-Air, Makati",
    ...over,
  };
}

function world() {
  const clock = new FakeClock(NOW);
  const state = new OpsState(() => clock.now());
  const access = new ConsoleAccess(new AuthorizationService(), new MemoryAuditLog(state));
  const query = new FakeConsoleOrders();
  const settings = new InMemoryBusinessSettings();
  return {
    query,
    state,
    settings,
    service: new ConsoleOrdersService({ access, query, settings, clock }),
  };
}

const query = (input: Record<string, unknown> = {}) => ConsoleOrdersQuerySchema.parse(input);

describe("ConsoleOrdersService", () => {
  it("refuses people who may not open the console", async () => {
    const { service } = world();
    const result = await service.list(sessionUser("c", [{ role: "customer" }]), query());
    expect(result.ok ? null : result.error.code).toBe("FORBIDDEN");
  });

  it("counts every tab for the same search and pages the chosen tab", async () => {
    const { query: fake, service } = world();
    fake.orders.push(
      order({ status: "preparing" }),
      order({ status: "delivered" }),
      order({ status: "cancelled" }),
      order({ status: "rejected" }),
      order({ status: "placed", scheduledFor: new Date("2026-12-16T09:00:00Z") }),
      order({ status: "delivered", merchantName: "Brew Lab Café" }),
    );

    const result = await service.list(admin, query({ tab: "cancelled", q: "kusina" }));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.counts).toEqual({
      all: 5,
      live: 2,
      scheduled: 1,
      delivered: 1,
      cancelled: 2,
    });
    expect(result.value.total).toBe(2);
    expect(result.value.rows.map((row) => row.status)).toEqual(["cancelled", "rejected"]);
    expect(result.value.pageSize).toBe(20);
  });

  it("keeps a coordinator to their zones, even when they pick another zone", async () => {
    const { query: fake, service } = world();
    fake.orders.push(order({ zoneId: "makati" }), order({ zoneId: "cebu" }));

    const own = await service.list(coordinator, query());
    const other = await service.list(
      coordinator,
      query({ zoneId: "8b7f3c3e-6e1f-4c2a-9f61-0d8f4c3c2a11" }),
    );

    expect(own.ok && own.value.rows.map((row) => row.zoneId)).toEqual(["makati"]);
    expect(other.ok && other.value.total).toBe(0);
    expect(other.ok && other.value.counts.all).toBe(0);
    expect(fake.statsCalls).toEqual([
      { scope: ["makati"], todayStart: new Date("2026-12-15T16:00:00Z") },
    ]);
  });

  it("filters by payment method and passes the stats through", async () => {
    const { query: fake, service } = world();
    fake.orders.push(order({ paymentMethod: "gcash" }), order({ paymentMethod: "cod" }));
    fake.statsValue = { ...fake.statsValue, live: 7, unassigned: 2 };

    const result = await service.list(admin, query({ method: "gcash" }));

    expect(result.ok && result.value.rows.map((row) => row.paymentMethod)).toEqual(["gcash"]);
    expect(result.ok && result.value.stats.live).toBe(7);
    expect(result.ok && result.value.stats.targetMinutes).toBe(35);
  });

  it("judges delivery time against the target from the admin's settings", async () => {
    const { settings, service } = world();
    settings.value = {
      ...settings.value,
      orderTimes: { ...settings.value.orderTimes, targetMinutes: 40 },
    };
    const result = await service.list(admin, query());
    expect(result.ok && result.value.stats.targetMinutes).toBe(40);
    const outside = await service.list(
      coordinator,
      query({ zoneId: "5eed0000-0000-4000-8000-0000000000ce" }),
    );
    expect(outside.ok && outside.value.stats.targetMinutes).toBe(40);
  });

  it("exports every row of the tab without paging, inside the person's zones", async () => {
    const { query: fake, service } = world();
    for (let index = 0; index < 25; index += 1) fake.orders.push(order({ status: "delivered" }));
    fake.orders.push(order({ zoneId: "cebu", status: "delivered" }));

    const all = await service.exportRows(admin, { tab: "delivered", q: undefined } as never);
    const scoped = await service.exportRows(coordinator, { tab: "delivered" } as never);
    const outside = await service.exportRows(coordinator, {
      tab: "all",
      zoneId: "cebu",
    } as never);
    const refused = await service.exportRows(null, { tab: "all" } as never);

    expect(all.ok && all.value).toHaveLength(26);
    expect(scoped.ok && scoped.value).toHaveLength(25);
    expect(outside.ok && outside.value).toEqual([]);
    expect(refused.ok).toBe(false);
  });

  it("downloads the tab as a CSV named for the Manila date and records who took it", async () => {
    const { query: fake, state, service } = world();
    fake.orders.push(order({ status: "delivered", code: "KG-77001", totalCentavos: 12_345 }));

    const csv = await service.exportCsv(admin, { tab: "delivered" } as never);
    const refused = await service.exportCsv(null, { tab: "all" } as never);

    expect(csv.ok && csv.value.filename).toBe("klikgo-orders-2026-12-16.csv");
    expect(csv.ok && csv.value.body).toContain('"KG-77001"');
    expect(csv.ok && csv.value.body).toContain("123.45");
    expect(state.audit).toEqual([
      expect.objectContaining({
        action: "console.export",
        entityType: "orders",
        meta: { tab: "delivered", rows: 1 },
      }),
    ]);
    expect(refused.ok).toBe(false);
  });
});
