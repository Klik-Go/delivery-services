import { describe, expect, it } from "vitest";
import { AuthorizationService } from "../auth/authorization-service";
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
} from "../testing";
import { CallService } from "./call-service";
import { CHAT_CLOSE_AFTER_MS, CHAT_NOTIFY_QUIET_MS, ChatService } from "./chat-service";
import type { ChatOrderFacts } from "./ports";

const MINUTE = 60_000;

const customer = sessionUser("cust-1", [{ role: "customer" }], "aal1");
const otherCustomer = sessionUser("cust-2", [{ role: "customer" }], "aal1");
const owner = sessionUser("owner-1", [{ role: "merchant_owner", merchantId: "m-1" }]);
const ownerNoTotp = sessionUser("owner-1", [{ role: "merchant_owner", merchantId: "m-1" }], "aal1");
const otherStore = sessionUser("owner-2", [{ role: "merchant_owner", merchantId: "m-2" }]);
const rider = sessionUser("rider-user-1", [{ role: "rider" }], "aal1");
const otherRider = sessionUser("rider-user-2", [{ role: "rider" }], "aal1");

const ORDER: ChatOrderFacts = {
  orderId: "o-1",
  code: "KG-9BTWYB",
  kind: "store",
  status: "preparing",
  customerId: customer.id,
  merchantId: "m-1",
  merchantName: "Lola's Kitchen",
  zoneId: "z-1",
  itemCount: 3,
  rider: {
    id: "r-1",
    userId: rider.id,
    firstName: "Ella",
    vehicleType: "motorcycle",
    plateNo: "NBC 1234",
  },
  closedAt: null,
};

function chatWorld(facts: Partial<ChatOrderFacts> = {}) {
  const clock = new FakeClock(new Date("2026-12-17T02:00:00Z"));
  const chats = new InMemoryChatRepository(clock);
  chats.addOrder({ ...ORDER, ...facts });
  const notifier = new RecordingMessageNotifier();
  const limiter = new InMemoryRateLimiter();
  const logger = new MemoryLogger();
  const service = new ChatService({
    chats,
    authz: new AuthorizationService(),
    limiter,
    notifier,
    recipients: new InMemoryRecipients({ "m-1": ["owner-1", "staff-1"] }),
    clock,
    logger,
  });
  const directory = new InMemoryCallDirectory();
  directory.byOrder.set("o-1", { customer: "+639171111111", rider: "+639172222222" });
  const bridge = new FakeCallBridge();
  const callLog = new InMemoryCallLog();
  const calls = new CallService({ chats, directory, bridge, log: callLog, limiter, logger });
  return { clock, chats, notifier, service, calls, bridge, callLog, directory, logger };
}

describe("ChatService", () => {
  it("lets the customer message the store and tells the store team without the text", async () => {
    const w = chatWorld();
    const sent = await w.service.send(customer, "o-1", "store", "  Less rice please ");
    expect(sent.ok && sent.value).toMatchObject({
      body: "Less rice please",
      mine: true,
      side: "customer",
    });
    expect(w.notifier.sent.map((m) => [m.userId, m.template])).toEqual([
      ["owner-1", "chat_store_message"],
      ["staff-1", "chat_store_message"],
    ]);
    expect(JSON.stringify(w.notifier.sent)).not.toContain("Less rice");
  });

  it("lets the store team reply and tells the customer", async () => {
    const w = chatWorld();
    await w.service.send(customer, "o-1", "store", "Less rice please");
    const reply = await w.service.send(owner, "o-1", "store", "Noted!");
    expect(reply.ok && reply.value.side).toBe("store");
    expect(w.notifier.sent.at(-1)).toMatchObject({
      userId: customer.id,
      template: "order_chat_store",
      params: { code: "KG-9BTWYB", store: "Lola's Kitchen", orderId: "o-1" },
    });
    const thread = await w.service.thread(customer, "o-1", "store");
    expect(thread.ok && thread.value.messages.map((m) => [m.body, m.mine])).toEqual([
      ["Less rice please", true],
      ["Noted!", false],
    ]);
  });

  it("needs the store team's second sign-in factor, and keeps other stores out", async () => {
    const w = chatWorld();
    for (const user of [ownerNoTotp, otherStore, otherCustomer]) {
      const thread = await w.service.thread(user, "o-1", "store");
      expect(!thread.ok && thread.error.code).toBe("NOT_FOUND");
    }
  });

  it("keeps the store out of the rider chat and the rider out of the store chat", async () => {
    const w = chatWorld();
    const store = await w.service.thread(owner, "o-1", "rider");
    expect(!store.ok && store.error.code).toBe("NOT_FOUND");
    const riderView = await w.service.thread(rider, "o-1", "store");
    expect(!riderView.ok && riderView.error.code).toBe("NOT_FOUND");
  });

  it("connects the customer and the rider, and tells each side", async () => {
    const w = chatWorld();
    await w.service.send(customer, "o-1", "rider", "Please leave it with the guard");
    expect(w.notifier.sent.at(-1)).toMatchObject({
      userId: rider.id,
      template: "chat_rider_message",
    });
    w.clock.advanceBy(CHAT_NOTIFY_QUIET_MS);
    await w.service.send(rider, "o-1", "rider", "Coming down now");
    expect(w.notifier.sent.at(-1)).toMatchObject({
      userId: customer.id,
      template: "order_chat_rider",
    });
    const thread = await w.service.thread(rider, "o-1", "rider");
    expect(thread.ok && thread.value).toMatchObject({
      mySide: "rider",
      counterpart: { side: "customer", name: null },
      canCall: true,
    });
  });

  it("hides a phone number the customer types from the rider, but not from the customer", async () => {
    const w = chatWorld();
    const sent = await w.service.send(customer, "o-1", "rider", "Text me at 0917 123 4567");
    expect(sent.ok && sent.value).toMatchObject({
      body: "Text me at 0917 123 4567",
      mine: true,
      numberHidden: true,
    });
    const riderView = await w.service.thread(rider, "o-1", "rider");
    expect(riderView.ok && riderView.value.messages[0]).toMatchObject({
      body: "Text me at 0917 ••• ••67",
      mine: false,
      numberHidden: true,
    });
    const customerView = await w.service.thread(customer, "o-1", "rider");
    expect(customerView.ok && customerView.value.messages[0]?.body).toBe(
      "Text me at 0917 123 4567",
    );
  });

  it("hides a number the store team types from the customer, chat list included", async () => {
    const w = chatWorld();
    await w.service.send(owner, "o-1", "store", "Call our branch at (045) 123 4567");
    const customerView = await w.service.thread(customer, "o-1", "store");
    expect(customerView.ok && customerView.value.messages[0]?.body).toBe(
      "Call our branch at (045) ••• ••67",
    );
    // The rest of the store team sees the team's own message as typed.
    const staff = sessionUser("staff-1", [{ role: "merchant_staff", merchantId: "m-1" }]);
    const staffView = await w.service.thread(staff, "o-1", "store");
    expect(staffView.ok && staffView.value.messages[0]?.body).toBe(
      "Call our branch at (045) 123 4567",
    );
    const list = await w.service.list(customer);
    expect(list.ok && list.value.entries[0]?.preview).toBe("Call our branch at (045) ••• ••67");
  });

  it("keeps the customer's own number in their chat list preview", async () => {
    const w = chatWorld();
    await w.service.send(customer, "o-1", "store", "My number is 09171234567");
    const list = await w.service.list(customer);
    expect(list.ok && list.value.entries[0]).toMatchObject({
      preview: "My number is 09171234567",
      lastFromMe: true,
    });
  });

  it("leaves ordinary messages as they are", async () => {
    const w = chatWorld();
    await w.service.send(customer, "o-1", "store", "Order KG-9BTWYB, change for ₱1,000 please");
    const storeView = await w.service.thread(owner, "o-1", "store");
    expect(storeView.ok && storeView.value.messages[0]).toMatchObject({
      body: "Order KG-9BTWYB, change for ₱1,000 please",
      numberHidden: false,
    });
  });

  it("shows a new rider only their own conversation after the job changes hands", async () => {
    const w = chatWorld();
    await w.service.send(customer, "o-1", "rider", "For the first rider");
    w.chats.updateOrder("o-1", {
      rider: {
        id: "r-2",
        userId: otherRider.id,
        firstName: "Ben",
        vehicleType: null,
        plateNo: null,
      },
    });
    const second = await w.service.thread(otherRider, "o-1", "rider");
    expect(second.ok && second.value.messages).toEqual([]);
    const gone = await w.service.thread(rider, "o-1", "rider");
    expect(!gone.ok && gone.error.code).toBe("NOT_FOUND");
    const customerView = await w.service.thread(customer, "o-1", "rider");
    expect(customerView.ok && customerView.value.messages).toHaveLength(1);
  });

  it("does not notify again for quick follow-ups from the same side", async () => {
    const w = chatWorld();
    await w.service.send(customer, "o-1", "rider", "Hi");
    w.clock.advanceBy(MINUTE);
    await w.service.send(customer, "o-1", "rider", "Blue gate");
    expect(w.notifier.sent).toHaveLength(1);
    w.clock.advanceBy(CHAT_NOTIFY_QUIET_MS);
    await w.service.send(customer, "o-1", "rider", "Thanks");
    expect(w.notifier.sent).toHaveLength(2);
  });

  it("saves the message even when the alert cannot be sent", async () => {
    const w = chatWorld();
    w.notifier.failNext = true;
    const sent = await w.service.send(rider, "o-1", "rider", "Outside now");
    expect(sent.ok).toBe(true);
    expect(w.chats.messagesStored).toHaveLength(1);
    expect(w.logger.lines.some((entry) => entry.message === "chat.notify_failed")).toBe(true);
  });

  it("has no store chat on a Pabili order and no rider chat before a rider has it", async () => {
    const w = chatWorld({ kind: "pabili", merchantId: null, merchantName: null, rider: null });
    const summary = await w.service.summary(customer, "o-1");
    expect(summary.ok && summary.value.chats).toEqual([]);
    const store = await w.service.send(customer, "o-1", "store", "Hello");
    expect(!store.ok && store.error.code).toBe("NOT_FOUND");
  });

  it("waits for payment before any chat opens", async () => {
    const w = chatWorld({ status: "awaiting_payment", rider: null });
    const summary = await w.service.summary(customer, "o-1");
    expect(summary.ok && summary.value.chats).toEqual([]);
    const sent = await w.service.send(customer, "o-1", "store", "Hello");
    expect(!sent.ok && sent.error.code).toBe("CONFLICT");
  });

  it("stays open for 24 hours after delivery, then turns read-only", async () => {
    const w = chatWorld({ status: "delivered", closedAt: new Date("2026-12-17T01:00:00Z") });
    const open = await w.service.thread(customer, "o-1", "store");
    expect(open.ok && open.value).toMatchObject({
      state: "open",
      closesAt: new Date(new Date("2026-12-17T01:00:00Z").getTime() + CHAT_CLOSE_AFTER_MS),
      canCall: false,
    });
    expect((await w.service.send(customer, "o-1", "store", "Thank you!")).ok).toBe(true);
    w.clock.advanceBy(CHAT_CLOSE_AFTER_MS);
    const closed = await w.service.send(customer, "o-1", "store", "One more thing");
    expect(!closed.ok && closed.error.code).toBe("CONFLICT");
    const thread = await w.service.thread(customer, "o-1", "store");
    expect(thread.ok && thread.value).toMatchObject({ state: "closed", closesAt: null });
    expect(thread.ok && thread.value.messages).toHaveLength(1);
  });

  it("refuses empty and over-long messages", async () => {
    const w = chatWorld();
    const empty = await w.service.send(customer, "o-1", "store", "   ");
    expect(!empty.ok && empty.error.code).toBe("VALIDATION_FAILED");
    const long = await w.service.send(customer, "o-1", "store", "x".repeat(501));
    expect(!long.ok && long.error.code).toBe("VALIDATION_FAILED");
  });

  it("slows down someone sending too fast", async () => {
    const w = chatWorld();
    for (let i = 0; i < 20; i += 1) await w.service.send(customer, "o-1", "store", `m${i}`);
    const blocked = await w.service.send(customer, "o-1", "store", "again");
    expect(!blocked.ok && blocked.error.code).toBe("RATE_LIMITED");
  });

  it("counts unread messages from the other side until the reader opens the chat", async () => {
    const w = chatWorld();
    await w.service.send(owner, "o-1", "store", "Your food is almost ready");
    w.clock.advanceBy(MINUTE);
    await w.service.send(rider, "o-1", "rider", "On my way");
    const list = await w.service.list(customer);
    expect(list.ok && list.value.unread).toBe(2);
    expect(
      list.ok && list.value.entries.map((e) => [e.channel, e.name, e.unread, e.lastFromMe]),
    ).toEqual([
      ["rider", "Ella", 1, false],
      ["store", "Lola's Kitchen", 1, false],
    ]);
    await w.service.markRead(customer, "o-1", "store");
    expect(await w.service.unread(customer)).toEqual({ ok: true, value: 1 });
    const summary = await w.service.summary(customer, "o-1");
    expect(summary.ok && summary.value.chats.map((c) => [c.channel, c.unread, c.canCall])).toEqual([
      ["store", 0, false],
      ["rider", 1, true],
    ]);
  });

  it("shows the store and the rider only their own chat on the order summary", async () => {
    const w = chatWorld();
    const store = await w.service.summary(owner, "o-1");
    expect(store.ok && store.value.chats.map((c) => c.channel)).toEqual(["store"]);
    const riderSummary = await w.service.summary(rider, "o-1");
    expect(riderSummary.ok && riderSummary.value.chats.map((c) => c.channel)).toEqual(["rider"]);
    const stranger = await w.service.summary(otherCustomer, "o-1");
    expect(!stranger.ok && stranger.error.code).toBe("NOT_FOUND");
  });

  it("asks people to sign in first", async () => {
    const w = chatWorld();
    expect((await w.service.list(null)).ok).toBe(false);
    expect((await w.service.unread(null)).ok).toBe(false);
    expect((await w.service.summary(null, "o-1")).ok).toBe(false);
    expect((await w.service.send(null, "o-1", "store", "x")).ok).toBe(false);
    expect((await w.service.markRead(null, "o-1", "store")).ok).toBe(false);
    const missing = await w.service.summary(customer, "nope");
    expect(!missing.ok && missing.error.code).toBe("NOT_FOUND");
  });

  it("returns only newer messages when asked for those after a time", async () => {
    const w = chatWorld();
    await w.service.send(customer, "o-1", "store", "first");
    const firstAt = w.clock.now();
    w.clock.advanceBy(MINUTE);
    await w.service.send(customer, "o-1", "store", "second");
    const newer = await w.service.thread(customer, "o-1", "store", firstAt);
    expect(newer.ok && newer.value.messages.map((m) => m.body)).toEqual(["second"]);
  });
});

describe("CallService", () => {
  it("rings the customer first and connects them to their rider through the private line", async () => {
    const w = chatWorld();
    const call = await w.calls.request(customer, "o-1", "rider");
    expect(call).toEqual({ ok: true, value: { status: "connecting" } });
    expect(w.bridge.calls).toEqual([
      { orderId: "o-1", from: "+639171111111", to: "+639172222222" },
    ]);
    expect(w.callLog.records).toEqual([
      {
        orderId: "o-1",
        callerId: customer.id,
        callerSide: "customer",
        calleeSide: "rider",
        status: "connecting",
        providerRef: "fake-call-1",
      },
    ]);
  });

  it("lets the rider call the customer", async () => {
    const w = chatWorld();
    expect((await w.calls.request(rider, "o-1", "customer")).ok).toBe(true);
    expect(w.bridge.calls[0]).toMatchObject({ from: "+639172222222", to: "+639171111111" });
  });

  it("refuses anyone else, and the wrong direction", async () => {
    const w = chatWorld();
    for (const [user, to] of [
      [otherCustomer, "rider"],
      [owner, "rider"],
      [otherRider, "customer"],
      [customer, "customer"],
      [rider, "rider"],
    ] as const) {
      const call = await w.calls.request(user, "o-1", to);
      expect(!call.ok && call.error.code).toBe("NOT_FOUND");
    }
    expect((await w.calls.request(null, "o-1", "rider")).ok).toBe(false);
    expect(w.bridge.calls).toEqual([]);
  });

  it("only works while the rider is delivering", async () => {
    const w = chatWorld({ status: "delivered", closedAt: new Date("2026-12-17T01:00:00Z") });
    const call = await w.calls.request(customer, "o-1", "rider");
    expect(!call.ok && call.error.code).toBe("CONFLICT");
  });

  it("says so when private calls are not set up, and records the attempt", async () => {
    const w = chatWorld();
    w.bridge.mode = "unavailable";
    const call = await w.calls.request(customer, "o-1", "rider");
    expect(!call.ok && call.error.code).toBe("UNAVAILABLE");
    expect(w.callLog.records[0]?.status).toBe("unavailable");
  });

  it("records a provider failure without numbers in the log", async () => {
    const w = chatWorld();
    w.bridge.mode = "error";
    const call = await w.calls.request(customer, "o-1", "rider");
    expect(!call.ok && call.error.code).toBe("UNAVAILABLE");
    expect(w.callLog.records[0]?.status).toBe("failed");
    expect(JSON.stringify(w.logger.lines)).not.toContain("+63917");
  });

  it("cannot call without both numbers", async () => {
    const w = chatWorld();
    w.directory.byOrder.set("o-1", { customer: "+639171111111", rider: null });
    const call = await w.calls.request(customer, "o-1", "rider");
    expect(!call.ok && call.error.code).toBe("UNAVAILABLE");
    expect(w.callLog.records[0]?.status).toBe("failed");
  });

  it("limits how often one person asks for calls", async () => {
    const w = chatWorld();
    for (let i = 0; i < 6; i += 1) await w.calls.request(customer, "o-1", "rider");
    const blocked = await w.calls.request(customer, "o-1", "rider");
    expect(!blocked.ok && blocked.error.code).toBe("RATE_LIMITED");
  });
});
