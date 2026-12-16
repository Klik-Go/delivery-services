import { describe, expect, it } from "vitest";
import { FakeClock } from "../testing/fake-clock";
import { InMemoryTransactions } from "../testing/activity-fakes";
import { sessionUser } from "../testing/session-users";
import type { TransactionRecord } from "./ports";
import { TransactionService, manilaMonth, startOfManilaMonth } from "./transaction-service";

const ana = sessionUser("ana", [{ role: "customer" }]);

function tx(id: string, at: string, extra: Partial<TransactionRecord> = {}): TransactionRecord {
  return {
    id,
    kind: "payment",
    orderId: `order-${id}`,
    orderCode: `KG-${id}`,
    storeName: "Kape't Tinapay",
    method: "gcash",
    amountCentavos: 25_000,
    tipCentavos: 0,
    state: "done",
    at: new Date(at),
    ...extra,
  };
}

function setup(): { store: InMemoryTransactions; service: TransactionService } {
  const store = new InMemoryTransactions();
  // 16 Dec 2026, 20:00 in Manila.
  const clock = new FakeClock(new Date("2026-12-16T12:00:00Z"));
  return { store, service: new TransactionService({ transactions: store, clock }) };
}

describe("TransactionService", () => {
  it("asks a guest to sign in", async () => {
    const { service } = setup();
    expect((await service.history(null, "all")).ok).toBe(false);
  });

  it("totals six months in Manila time, with refunds, savings and tips kept apart", async () => {
    const { store, service } = setup();
    store.add("ana", tx("1", "2026-12-10T03:00:00Z", { tipCentavos: 2_000 }));
    // 1 Dec 00:30 Manila is still 30 Nov in UTC: it counts for December.
    store.add("ana", tx("2", "2026-11-30T16:30:00Z"));
    store.add("ana", tx("3", "2026-12-11T03:00:00Z", { kind: "refund", amountCentavos: 5_000 }));
    store.add("ana", tx("4", "2026-12-11T03:00:00Z", { kind: "reward", amountCentavos: 4_000 }));
    store.add("ana", tx("5", "2026-12-12T03:00:00Z", { state: "failed" }));
    store.add("ana", tx("6", "2026-06-15T03:00:00Z"));
    store.add("ana", tx("7", "2026-08-02T03:00:00Z", { amountCentavos: 10_000 }));
    store.add("ben", tx("8", "2026-12-12T03:00:00Z"));

    const history = await service.history(ana, "all");
    if (!history.ok) throw new Error("expected a history");
    const months = history.value.months;
    expect(months.map((m) => m.month)).toEqual([
      "2026-07",
      "2026-08",
      "2026-09",
      "2026-10",
      "2026-11",
      "2026-12",
    ]);
    expect(months.at(-1)).toEqual({
      month: "2026-12",
      spentCentavos: 50_000,
      refundedCentavos: 5_000,
      savedCentavos: 4_000,
      tipsCentavos: 2_000,
      orders: 2,
    });
    expect(months[1]?.spentCentavos).toBe(10_000);
    // June is outside the window the repository is asked for.
    expect(months[0]?.spentCentavos).toBe(0);
    expect(history.value.items.map((item) => item.id)).toEqual(["5", "3", "4", "1", "2", "7"]);
  });

  it("filters the list to payments, refunds, rewards or tips", async () => {
    const { store, service } = setup();
    store.add("ana", tx("1", "2026-12-10T03:00:00Z", { tipCentavos: 2_000 }));
    store.add("ana", tx("2", "2026-12-09T03:00:00Z"));
    store.add("ana", tx("3", "2026-12-08T03:00:00Z", { kind: "refund" }));
    store.add("ana", tx("4", "2026-12-07T03:00:00Z", { kind: "reward" }));

    const ids = async (filter: Parameters<TransactionService["history"]>[1]): Promise<string[]> => {
      const result = await service.history(ana, filter);
      return result.ok ? result.value.items.map((item) => item.id) : [];
    };
    expect(await ids("payments")).toEqual(["1", "2"]);
    expect(await ids("refunds")).toEqual(["3"]);
    expect(await ids("rewards")).toEqual(["4"]);
    expect(await ids("tips")).toEqual(["1"]);
  });

  it("starts months at Manila midnight", () => {
    const now = new Date("2026-03-01T01:00:00Z");
    expect(manilaMonth(now)).toBe("2026-03");
    expect(startOfManilaMonth(now, 0).toISOString()).toBe("2026-02-28T16:00:00.000Z");
    expect(startOfManilaMonth(now, 3).toISOString()).toBe("2025-11-30T16:00:00.000Z");
  });
});
