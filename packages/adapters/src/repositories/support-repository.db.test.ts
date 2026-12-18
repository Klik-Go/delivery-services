import { randomUUID } from "node:crypto";
import type { NewOrder } from "@klikgo/core";
import { getPrismaClient } from "@klikgo/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaOrderRepository } from "./prisma-order-repository";
import { PrismaSupportRepository } from "./prisma-support-repository";

if (process.env.CI && !process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be set in CI for repository tests.");
}
const describeDb = describe.skipIf(!process.env.DATABASE_URL);

const CARMEN = "5eed0000-0000-4000-8000-0000000000e1";
const DIEGO = "5eed0000-0000-4000-8000-0000000000e2";
const KAPE = "5eed0000-0000-4000-8000-000000000102";
const ADMIN = "5eed0000-0000-4000-8000-0000000000a1";

/** Support messages against the seeded local database. */
describeDb("support repository (local Supabase, seed data)", () => {
  const prisma = getPrismaClient();
  const support = new PrismaSupportRepository(prisma);
  let orderId = "";
  let orderCode = "";
  let zoneId = "";
  const created: string[] = [];

  beforeAll(async () => {
    const merchant = await prisma.merchants.findUniqueOrThrow({
      where: { id: KAPE },
      select: { zone_id: true },
    });
    zoneId = merchant.zone_id;
    const item = await prisma.menu_items.findFirstOrThrow({
      where: { merchant_id: KAPE, name: "Kapeng Barako" },
    });
    const order: NewOrder = {
      customerId: CARMEN,
      merchantId: KAPE,
      zoneId,
      status: "placed",
      paymentMethod: "cod",
      subtotalCentavos: 6000,
      deliveryFeeCentavos: 3900,
      serviceFeeCentavos: 0,
      smallOrderFeeCentavos: 0,
      discountCentavos: 0,
      tipCentavos: 0,
      totalCentavos: 9900,
      address: { label: "Office", landmark: "Blue tower lobby", contactPhone: "+639170000077" },
      dropoff: { lat: 14.5547, lng: 121.0244 },
      scheduledFor: null,
      prepMinutes: 15,
      idempotencyKey: `support-test-${randomUUID()}`,
      requestHash: "d".repeat(64),
      lines: [
        {
          menuItemId: item.id,
          name: "Kapeng Barako",
          basePriceCentavos: 6000,
          modifiersUnitCentavos: 0,
          quantity: 1,
          modifiers: [],
          lineTotalCentavos: 6000,
        },
      ],
      promo: null,
    };
    const result = await new PrismaOrderRepository(prisma).create(order);
    if (result.kind !== "created") throw new Error("expected a new order");
    orderId = result.id;
    orderCode = result.code;
  });

  afterAll(async () => {
    if (created.length > 0) {
      await prisma.$executeRaw`delete from public.support_messages where id = any(${created}::uuid[])`;
    }
    if (orderId) {
      await prisma.$transaction([
        prisma.$executeRaw`select set_config('klikgo.actor_role', 'admin', true)`,
        prisma.$executeRaw`
          update public.orders set status = 'cancelled', cancel_reason = 'Test',
                 cancelled_by_role = 'admin'
           where id = ${orderId}::uuid and status not in ('delivered', 'cancelled')`,
      ]);
    }
    await prisma.$disconnect();
  });

  it("reads whose an order is and lists the customer's newest orders", async () => {
    expect(await support.orderFacts(orderId)).toEqual({
      id: orderId,
      code: orderCode,
      customerId: CARMEN,
      zoneId,
    });
    expect(await support.orderFacts(randomUUID())).toBeNull();
    const recent = await support.recentOrders(CARMEN, 3);
    expect(recent[0]).toMatchObject({ id: orderId, code: orderCode, storeName: "Kape't Tinapay" });
    expect(recent.length).toBeLessThanOrEqual(3);
  });

  it("saves a message with a reference, the customer and the order", async () => {
    const saved = await support.create({
      customerId: CARMEN,
      orderId,
      zoneId,
      topic: "order_problem",
      body: "My coffee was cold when it came.",
    });
    created.push(saved.id);
    expect(saved).toMatchObject({
      customerId: CARMEN,
      orderId,
      orderCode,
      zoneId,
      topic: "order_problem",
      status: "open",
      sheetCopy: "off",
      resolvedAt: null,
    });
    expect(saved.code).toMatch(/^SUP-[A-Z2-9]{6}$/);
    expect(saved.customerPhone).toMatch(/^\+63/);

    const general = await support.create({
      customerId: DIEGO,
      orderId: null,
      zoneId: null,
      topic: "account",
      body: "How do I change my number?",
    });
    created.push(general.id);
    expect(general).toMatchObject({ orderId: null, orderCode: null, zoneId: null });
    expect(general.code).not.toBe(saved.code);

    expect((await support.mine(CARMEN, 5)).map((record) => record.id)).toContain(saved.id);
    expect((await support.mine(CARMEN, 5)).map((record) => record.id)).not.toContain(general.id);
  });

  it("keeps the inbox to the zones asked for and resolves a message once", async () => {
    const [mine] = created;
    if (!mine) throw new Error("expected a saved message");
    const inZone = await support.inbox([zoneId], "open", 200);
    expect(inZone.map((record) => record.id)).toContain(mine);
    expect(inZone.every((record) => record.zoneId === zoneId)).toBe(true);
    expect((await support.inbox([randomUUID()], "open", 200)).map((r) => r.id)).not.toContain(mine);
    const all = await support.inbox("all", "open", 200);
    expect(all.map((record) => record.id)).toEqual(expect.arrayContaining(created));

    const at = new Date();
    expect(await support.resolve(mine, ADMIN, "Sent a voucher", at)).toBe(true);
    expect(await support.resolve(mine, ADMIN, "Again", at)).toBe(false);
    expect(await support.message(mine)).toMatchObject({
      status: "resolved",
      resolution: "Sent a voucher",
    });
    expect((await support.inbox("all", "resolved", 200)).map((r) => r.id)).toContain(mine);
  });

  it("records how the Sheet copy went", async () => {
    const [, general] = created;
    if (!general) throw new Error("expected a saved message");
    await support.setSheetCopy(general, "failed", new Date());
    expect((await support.message(general))?.sheetCopy).toBe("failed");
    await support.setSheetCopy(general, "copied", new Date());
    expect((await support.message(general))?.sheetCopy).toBe("copied");
  });
});
