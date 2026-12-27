import { beforeEach, describe, expect, it } from "vitest";
import { AuthorizationService } from "../auth/authorization-service";
import { FakeClock, InMemoryOwnerSalesQuery, sessionUser, type FakeSaleOrder } from "../testing";
import {
  fillSeries,
  figuresOf,
  OwnerSalesService,
  PAGE_ROWS,
  salesCsvOf,
  salesPeriod,
} from "./owner-sales-service";

// Sunday 27 Dec 2026, 8 PM in Manila.
const NOW = new Date("2026-12-27T12:00:00Z");
const at = (manila: string): Date => new Date(`${manila}+08:00`);

const LOLA = "store-lola";
const MANGGA = "store-mangga";
const OTHER = "store-other";

const owner = sessionUser("owner", [
  { role: "merchant_owner", merchantId: LOLA },
  { role: "merchant_owner", merchantId: MANGGA },
]);

let sequence = 0;
/** Overrides may set a time to undefined to mean "never happened". */
type Overrides = { [K in keyof FakeSaleOrder]?: FakeSaleOrder[K] | undefined } & {
  merchantId: string;
};

function order(overrides: Overrides): FakeSaleOrder {
  sequence += 1;
  const set = Object.fromEntries(
    Object.entries(overrides).filter(([, value]) => value !== undefined),
  ) as Partial<FakeSaleOrder>;
  const unset = new Set(
    Object.entries(overrides)
      .filter(([, value]) => value === undefined)
      .map(([key]) => key),
  );
  const base: FakeSaleOrder = {
    id: `order-${String(sequence)}`,
    code: `KG-${String(sequence).padStart(6, "0")}`,
    status: "delivered",
    method: "cod",
    placedAt: at("2026-12-26T12:00:00"),
    acceptedAt: at("2026-12-26T12:01:00"),
    readyAt: at("2026-12-26T12:16:00"),
    deliveredAt: at("2026-12-26T12:40:00"),
    subtotalCentavos: 20_000,
    commissionCentavos: 4_000,
    earnedCentavos: 16_000,
    items: [{ name: "Tapsilog", quantity: 2, lineCentavos: 20_000 }],
    merchantId: overrides.merchantId,
    ...set,
  };
  return Object.fromEntries(
    Object.entries(base).filter(([key]) => !unset.has(key)),
  ) as unknown as FakeSaleOrder;
}

describe("salesPeriod", () => {
  it("reads the last 7 Manila days, today included, against the 7 before", () => {
    const period = salesPeriod({ period: "7d" }, NOW);

    expect([period.fromDay, period.toDay, period.days, period.bucket]).toEqual([
      "2026-12-21",
      "2026-12-27",
      7,
      "day",
    ]);
    expect(period.from).toEqual(at("2026-12-21T00:00:00"));
    expect(period.previous).toEqual({ from: at("2026-12-14T00:00:00"), to: period.from });
  });

  it("draws today and yesterday by the hour", () => {
    expect(salesPeriod({ period: "today" }, NOW)).toMatchObject({
      fromDay: "2026-12-27",
      toDay: "2026-12-27",
      bucket: "hour",
    });
    expect(salesPeriod({ period: "yesterday" }, NOW)).toMatchObject({
      fromDay: "2026-12-26",
      toDay: "2026-12-26",
    });
  });

  it("runs this month to the end of today and last month in full", () => {
    expect(salesPeriod({ period: "this_month" }, NOW)).toMatchObject({
      fromDay: "2026-12-01",
      toDay: "2026-12-27",
      days: 27,
    });
    expect(salesPeriod({ period: "last_month" }, NOW)).toMatchObject({
      fromDay: "2026-11-01",
      toDay: "2026-11-30",
      days: 30,
    });
    expect(salesPeriod({ period: "30d" }, NOW).fromDay).toBe("2026-11-28");
  });

  it("takes a custom range of days, both included, and caps it at a year", () => {
    expect(
      salesPeriod({ period: "custom", from: "2026-12-01", to: "2026-12-10" }, NOW),
    ).toMatchObject({ fromDay: "2026-12-01", toDay: "2026-12-10", days: 10 });
    expect(salesPeriod({ period: "custom", from: "2024-01-01", to: "2026-12-27" }, NOW).days).toBe(
      366,
    );
    expect(salesPeriod({ period: "custom", from: "2026-12-10", to: "2026-12-01" }, NOW).days).toBe(
      1,
    );
    expect(salesPeriod({ period: "custom" }, NOW).fromDay).toBe("2026-12-27");
  });

  it("moves to the new day at Manila midnight, not UTC midnight", () => {
    const justAfterMidnight = new Date("2026-12-27T16:30:00Z"); // 00:30 on the 28th in Manila
    expect(salesPeriod({ period: "today" }, justAfterMidnight).fromDay).toBe("2026-12-28");
  });
});

describe("figuresOf", () => {
  const money = {
    grossCentavos: 30_000,
    orders: 3,
    commissionCentavos: 6_000,
    earnedCentavos: 24_000,
    adjustmentsCentavos: -1_000,
    refundsCentavos: 0,
    refunds: 0,
  };
  const outcomes = {
    placed: 5,
    accepted: 3,
    rejected: 1,
    missed: 0,
    cancelled: 1,
    lostCentavos: 0,
    prepMedianMinutes: 15,
    prepP90Minutes: 20,
    ratingAverage: null,
    ratings: 0,
  };

  it("nets earnings with adjustments and works out the average order and acceptance", () => {
    expect(figuresOf(money, outcomes)).toMatchObject({
      netCentavos: 23_000,
      averageOrderCentavos: 10_000,
      acceptanceBps: 7_500,
    });
  });

  it("leaves the average and acceptance empty when nothing happened", () => {
    expect(
      figuresOf({ ...money, orders: 0 }, { ...outcomes, accepted: 0, rejected: 0, missed: 0 }),
    ).toMatchObject({ averageOrderCentavos: null, acceptanceBps: null });
  });
});

describe("fillSeries", () => {
  it("gives every day a bar, zero where nothing sold", () => {
    const period = salesPeriod({ period: "7d" }, NOW);
    const filled = fillSeries(
      [{ start: at("2026-12-23T00:00:00"), grossCentavos: 500, orders: 1 }],
      period,
    );
    expect(filled).toHaveLength(7);
    expect(filled.map((b) => b.grossCentavos)).toEqual([0, 0, 500, 0, 0, 0, 0]);
  });
});

describe("OwnerSalesService", () => {
  let query: InMemoryOwnerSalesQuery;
  let service: OwnerSalesService;

  beforeEach(() => {
    query = new InMemoryOwnerSalesQuery();
    query.stores.set(LOLA, "Lutong Bahay ni Lola Ising");
    query.stores.set(MANGGA, "Mangga ng Zambales");
    query.stores.set(OTHER, "Someone else's store");
    service = new OwnerSalesService({
      query,
      authz: new AuthorizationService(),
      clock: new FakeClock(NOW),
    });
  });

  it("totals the owner's delivered orders across their stores, with net from the ledger", async () => {
    query.sales.push(
      order({ merchantId: LOLA }),
      order({
        merchantId: MANGGA,
        subtotalCentavos: 10_000,
        commissionCentavos: 0,
        earnedCentavos: 10_000,
        method: "gcash",
      }),
      order({ merchantId: OTHER }),
    );
    query.adjustments.push({
      merchantId: LOLA,
      amountCentavos: -500,
      at: at("2026-12-25T09:00:00"),
    });

    const sales = await service.sales(owner, { period: "7d" });

    expect(sales.ok && sales.value.current).toMatchObject({
      money: {
        grossCentavos: 30_000,
        orders: 2,
        commissionCentavos: 4_000,
        earnedCentavos: 26_000,
      },
      netCentavos: 25_500,
      averageOrderCentavos: 15_000,
    });
    expect(sales.ok && sales.value.payments.map((p) => p.method)).toEqual(["cod", "gcash"]);
    expect(sales.ok && sales.value.byStore.map((s) => s.name)).toEqual([
      "Lutong Bahay ni Lola Ising",
      "Mangga ng Zambales",
    ]);
    expect(sales.ok && sales.value.stores.map((s) => s.merchantId)).toEqual([LOLA, MANGGA]);
  });

  it("compares with the period before and counts missed and rejected orders as lost", async () => {
    query.sales.push(
      order({
        merchantId: LOLA,
        placedAt: at("2026-12-16T12:00:00"),
        deliveredAt: at("2026-12-16T12:40:00"),
      }),
      order({
        merchantId: LOLA,
        status: "cancelled",
        cancelReason: "merchant_timeout",
        acceptedAt: undefined,
        readyAt: undefined,
        deliveredAt: undefined,
      }),
      order({
        merchantId: LOLA,
        status: "rejected",
        rejectReason: "Too busy right now",
        subtotalCentavos: 5_000,
        acceptedAt: undefined,
        readyAt: undefined,
        deliveredAt: undefined,
      }),
    );

    const sales = await service.sales(owner, { period: "7d", store: LOLA });

    expect(sales.ok && sales.value.previous.money.orders).toBe(1);
    expect(sales.ok && sales.value.current.outcomes).toMatchObject({
      placed: 2,
      missed: 1,
      rejected: 1,
      lostCentavos: 25_000,
    });
    expect(sales.ok && sales.value.current.acceptanceBps).toBe(0);
    expect(sales.ok && sales.value.lost.map((l) => [l.reason, l.detail])).toEqual([
      ["missed", null],
      ["rejected", "Too busy right now"],
    ]);
    expect(sales.ok && sales.value.byStore).toEqual([]);
  });

  it("lists orders newest first and says when there are more than the page shows", async () => {
    for (let i = 0; i < PAGE_ROWS + 1; i += 1)
      query.sales.push(
        order({
          merchantId: LOLA,
          placedAt: new Date(at("2026-12-26T08:00:00").getTime() + i * 60_000),
        }),
      );

    const sales = await service.sales(owner, { period: "7d" });

    expect(sales.ok && sales.value.orders).toHaveLength(PAGE_ROWS);
    expect(sales.ok && sales.value.ordersTruncated).toBe(true);
    expect(sales.ok && sales.value.orders[0]?.placedAt).toEqual(
      new Date(at("2026-12-26T08:00:00").getTime() + PAGE_ROWS * 60_000),
    );
  });

  it("shows best sellers, busiest hours and a bar for every day", async () => {
    query.sales.push(
      order({
        merchantId: LOLA,
        items: [{ name: "Halo-halo", quantity: 5, lineCentavos: 42_500 }],
      }),
      order({ merchantId: LOLA }),
    );

    const sales = await service.sales(owner, { period: "7d" });

    expect(sales.ok && sales.value.items.map((i) => [i.name, i.quantity])).toEqual([
      ["Halo-halo", 5],
      ["Tapsilog", 2],
    ]);
    // Saturday 26 Dec, 12 noon in Manila.
    expect(sales.ok && sales.value.hours).toEqual([{ weekday: 5, hour: 12, orders: 2 }]);
    expect(sales.ok && sales.value.series).toHaveLength(7);
  });

  it("refuses a store the owner does not own", async () => {
    const sales = await service.sales(owner, { period: "7d", store: OTHER });

    expect(!sales.ok && sales.error.code).toBe("FORBIDDEN");
  });

  it("is for owners only: branch staff, admins and customers are refused", async () => {
    const staff = sessionUser("staff", [{ role: "merchant_staff", merchantId: LOLA }]);
    const admin = sessionUser("admin", [{ role: "admin" }]);
    const customer = sessionUser("carmen", [{ role: "customer" }], "aal1");

    const refused = await Promise.all(
      [staff, admin, customer].map((user) => service.sales(user, { period: "7d" })),
    );

    expect(refused.map((r) => !r.ok && r.error.code)).toEqual([
      "FORBIDDEN",
      "FORBIDDEN",
      "FORBIDDEN",
    ]);
    expect(!refused[0]?.ok && refused[0]?.error.message).toBe("Only store owners see sales.");
  });

  it("refuses someone signed out, or an owner without their second factor", async () => {
    const unverified = sessionUser("owner", [{ role: "merchant_owner", merchantId: LOLA }], "aal1");

    const signedOut = await service.sales(null, { period: "7d" });
    const noTotp = await service.sales(unverified, { period: "7d" });

    expect(!signedOut.ok && signedOut.error.code).toBe("UNAUTHORIZED");
    expect(!noTotp.ok && noTotp.error.message).toBe("Verify your authenticator code first.");
  });

  it("exports the period's orders without customer details", async () => {
    query.sales.push(order({ merchantId: LOLA, code: "KG-ABC123" }));

    const csv = await service.exportCsv(owner, { period: "7d" });
    const refused = await service.exportCsv(owner, { period: "7d", store: OTHER });

    expect(csv.ok && csv.value.filename).toBe("klikgo-sales-2026-12-21-to-2026-12-27.csv");
    expect(csv.ok && csv.value.body).toContain('"KG-ABC123","Lutong Bahay ni Lola Ising"');
    expect(csv.ok && csv.value.body).toContain("200.00,40.00,160.00");
    expect(!refused.ok && refused.error.code).toBe("FORBIDDEN");
  });
});

describe("salesCsvOf", () => {
  it("leaves commission and earnings blank until an order is delivered", () => {
    const period = salesPeriod({ period: "today" }, NOW);
    const csv = salesCsvOf(
      [
        {
          orderId: "o1",
          code: "KG-NEW001",
          storeName: "Mangga ng Zambales",
          placedAt: NOW,
          deliveredAt: null,
          status: "placed",
          items: 1,
          method: "gcash",
          subtotalCentavos: 9_900,
          commissionCentavos: null,
          earnedCentavos: null,
        },
      ],
      period,
    );
    expect(csv.body.trim().split("\n").at(-1)).toBe(
      '"KG-NEW001","Mangga ng Zambales","Dec 27, 2026, 8:00 PM",,"placed",1,"gcash",99.00,,',
    );
  });
});
