import { StatementService, type SessionUser } from "@klikgo/core";
import {
  FakeClock,
  InMemoryTransactions,
  MemoryLogger,
  RecordingStatementRenderer,
  sessionUser,
} from "@klikgo/core/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

const ana = sessionUser("ana", [{ role: "customer" }]);

const state: {
  user: SessionUser | null;
  container: unknown;
  renderer: RecordingStatementRenderer;
} = { user: null, container: null, renderer: new RecordingStatementRenderer() };

vi.mock("@/server/auth/session", () => ({ getSessionUser: () => Promise.resolve(state.user) }));
vi.mock("@/server/container", () => ({ getContainer: () => state.container }));

const { GET } = await import("./route");

function world(): void {
  const clock = new FakeClock(new Date("2026-12-16T12:00:00Z"));
  const transactions = new InMemoryTransactions();
  transactions.add("ana", {
    id: "payment:1",
    kind: "payment",
    orderId: "order-1",
    orderCode: "KG-ANA001",
    storeName: "Kape't Tinapay",
    method: "gcash",
    amountCentavos: 23_900,
    tipCentavos: 0,
    state: "done",
    at: new Date("2026-12-10T03:00:00Z"),
  });
  state.renderer = new RecordingStatementRenderer();
  state.container = {
    logger: new MemoryLogger(),
    statements: new StatementService({ transactions, renderer: state.renderer, clock }),
  };
}

async function download(month: string): Promise<Response> {
  return GET(new Request(`http://localhost/api/transactions/statements/${month}`), {
    params: Promise.resolve({ month }),
  });
}

describe("GET /api/transactions/statements/:month", () => {
  beforeEach(() => {
    world();
    state.user = null;
  });

  it("sends the signed-in customer's month as a PDF attachment", async () => {
    state.user = ana;
    const response = await download("2026-12");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("content-disposition")).toBe(
      'attachment; filename="klikgo-statement-2026-12.pdf"',
    );
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(0);
    expect(state.renderer.rendered[0]?.lines.map((line) => line.orderCode)).toEqual(["KG-ANA001"]);
  });

  it("asks a guest to sign in", async () => {
    const response = await download("2026-12");
    expect(response.status).toBe(401);
    expect(state.renderer.rendered).toEqual([]);
  });

  it("refuses a malformed month before reaching the service", async () => {
    state.user = ana;
    const response = await download("2026-13");
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("VALIDATION_FAILED");
    expect(state.renderer.rendered).toEqual([]);
  });

  it("refuses a month that Transactions doesn't show", async () => {
    state.user = ana;
    const response = await download("2026-01");
    expect(response.status).toBe(400);
  });

  it("gives another customer their own, empty statement, never Ana's", async () => {
    state.user = sessionUser("ben", [{ role: "customer" }]);
    const response = await download("2026-12");
    expect(response.status).toBe(200);
    expect(state.renderer.rendered[0]?.lines).toEqual([]);
  });
});
