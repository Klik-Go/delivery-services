import { randomUUID } from "node:crypto";
import { manilaMidnight } from "@klikgo/core";
import { getPrismaClient } from "@klikgo/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaConsoleOverview } from "./prisma-console-overview";
import { PrismaOrderRepository } from "./prisma-order-repository";

if (process.env.CI && !process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be set in CI for repository tests.");
}
const describeDb = describe.skipIf(!process.env.DATABASE_URL);

const CARMEN = "5eed0000-0000-4000-8000-0000000000e1";
const KAPE = "5eed0000-0000-4000-8000-000000000102";
const ADMIN = "5eed0000-0000-4000-8000-0000000000a1";
const DAY_MS = 86_400_000;

/** The overview read model against the seeded database; the order it adds is removed after. */
describeDb("console overview query (local Supabase, seed data)", () => {
  const prisma = getPrismaClient();
  const orders = new PrismaOrderRepository(prisma);
  const overview = new PrismaConsoleOverview(prisma);
  let makati: string;
  let sanMarcelino: string;
  const created: string[] = [];

  beforeAll(async () => {
    makati = (await prisma.zones.findUniqueOrThrow({ where: { slug: "makati" } })).id;
    sanMarcelino = (
      await prisma.zones.findUniqueOrThrow({ where: { slug: "san-marcelino-zambales" } })
    ).id;
  });

  afterAll(async () => {
    // Order events are append-only, so the test orders stay (a `pnpm db:reset` clears them);
    // cancelling them keeps them off other tests' live boards.
    for (const orderId of created)
      await orders.changeStatus({
        orderId,
        from: "placed",
        steps: ["cancelled"],
        actor: { id: ADMIN, role: "admin" },
        meta: {},
      });
    await prisma.$disconnect();
  });

  async function placeOrder(): Promise<string> {
    const item = await prisma.menu_items.findFirstOrThrow({
      where: { merchant_id: KAPE, name: "Kapeng Barako" },
    });
    const placed = await orders.create({
      customerId: CARMEN,
      merchantId: KAPE,
      zoneId: makati,
      status: "placed",
      paymentMethod: "cod",
      subtotalCentavos: 12000,
      deliveryFeeCentavos: 3900,
      serviceFeeCentavos: 0,
      smallOrderFeeCentavos: 0,
      discountCentavos: 0,
      tipCentavos: 500,
      totalCentavos: 16400,
      address: { label: "Office", landmark: "Lobby", contactPhone: "+639170000031" },
      dropoff: { lat: 14.5547, lng: 121.0244 },
      scheduledFor: null,
      prepMinutes: 15,
      idempotencyKey: `repo-overview-${randomUUID()}`,
      requestHash: "e".repeat(64),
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
    });
    if (placed.kind !== "created") throw new Error("order not created");
    created.push(placed.id);
    return placed.id;
  }

  function window(now: Date) {
    const todayStart = manilaMidnight(now);
    return { todayStart, weekAgoStart: new Date(todayStart.getTime() - 7 * DAY_MS), now };
  }

  it("counts a new order in its zone's live orders, today's sales and its hour", async () => {
    const before = await overview.snapshot({
      scope: "all",
      ...window(new Date(Date.now() + 60_000)),
    });

    const id = await placeOrder();
    const now = new Date(Date.now() + 60_000);
    const after = await overview.snapshot({ scope: "all", ...window(now) });
    const hour = (now.getUTCHours() + 8) % 24;

    expect(await overview.viewerName(ADMIN)).toBeTruthy();
    expect(after.liveOrders).toBe(before.liveOrders + 1);
    expect(after.today.orders).toBe(before.today.orders + 1);
    // Gross is before tips: subtotal + delivery fee.
    expect(after.today.grossCentavos).toBe(before.today.grossCentavos + 15_900);
    expect(after.today.ordersByHour[hour]).toBe((before.today.ordersByHour[hour] ?? 0) + 1);
    expect(after.recentOrders[0]).toMatchObject({ id, zoneId: makati, status: "placed" });
    expect(after.recentOrders[0]?.merchantName).toBeTruthy();
    const zone = after.zones.find((z) => z.zoneId === makati);
    expect(zone?.liveOrders).toBe(
      (before.zones.find((z) => z.zoneId === makati)?.liveOrders ?? 0) + 1,
    );
  });

  it("keeps another zone's orders out of a coordinator's overview", async () => {
    const id = await placeOrder();

    const elsewhere = await overview.snapshot({
      scope: [sanMarcelino],
      ...window(new Date(Date.now() + 60_000)),
    });
    const none = await overview.snapshot({
      scope: [],
      ...window(new Date(Date.now() + 60_000)),
    });

    expect(elsewhere.recentOrders.map((o) => o.id)).not.toContain(id);
    expect(elsewhere.zones.every((z) => z.zoneId === sanMarcelino)).toBe(true);
    expect(none).toMatchObject({ liveOrders: 0, ridersActive: 0, merchantsOpen: 0, zones: [] });
    expect(none.today.orders).toBe(0);
  });
});
