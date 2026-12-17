import { AuthorizationService, CallService, ChatService, type SessionUser } from "@klikgo/core";
import {
  FakeCallBridge,
  FakeClock,
  InMemoryCallDirectory,
  InMemoryCallLog,
  InMemoryChatRepository,
  InMemoryRateLimiter,
  InMemoryRecipients,
  MemoryLogger,
  RecordingMessageNotifier,
  sessionUser,
} from "@klikgo/core/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

const ORDER = "6f0c1d2e-3a4b-4c5d-8e6f-7a8b9c0d1e2f";
const customer = sessionUser("cust-1", [{ role: "customer" }], "aal1");

const state: { user: SessionUser | null; container: unknown } = { user: null, container: null };

vi.mock("@/server/auth/session", () => ({ getSessionUser: () => Promise.resolve(state.user) }));
vi.mock("@/server/container", () => ({ getContainer: () => state.container }));

const { GET, POST } = await import("./route");
const { POST: READ } = await import("./read/route");
const { GET: SUMMARY } = await import("../route");
const { GET: LIST } = await import("../../../../chats/route");
const { POST: CALL } = await import("../../call/route");

function world(): { bridge: FakeCallBridge } {
  const clock = new FakeClock(new Date("2026-12-17T02:00:00Z"));
  const chats = new InMemoryChatRepository(clock);
  chats.addOrder({
    orderId: ORDER,
    code: "KG-9BTWYB",
    kind: "store",
    status: "picked_up",
    customerId: customer.id,
    merchantId: "m-1",
    merchantName: "Lola's Kitchen",
    zoneId: "z-1",
    itemCount: 2,
    rider: {
      id: "r-1",
      userId: "rider-1",
      firstName: "Ella",
      vehicleType: "motorcycle",
      plateNo: "NBC 1234",
    },
    closedAt: null,
  });
  const limiter = new InMemoryRateLimiter();
  const logger = new MemoryLogger();
  const directory = new InMemoryCallDirectory();
  directory.byOrder.set(ORDER, { customer: "+639171111111", rider: "+639172222222" });
  const bridge = new FakeCallBridge();
  state.container = {
    logger,
    chats: new ChatService({
      chats,
      authz: new AuthorizationService(),
      limiter,
      notifier: new RecordingMessageNotifier(),
      recipients: new InMemoryRecipients({ "m-1": ["owner-1"] }),
      clock,
      logger,
    }),
    calls: new CallService({
      chats,
      directory,
      bridge,
      log: new InMemoryCallLog(),
      limiter,
      logger,
    }),
  };
  return { bridge };
}

const url = (path: string): string => `http://localhost/api/orders/${ORDER}/${path}`;
const params = (channel: string) => ({ params: Promise.resolve({ orderId: ORDER, channel }) });
const json = (body: unknown): RequestInit => ({
  method: "POST",
  body: JSON.stringify(body),
  headers: { "content-type": "application/json" },
});

interface Envelope {
  data: Record<string, unknown> | null;
  error: { code: string } | null;
}

describe("order chat routes", () => {
  beforeEach(() => {
    state.user = customer;
  });

  it("sends a message, shows it in the thread and in the Chats tab, and marks it read", async () => {
    world();
    const sent = await POST(
      new Request(url("chats/store"), json({ body: " Less rice " })),
      params("store"),
    );
    expect(sent.status).toBe(201);
    expect(((await sent.json()) as Envelope).data).toMatchObject({ body: "Less rice", mine: true });

    const thread = (await (
      await GET(new Request(url("chats/store")), params("store"))
    ).json()) as Envelope;
    expect(thread.data).toMatchObject({
      channel: "store",
      state: "open",
      counterpart: { name: "Lola's Kitchen" },
    });

    const newer = await GET(
      new Request(url("chats/store?after=2026-12-17T03:00:00Z")),
      params("store"),
    );
    expect(((await newer.json()) as Envelope).data).toMatchObject({ messages: [] });

    const summary = await SUMMARY(new Request(url("chats")), {
      params: Promise.resolve({ orderId: ORDER }),
    });
    expect(summary.status).toBe(200);

    const list = (await (await LIST(new Request("http://localhost/api/chats"))).json()) as Envelope;
    expect(list.data).toMatchObject({ unread: 0 });

    const read = await READ(
      new Request(url("chats/store/read"), { method: "POST" }),
      params("store"),
    );
    expect(read.status).toBe(200);
  });

  it("rejects an empty message, an unknown chat and a bad time", async () => {
    world();
    const empty = await POST(
      new Request(url("chats/store"), json({ body: "   " })),
      params("store"),
    );
    expect(empty.status).toBe(400);
    const unknown = await GET(new Request(url("chats/support")), params("support"));
    expect(unknown.status).toBe(400);
    const badTime = await GET(new Request(url("chats/store?after=yesterday")), params("store"));
    expect(badTime.status).toBe(400);
  });

  it("asks someone signed out to sign in", async () => {
    world();
    state.user = null;
    const response = await GET(new Request(url("chats/rider")), params("rider"));
    expect(response.status).toBe(401);
  });

  it("starts a private call to the rider and rejects an unknown target", async () => {
    const { bridge } = world();
    const ids = { params: Promise.resolve({ orderId: ORDER }) };
    const started = await CALL(new Request(url("call"), json({ to: "rider" })), ids);
    expect(started.status).toBe(202);
    expect(((await started.json()) as Envelope).data).toEqual({ status: "connecting" });
    expect(bridge.calls).toHaveLength(1);

    const wrong = await CALL(new Request(url("call"), json({ to: "store" })), ids);
    expect(wrong.status).toBe(400);
  });
});
