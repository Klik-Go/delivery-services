import { describe, expect, it } from "vitest";
import { AuthorizationService } from "../auth/authorization-service";
import { ConsoleAccess } from "../ops/console-access";
import { InMemoryRateLimiter } from "../testing/auth-fakes";
import { FakeClock } from "../testing/fake-clock";
import { MemoryLogger } from "../testing/memory-logger";
import { MemoryAuditLog, OpsState } from "../testing/ops-fakes";
import { sessionUser } from "../testing/session-users";
import { FakeSupportSheet, InMemorySupportMessages } from "../testing/support-fakes";
import type { ISupportSheet } from "./ports";
import { SUPPORT_SEND_LIMIT, SupportService, firstNameOf } from "./support-service";

const NOW = new Date("2026-12-18T04:00:00Z");

function setup(sheet: ISupportSheet = new FakeSupportSheet()) {
  const clock = new FakeClock(NOW);
  const state = new OpsState(() => clock.now());
  const messages = new InMemorySupportMessages(() => clock.now());
  messages.customers.push(
    { id: "carmen", name: "Carmen Dela Cruz", phone: "+639171234567" },
    { id: "ben", name: null, phone: "+639181234567" },
  );
  messages.orders.push(
    {
      id: "order-1",
      code: "KG-ABC123",
      customerId: "carmen",
      zoneId: "makati",
      storeName: "Lola's Kitchen",
      placedAt: new Date("2026-12-17T04:00:00Z"),
    },
    {
      id: "order-2",
      code: "KG-XYZ789",
      customerId: "ben",
      zoneId: "pampanga",
      storeName: null,
      placedAt: new Date("2026-12-16T04:00:00Z"),
    },
  );
  const logger = new MemoryLogger();
  const service = new SupportService({
    messages,
    sheet,
    access: new ConsoleAccess(new AuthorizationService(), new MemoryAuditLog(state)),
    rateLimiter: new InMemoryRateLimiter(),
    clock,
    logger,
  });
  return {
    clock,
    state,
    messages,
    logger,
    service,
    carmen: sessionUser("carmen", [{ role: "customer" }], "aal1"),
    ben: sessionUser("ben", [{ role: "customer" }], "aal1"),
    admin: sessionUser("admin-1", [{ role: "admin" }]),
    coordinator: sessionUser("coord", [{ role: "coordinator", zoneId: "makati" }]),
    rider: sessionUser("rico", [{ role: "rider" }], "aal1"),
  };
}

describe("SupportService: sending from the Get help form", () => {
  it("saves a message about the customer's own order and copies it to the Sheet", async () => {
    const sheet = new FakeSupportSheet();
    const { service, carmen, messages } = setup(sheet);
    const sent = await service.send(carmen, {
      orderId: "order-1",
      topic: "order_problem",
      body: "My order is missing one drink.",
    });
    expect(sent.ok && sent.value).toMatchObject({
      orderCode: "KG-ABC123",
      topic: "order_problem",
      status: "open",
    });
    expect(messages.store[0]).toMatchObject({ zoneId: "makati", sheetCopy: "copied" });
    expect(sheet.rows).toEqual([
      {
        code: messages.store[0]?.code,
        receivedAt: NOW,
        topic: "order_problem",
        orderCode: "KG-ABC123",
        firstName: "Carmen",
        body: "My order is missing one drink.",
      },
    ]);
  });

  it("saves a general message with no order and no zone", async () => {
    const { service, ben, messages } = setup();
    const sent = await service.send(ben, { topic: "account", body: "I can't change my name." });
    expect(sent.ok).toBe(true);
    expect(messages.store[0]).toMatchObject({ orderId: null, zoneId: null });
  });

  it("treats another customer's order as missing", async () => {
    const { service, carmen, messages } = setup();
    const sent = await service.send(carmen, {
      orderId: "order-2",
      topic: "rider",
      body: "The rider was rude to me.",
    });
    expect(!sent.ok && sent.error.code).toBe("NOT_FOUND");
    expect(messages.store).toHaveLength(0);
    const unknown = await service.send(carmen, {
      orderId: "nope",
      topic: "rider",
      body: "The rider was rude to me.",
    });
    expect(!unknown.ok && unknown.error.code).toBe("NOT_FOUND");
  });

  it("needs a signed-in customer", async () => {
    const { service, rider } = setup();
    const anonymous = await service.send(null, { topic: "other", body: "Hello there, help." });
    expect(!anonymous.ok && anonymous.error.code).toBe("UNAUTHORIZED");
    const notCustomer = await service.send(rider, { topic: "other", body: "Hello there, help." });
    expect(!notCustomer.ok && notCustomer.error.code).toBe("FORBIDDEN");
    expect((await service.form(null)).ok).toBe(false);
  });

  it("limits how many messages one customer sends in an hour", async () => {
    const { service, carmen } = setup();
    for (let i = 0; i < SUPPORT_SEND_LIMIT.limit; i += 1) {
      expect(
        (await service.send(carmen, { topic: "other", body: `Message number ${String(i)}` })).ok,
      ).toBe(true);
    }
    const blocked = await service.send(carmen, { topic: "other", body: "One more message" });
    expect(!blocked.ok && blocked.error.code).toBe("RATE_LIMITED");
  });

  it("still saves the message when the Sheet is off or failing", async () => {
    const off = setup(new FakeSupportSheet("off"));
    expect(
      (await off.service.send(off.carmen, { topic: "store", body: "Wrong dish came." })).ok,
    ).toBe(true);
    expect(off.messages.store[0]?.sheetCopy).toBe("off");

    const failing = setup(new FakeSupportSheet("failing"));
    const sent = await failing.service.send(failing.carmen, {
      topic: "store",
      body: "Wrong dish came.",
    });
    expect(sent.ok).toBe(true);
    expect(failing.messages.store[0]?.sheetCopy).toBe("failed");
    expect(failing.logger.lines.at(-1)).toMatchObject({
      level: "warn",
      message: "support.sheet_copy_failed",
    });
  });

  it("treats a Sheet that throws as a failed copy", async () => {
    const throwing: ISupportSheet = { append: () => Promise.reject(new TypeError("fetch failed")) };
    const { service, carmen, messages } = setup(throwing);
    expect((await service.send(carmen, { topic: "other", body: "Hello, need help." })).ok).toBe(
      true,
    );
    expect(messages.store[0]?.sheetCopy).toBe("failed");
  });

  it("shows the form the customer's recent orders and earlier messages, without staff notes", async () => {
    const { service, carmen, admin } = setup();
    const sent = await service.send(carmen, { topic: "other", body: "Do you deliver at 2am?" });
    if (!sent.ok) throw new Error("send failed");
    await service.resolve(admin, sent.value.id, "Told her our hours");
    const form = await service.form(carmen);
    expect(form.ok && form.value.orders.map((order) => order.code)).toEqual(["KG-ABC123"]);
    expect(form.ok && form.value.messages[0]).toMatchObject({ status: "resolved" });
    expect(form.ok && form.value.messages[0]).not.toHaveProperty("resolution");
  });
});

describe("SupportService: the console inbox", () => {
  async function seeded() {
    const world = setup();
    await world.service.send(world.carmen, {
      orderId: "order-1",
      topic: "order_problem",
      body: "Missing one drink here.",
    });
    world.clock.advanceBy(60_000);
    await world.service.send(world.ben, {
      orderId: "order-2",
      topic: "rider",
      body: "Rider never arrived here.",
    });
    world.clock.advanceBy(60_000);
    await world.service.send(world.ben, { topic: "account", body: "Please delete my account." });
    return world;
  }

  it("shows admins every message and coordinators only their zones'", async () => {
    const { service, admin, coordinator } = await seeded();
    const all = await service.inbox(admin, "open");
    expect(all.ok && all.value.map((entry) => entry.orderCode)).toEqual([
      "KG-ABC123",
      "KG-XYZ789",
      null,
    ]);
    expect(all.ok && all.value[0]).toMatchObject({
      customerName: "Carmen Dela Cruz",
      customerPhone: "+639171234567",
      sheetCopy: "copied",
    });
    const mine = await service.inbox(coordinator, "open");
    expect(mine.ok && mine.value.map((entry) => entry.orderCode)).toEqual(["KG-ABC123"]);
  });

  it("keeps customers out of the inbox", async () => {
    const { service, carmen } = await seeded();
    const blocked = await service.inbox(carmen, "open");
    expect(!blocked.ok && blocked.error.code).toBe("FORBIDDEN");
  });

  it("resolves a message once, audited, and moves it to the resolved tab", async () => {
    const { service, coordinator, messages, state } = await seeded();
    const id = messages.store[0]?.id ?? "";
    const resolved = await service.resolve(coordinator, id, "Refunded the drink");
    expect(resolved.ok && resolved.value).toMatchObject({
      status: "resolved",
      resolution: "Refunded the drink",
    });
    expect(state.audit.at(-1)).toMatchObject({
      action: "support.resolve",
      entityType: "support_messages",
      entityId: id,
    });
    const again = await service.resolve(coordinator, id, "Again");
    expect(!again.ok && again.error.code).toBe("CONFLICT");
    const done = await service.inbox(coordinator, "resolved");
    expect(done.ok && done.value.map((entry) => entry.id)).toEqual([id]);
  });

  it("treats another zone's message, or one with no order, as missing for a coordinator", async () => {
    const { service, coordinator, messages } = await seeded();
    const otherZone = await service.resolve(coordinator, messages.store[1]?.id ?? "", "Not mine");
    expect(!otherZone.ok && otherZone.error.code).toBe("NOT_FOUND");
    const noZone = await service.resolve(coordinator, messages.store[2]?.id ?? "", "Not mine");
    expect(!noZone.ok && noZone.error.code).toBe("NOT_FOUND");
    const missing = await service.resolve(coordinator, "nope", "Not mine");
    expect(!missing.ok && missing.error.code).toBe("NOT_FOUND");
  });
});

describe("SupportService: trying the Sheet copy again", () => {
  it("copies a failed message once the Sheet works, audited", async () => {
    const sheet = new FakeSupportSheet("failing");
    const { service, carmen, admin, messages, state } = setup(sheet);
    await service.send(carmen, { topic: "payment_refund", body: "Charged twice for one order." });
    const id = messages.store[0]?.id ?? "";
    sheet.mode = "on";
    const copied = await service.copyAgain(admin, id);
    expect(copied.ok && copied.value.sheetCopy).toBe("copied");
    expect(sheet.rows).toHaveLength(1);
    expect(state.audit.at(-1)).toMatchObject({ action: "support.sheet_copy", entityId: id });
    const twice = await service.copyAgain(admin, id);
    expect(!twice.ok && twice.error.code).toBe("CONFLICT");
  });

  it("says so when the Sheet still isn't set up", async () => {
    const { service, carmen, admin, messages } = setup(new FakeSupportSheet("off"));
    await service.send(carmen, { topic: "other", body: "Hello, need help." });
    const result = await service.copyAgain(admin, messages.store[0]?.id ?? "");
    expect(!result.ok && result.error.code).toBe("CONFLICT");
  });

  it("refuses customers and hides other zones", async () => {
    const { service, carmen, ben, coordinator, messages } = setup(new FakeSupportSheet("failing"));
    await service.send(ben, { orderId: "order-2", topic: "rider", body: "Rider never came." });
    const id = messages.store[0]?.id ?? "";
    expect((await service.copyAgain(carmen, id)).ok).toBe(false);
    const hidden = await service.copyAgain(coordinator, id);
    expect(!hidden.ok && hidden.error.code).toBe("NOT_FOUND");
  });
});

describe("firstNameOf", () => {
  it("keeps only the first word of a profile name", () => {
    expect(firstNameOf("  Carmen  Dela Cruz ")).toBe("Carmen");
    expect(firstNameOf("")).toBeNull();
    expect(firstNameOf(null)).toBeNull();
  });
});
