import { randomUUID } from "node:crypto";
import type { NewOrder } from "@klikgo/core";
import { getPrismaClient } from "@klikgo/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  PrismaCallDirectory,
  PrismaCallLog,
  PrismaChatRepository,
} from "./prisma-chat-repositories";
import { PrismaOrderRepository } from "./prisma-order-repository";

if (process.env.CI && !process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be set in CI for repository tests.");
}
const describeDb = describe.skipIf(!process.env.DATABASE_URL);

const CARMEN = "5eed0000-0000-4000-8000-0000000000e1";
const DIEGO = "5eed0000-0000-4000-8000-0000000000e2";
const KAPE = "5eed0000-0000-4000-8000-000000000102";
const KAPE_OWNER = "5eed0000-0000-4000-8000-0000000000b2";
const RICO = "5eed0000-0000-4000-8000-0000000000d1";
const RICO_RIDER = "5eed0000-0000-4000-8000-000000000201";

/** Order chats and private-call records against the seeded local database. */
describeDb("chat and call repositories (local Supabase, seed data)", () => {
  const prisma = getPrismaClient();
  const chats = new PrismaChatRepository(prisma);
  let orderId = "";
  let orderCode = "";

  beforeAll(async () => {
    const merchant = await prisma.merchants.findUniqueOrThrow({
      where: { id: KAPE },
      select: { zone_id: true },
    });
    const item = await prisma.menu_items.findFirstOrThrow({
      where: { merchant_id: KAPE, name: "Kapeng Barako" },
    });
    const order: NewOrder = {
      customerId: CARMEN,
      merchantId: KAPE,
      zoneId: merchant.zone_id,
      status: "placed",
      paymentMethod: "cod",
      subtotalCentavos: 12000,
      deliveryFeeCentavos: 3900,
      serviceFeeCentavos: 0,
      smallOrderFeeCentavos: 0,
      discountCentavos: 0,
      tipCentavos: 0,
      totalCentavos: 15900,
      address: { label: "Office", landmark: "Blue tower lobby", contactPhone: "+639170000077" },
      dropoff: { lat: 14.5547, lng: 121.0244 },
      scheduledFor: null,
      prepMinutes: 15,
      idempotencyKey: `chat-test-${randomUUID()}`,
      requestHash: "c".repeat(64),
      lines: [
        {
          menuItemId: item.id,
          name: "Kapeng Barako",
          basePriceCentavos: 6000,
          modifiersUnitCentavos: 0,
          quantity: 2,
          modifiers: [],
          lineTotalCentavos: 12000,
        },
      ],
      promo: null,
    };
    const created = await new PrismaOrderRepository(prisma).create(order);
    if (created.kind !== "created") throw new Error("expected a new order");
    orderId = created.id;
    orderCode = created.code;
  });

  afterAll(async () => {
    // Leave no rider holding this order: dispatch scenarios run on the same database next, and a
    // rider with an open order is never offered a job. Order events are append-only, so the order
    // is cancelled rather than deleted.
    if (orderId) {
      await prisma.$transaction([
        prisma.$executeRaw`select set_config('klikgo.actor_role', 'admin', true)`,
        prisma.$executeRaw`
          update public.orders set rider_id = null, status = 'cancelled', cancel_reason = 'Test',
                 cancelled_by_role = 'admin'
           where id = ${orderId}::uuid and status not in ('delivered', 'cancelled')`,
      ]);
    }
    await prisma.$disconnect();
  });

  it("reads the order facts a chat needs, with no rider before one is assigned", async () => {
    const facts = await chats.facts(orderId);
    expect(facts).toMatchObject({
      orderId,
      code: orderCode,
      kind: "store",
      status: "placed",
      customerId: CARMEN,
      merchantId: KAPE,
      merchantName: "Kape't Tinapay",
      itemCount: 2,
      rider: null,
      closedAt: null,
    });
    expect(await chats.facts(randomUUID())).toBeNull();
  });

  it("keeps a store conversation in order and counts what the customer has not read", async () => {
    const first = await chats.append({
      orderId,
      channel: "store",
      riderId: null,
      senderId: CARMEN,
      senderSide: "customer",
      body: "Less sugar please",
    });
    const reply = await chats.append({
      orderId,
      channel: "store",
      riderId: null,
      senderId: KAPE_OWNER,
      senderSide: "store",
      body: "Noted!",
    });

    const thread = await chats.messages(orderId, "store", {
      riderId: null,
      after: null,
      limit: 10,
    });
    expect(thread.map((m) => m.id)).toEqual([first.id, reply.id]);
    expect(
      (
        await chats.messages(orderId, "store", { riderId: null, after: first.createdAt, limit: 10 })
      ).map((m) => m.id),
    ).toEqual([reply.id]);
    expect((await chats.latest(orderId, "store", null))?.id).toBe(reply.id);

    expect(await chats.lastRead(orderId, "store", CARMEN)).toBeNull();
    expect(await chats.unreadCount(orderId, "store", CARMEN, "customer", null)).toBe(1);
    await chats.markRead(orderId, "store", CARMEN, reply.createdAt);
    // A late request with an older time never moves the read mark back.
    await chats.markRead(orderId, "store", CARMEN, first.createdAt);
    expect(await chats.lastRead(orderId, "store", CARMEN)).toEqual(reply.createdAt);
    expect(await chats.unreadCount(orderId, "store", CARMEN, "customer", null)).toBe(0);

    const list = await chats.customerConversations(CARMEN, new Date(Date.now() - 3_600_000), 50);
    expect(list.find((c) => c.orderId === orderId && c.channel === "store")).toMatchObject({
      code: orderCode,
      counterpartName: "Kape't Tinapay",
      unread: 0,
      closedAt: null,
      last: { id: reply.id, body: "Noted!" },
    });
    const diegos = await chats.customerConversations(DIEGO, new Date(Date.now() - 3_600_000), 50);
    expect(diegos.some((c) => c.orderId === orderId)).toBe(false);
  });

  it("scopes a rider conversation to the rider on it and names them by first name", async () => {
    await prisma.$executeRaw`update public.orders set rider_id = ${RICO_RIDER}::uuid where id = ${orderId}::uuid`;
    const facts = await chats.facts(orderId);
    expect(facts?.rider).toEqual({
      id: RICO_RIDER,
      userId: RICO,
      firstName: "Rico",
      vehicleType: "motorcycle",
      plateNo: "NAB 1234",
    });

    const fromRider = await chats.append({
      orderId,
      channel: "rider",
      riderId: RICO_RIDER,
      senderId: RICO,
      senderSide: "rider",
      body: "On my way",
    });
    expect(
      (await chats.messages(orderId, "rider", { riderId: RICO_RIDER, after: null, limit: 5 })).map(
        (m) => m.id,
      ),
    ).toEqual([fromRider.id]);
    expect(
      await chats.messages(orderId, "rider", { riderId: randomUUID(), after: null, limit: 5 }),
    ).toEqual([]);
    expect(await chats.unreadCount(orderId, "rider", RICO, "rider", RICO_RIDER)).toBe(0);

    const list = await chats.customerConversations(CARMEN, new Date(Date.now() - 3_600_000), 50);
    expect(list.find((c) => c.orderId === orderId && c.channel === "rider")).toMatchObject({
      counterpartName: "Rico",
      unread: 1,
    });
  });

  it("finds the two numbers for a private call and records the request without them", async () => {
    const numbers = await new PrismaCallDirectory(prisma).numbers(orderId);
    expect(numbers.customer).toBe("+639170000077");
    expect(numbers.rider).toMatch(/639170000021$/);
    expect(await new PrismaCallDirectory(prisma).numbers(randomUUID())).toEqual({
      customer: null,
      rider: null,
    });

    await new PrismaCallLog(prisma).record({
      orderId,
      callerId: CARMEN,
      callerSide: "customer",
      calleeSide: "rider",
      status: "unavailable",
      providerRef: null,
    });
    const rows = await prisma.call_requests.findMany({ where: { order_id: orderId } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      caller_side: "customer",
      callee_side: "rider",
      status: "unavailable",
    });
  });
});
