import { randomUUID } from "node:crypto";
import type { NewOrder } from "@klikgo/core";
import { getPrismaClient } from "@klikgo/db";
import { afterAll, describe, expect, it } from "vitest";
import { PrismaInboxRepository, PrismaTransactionRepository } from "./prisma-activity-repositories";
import { PrismaOrderRepository } from "./prisma-order-repository";

if (process.env.CI && !process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be set in CI for repository tests.");
}
const describeDb = describe.skipIf(!process.env.DATABASE_URL);

const CARMEN = "5eed0000-0000-4000-8000-0000000000e1";
const DIEGO = "5eed0000-0000-4000-8000-0000000000e2";
const KAPE = "5eed0000-0000-4000-8000-000000000102";

/** The customer's inbox and transactions against the seeded local database. */
describeDb("inbox and transaction repositories (local Supabase, seed data)", () => {
  const prisma = getPrismaClient();
  const inbox = new PrismaInboxRepository(prisma);
  const transactions = new PrismaTransactionRepository(prisma);
  const marker = `inbox-test-${randomUUID()}`;

  afterAll(async () => {
    await prisma.notifications.deleteMany({ where: { error: marker } });
    await prisma.$disconnect();
  });

  async function message(userId: string, minutesAgo: number): Promise<string> {
    const row = await prisma.notifications.create({
      data: {
        user_id: userId,
        channel: "in_app",
        template: "order_picked_up",
        payload: { code: "KG-TEST01", store: "Kape't Tinapay", orderId: "x" },
        status: "sent",
        // Tags the rows this test made, so only they are cleaned up.
        error: marker,
        created_at: new Date(Date.now() + 3_600_000 - minutesAgo * 60_000),
      },
      select: { id: true },
    });
    return row.id;
  }

  it("lists only the person's own in-app messages, newest first, and marks them read", async () => {
    const older = await message(CARMEN, 2);
    const newer = await message(CARMEN, 1);
    const diegos = await message(DIEGO, 1);

    const mine = await inbox.list(CARMEN, null, 2);
    expect(mine.map((m) => m.id)).toEqual([newer, older]);
    expect(mine[0]).toMatchObject({ template: "order_picked_up", readAt: null });
    expect((await inbox.list(CARMEN, mine[0]?.createdAt ?? null, 1)).map((m) => m.id)).toEqual([
      older,
    ]);

    const before = await inbox.unreadCount(CARMEN);
    expect(await inbox.markRead(CARMEN, [older, diegos], new Date())).toBe(1);
    expect(await inbox.unreadCount(CARMEN)).toBe(before - 1);
    expect(await inbox.markRead(CARMEN, "all", new Date())).toBeGreaterThanOrEqual(1);
    expect(await inbox.unreadCount(CARMEN)).toBe(0);
    expect((await inbox.list(DIEGO, null, 50)).find((m) => m.id === diegos)?.readAt).toBeNull();
  });

  it("reads a placed order's payment, tip included, for its customer only", async () => {
    const zone = await prisma.merchants.findUniqueOrThrow({
      where: { id: KAPE },
      select: { zone_id: true },
    });
    const item = await prisma.menu_items.findFirstOrThrow({
      where: { merchant_id: KAPE, name: "Kapeng Barako" },
    });
    const order: NewOrder = {
      customerId: CARMEN,
      merchantId: KAPE,
      zoneId: zone.zone_id,
      status: "placed",
      paymentMethod: "cod",
      subtotalCentavos: 6000,
      deliveryFeeCentavos: 3900,
      serviceFeeCentavos: 0,
      smallOrderFeeCentavos: 2000,
      discountCentavos: 0,
      tipCentavos: 2000,
      totalCentavos: 13900,
      address: { label: "Office", landmark: "Blue tower lobby", contactPhone: "+639170000031" },
      dropoff: { lat: 14.5547, lng: 121.0244 },
      scheduledFor: null,
      prepMinutes: 15,
      idempotencyKey: `activity-test-${randomUUID()}`,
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
    const created = await new PrismaOrderRepository(prisma).create(order);
    if (created.kind !== "created") throw new Error("expected a new order");

    const since = new Date(Date.now() - 60_000);
    const carmens = await transactions.since(CARMEN, since);
    expect(carmens.find((t) => t.orderId === created.id)).toMatchObject({
      kind: "payment",
      orderCode: created.code,
      storeName: "Kape't Tinapay",
      method: "cod",
      amountCentavos: 13900,
      tipCentavos: 2000,
      state: "pending",
    });
    const diegos = await transactions.since(DIEGO, since);
    expect(diegos.some((t) => t.orderId === created.id)).toBe(false);
  });
});
