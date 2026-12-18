import {
  AuthorizationService,
  ConsoleAccess,
  SupportService,
  type SessionUser,
} from "@klikgo/core";
import {
  FakeClock,
  FakeSupportSheet,
  InMemoryRateLimiter,
  InMemorySupportMessages,
  MemoryAuditLog,
  MemoryLogger,
  OpsState,
  sessionUser,
} from "@klikgo/core/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

const ORDER = "6f0c1d2e-3a4b-4c5d-8e6f-7a8b9c0d1e2f";
const customer = sessionUser("cust-1", [{ role: "customer" }], "aal1");
const admin = sessionUser("admin-1", [{ role: "admin" }]);

const state: { user: SessionUser | null; container: unknown } = { user: null, container: null };

vi.mock("@/server/auth/session", () => ({ getSessionUser: () => Promise.resolve(state.user) }));
vi.mock("@/server/container", () => ({ getContainer: () => state.container }));

const { GET, POST } = await import("./route");
const { GET: INBOX } = await import("../../admin/support/route");
const { POST: RESOLVE } = await import("../../admin/support/[messageId]/resolve/route");
const { POST: COPY_AGAIN } = await import("../../admin/support/[messageId]/copy-again/route");

function world(sheet = new FakeSupportSheet()): void {
  const clock = new FakeClock(new Date("2026-12-18T04:00:00Z"));
  const messages = new InMemorySupportMessages(() => clock.now());
  messages.customers.push({ id: customer.id, name: "Carmen Dela Cruz", phone: "+639171234567" });
  messages.orders.push({
    id: ORDER,
    code: "KG-ABC123",
    customerId: customer.id,
    zoneId: "zone-1",
    storeName: "Lola's Kitchen",
    placedAt: new Date("2026-12-17T04:00:00Z"),
  });
  const logger = new MemoryLogger();
  const authz = new AuthorizationService();
  state.container = {
    logger,
    authz,
    support: new SupportService({
      messages,
      sheet,
      access: new ConsoleAccess(authz, new MemoryAuditLog(new OpsState(() => clock.now()))),
      rateLimiter: new InMemoryRateLimiter(),
      clock,
      logger,
    }),
  };
}

const json = (body: unknown): RequestInit => ({
  method: "POST",
  body: JSON.stringify(body),
  headers: { "content-type": "application/json" },
});

interface Envelope {
  data: unknown;
  error: { code: string } | null;
}

async function read(response: Response): Promise<Envelope> {
  return (await response.json()) as Envelope;
}

describe("support message routes", () => {
  beforeEach(() => {
    state.user = customer;
  });

  it("sends a message about an order, then shows it to the customer and in the console", async () => {
    world();
    const sent = await POST(
      new Request(
        "http://localhost/api/support/messages",
        json({ orderId: ORDER, topic: "order_problem", body: "My order is missing a drink." }),
      ),
    );
    expect(sent.status).toBe(201);
    const message = (await read(sent)).data as { id: string; code: string; orderCode: string };
    expect(message.orderCode).toBe("KG-ABC123");

    const form = await read(await GET(new Request("http://localhost/api/support/messages")));
    expect(form.data).toMatchObject({
      orders: [{ id: ORDER, code: "KG-ABC123" }],
      messages: [{ code: message.code }],
    });

    state.user = admin;
    const inbox = await read(await INBOX(new Request("http://localhost/api/admin/support")));
    expect(inbox.data).toMatchObject([
      { code: message.code, customerPhone: "+639171234567", sheetCopy: "copied" },
    ]);

    const params = { params: Promise.resolve({ messageId: message.id }) };
    const again = await COPY_AGAIN(
      new Request(`http://localhost/api/admin/support/${message.id}/copy-again`, json({})),
      params,
    );
    expect((await read(again)).error?.code).toBe("CONFLICT");

    const resolved = await RESOLVE(
      new Request(
        `http://localhost/api/admin/support/${message.id}/resolve`,
        json({ resolution: "Called her, refunded the drink" }),
      ),
      params,
    );
    expect(resolved.status).toBe(200);
    const done = await read(
      await INBOX(new Request("http://localhost/api/admin/support?status=resolved")),
    );
    expect(done.data).toMatchObject([{ code: message.code, status: "resolved" }]);
  });

  it("rejects a short message, an unknown topic, a bad list and a bad id", async () => {
    world();
    const short = await POST(
      new Request("http://localhost/api/support/messages", json({ topic: "other", body: "hi" })),
    );
    expect(short.status).toBe(400);
    const topic = await POST(
      new Request(
        "http://localhost/api/support/messages",
        json({ topic: "jokes", body: "A long enough message" }),
      ),
    );
    expect(topic.status).toBe(400);

    state.user = admin;
    const list = await INBOX(new Request("http://localhost/api/admin/support?status=everything"));
    expect(list.status).toBe(400);
    const badId = await RESOLVE(
      new Request("http://localhost/api/admin/support/nope/resolve", json({ resolution: "Done" })),
      { params: Promise.resolve({ messageId: "nope" }) },
    );
    expect(badId.status).toBe(400);
  });

  it("asks a signed-out visitor to sign in, and keeps customers out of the console", async () => {
    world();
    state.user = null;
    const form = await GET(new Request("http://localhost/api/support/messages"));
    expect(form.status).toBe(401);
    state.user = customer;
    const inbox = await INBOX(new Request("http://localhost/api/admin/support"));
    expect(inbox.status).toBe(403);
  });
});
