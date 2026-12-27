import { describe, expect, it } from "vitest";
import { FakeClock } from "../testing/fake-clock";
import { InMemoryTransactions, RecordingStatementRenderer } from "../testing/activity-fakes";
import { sessionUser } from "../testing/session-users";
import type { TransactionRecord } from "./ports";
import { StatementService, statementFileName } from "./statement-service";
import { TransactionService } from "./transaction-service";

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

function setup(): {
  store: InMemoryTransactions;
  renderer: RecordingStatementRenderer;
  statements: StatementService;
  history: TransactionService;
} {
  const store = new InMemoryTransactions();
  const renderer = new RecordingStatementRenderer();
  // 16 Dec 2026, 20:00 in Manila.
  const clock = new FakeClock(new Date("2026-12-16T12:00:00Z"));
  return {
    store,
    renderer,
    statements: new StatementService({ transactions: store, renderer, clock }),
    history: new TransactionService({ transactions: store, clock }),
  };
}

describe("StatementService", () => {
  it("asks a guest to sign in", async () => {
    const { statements, renderer } = setup();
    const result = await statements.download(null, "2026-12");
    expect(result.ok ? null : result.error.code).toBe("UNAUTHORIZED");
    expect(renderer.rendered).toEqual([]);
  });

  it("totals the Manila month exactly as the Transactions screen does", async () => {
    const { store, statements, history, renderer } = setup();
    store.add("ana", tx("1", "2026-12-10T03:00:00Z", { tipCentavos: 2_000 }));
    // 1 Dec 00:30 Manila is still 30 Nov in UTC: it belongs to December.
    store.add("ana", tx("2", "2026-11-30T16:30:00Z", { method: "cod" }));
    store.add("ana", tx("3", "2026-12-11T03:00:00Z", { kind: "refund", amountCentavos: 5_000 }));
    store.add("ana", tx("4", "2026-12-11T03:00:00Z", { kind: "reward", amountCentavos: 4_000 }));
    store.add("ana", tx("5", "2026-12-12T03:00:00Z", { state: "failed" }));
    store.add("ana", tx("6", "2026-12-13T03:00:00Z", { state: "pending" }));
    // 30 Nov 23:59 Manila: November, not December.
    store.add("ana", tx("7", "2026-11-30T15:59:00Z", { amountCentavos: 10_000 }));
    store.add("ben", tx("8", "2026-12-12T03:00:00Z"));

    const file = await statements.download(ana, "2026-12");
    expect(file.ok).toBe(true);
    const statement = renderer.rendered[0];
    const screen = await history.history(ana, "all");
    if (!statement || !screen.ok) throw new Error("expected a statement and a history");

    expect(statement.totals).toEqual(screen.value.months.at(-1));
    expect(statement.totals).toEqual({
      month: "2026-12",
      spentCentavos: 50_000,
      refundedCentavos: 5_000,
      savedCentavos: 4_000,
      tipsCentavos: 2_000,
      orders: 2,
    });
    expect(statement.netCentavos).toBe(45_000);
    // Every movement of the month is listed (pending and failed too, marked), oldest first;
    // other months and other customers are not.
    expect(statement.lines.map((line) => line.id)).toEqual(["2", "1", "3", "4", "5", "6"]);
    expect(statement.periodStart.toISOString()).toBe("2026-11-30T16:00:00.000Z");
    expect(statement.periodEnd.toISOString()).toBe("2026-12-31T16:00:00.000Z");
    expect(statement.generatedAt.toISOString()).toBe("2026-12-16T12:00:00.000Z");
  });

  it("returns the file with a month-named PDF file name", async () => {
    const { store, statements } = setup();
    store.add("ana", tx("1", "2026-10-05T03:00:00Z"));
    const file = await statements.download(ana, "2026-10");
    if (!file.ok) throw new Error("expected a file");
    expect(file.value.fileName).toBe("klikgo-statement-2026-10.pdf");
    expect(file.value.contentType).toBe("application/pdf");
    expect(file.value.bytes.byteLength).toBeGreaterThan(0);
    expect(statementFileName("2026-01")).toBe("klikgo-statement-2026-01.pdf");
  });

  it("gives an empty statement for a quiet month in the window", async () => {
    const { statements, renderer } = setup();
    const file = await statements.download(ana, "2026-07");
    expect(file.ok).toBe(true);
    expect(renderer.rendered[0]?.lines).toEqual([]);
    expect(renderer.rendered[0]?.totals.spentCentavos).toBe(0);
    expect(renderer.rendered[0]?.netCentavos).toBe(0);
  });

  it("refuses months the Transactions screen does not show", async () => {
    const { statements, renderer } = setup();
    for (const month of ["2026-06", "2027-01", "2025-12"]) {
      const result = await statements.download(ana, month);
      expect(result.ok ? null : result.error.code).toBe("VALIDATION_FAILED");
    }
    expect(renderer.rendered).toEqual([]);
  });

  it("only ever reads the signed-in customer's movements", async () => {
    const { store, statements, renderer } = setup();
    store.add("ben", tx("8", "2026-12-12T03:00:00Z"));
    await statements.download(ana, "2026-12");
    expect(renderer.rendered[0]?.lines).toEqual([]);
  });
});
