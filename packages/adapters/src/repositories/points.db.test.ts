import { randomUUID } from "node:crypto";
import { AuthorizationService, ConsoleAccess, PointsService, type IAuditLog } from "@klikgo/core";
import { MemoryLogger } from "@klikgo/core/testing";
import { getPrismaClient } from "@klikgo/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaPointsLedger, PrismaPointsSettings } from "./prisma-points";

if (process.env.CI && !process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be set in CI for repository tests.");
}
const describeDb = describe.skipIf(!process.env.DATABASE_URL);

const KAPE = "5eed0000-0000-4000-8000-000000000102";
const RICO = "5eed0000-0000-4000-8000-000000000201";

const NO_AUDIT: IAuditLog = { record: () => Promise.resolve() };

/** Phase 14.10: points recorded for delivered orders and taken back for refunds, in the real DB. */
describeDb("points ledger (local Supabase, seed data)", () => {
  const prisma = getPrismaClient();
  const ledger = new PrismaPointsLedger(prisma);
  const settings = new PrismaPointsSettings(prisma, 0);
  const service = new PointsService({
    ledger,
    reader: ledger,
    settings,
    access: new ConsoleAccess(new AuthorizationService(), NO_AUDIT),
    logger: new MemoryLogger(),
  });
  let zoneId = "";

  async function newCustomer(): Promise<string> {
    const id = randomUUID();
    await prisma.$executeRaw`
      insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data,
                              confirmation_token, recovery_token, email_change_token_new, email_change,
                              created_at, updated_at)
      values (${id}::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
              ${`${id}@points.test`}, '{}', '{"full_name":"Points Tester"}'::jsonb,
              '', '', '', '', now(), now())`;
    return id;
  }

  /** An online order walked to delivered, with its payment of subtotal + ₱39 delivery. */
  async function deliveredOrder(customerId: string, subtotal: number): Promise<string> {
    return prisma.$transaction(async (tx) => {
      const [order] = await tx.$queryRaw<{ id: string }[]>`
        insert into public.orders (customer_id, merchant_id, zone_id, status, payment_method,
                                   subtotal_centavos, delivery_fee_centavos, total_centavos,
                                   address_snapshot, dropoff)
        values (${customerId}::uuid, ${KAPE}::uuid, ${zoneId}::uuid, 'placed', 'gcash', ${subtotal}, 3900,
                ${subtotal + 3900}, '{"label":"Home","landmark":"Gate","contact_phone":"+639170000031"}',
                extensions.st_setsrid(extensions.st_makepoint(121.0244, 14.5547), 4326)::extensions.geography)
        returning id`;
      const id = order?.id ?? "";
      await tx.$executeRaw`
        insert into public.payments (order_id, gateway, intent_id, amount_centavos, status, method, paid_at)
        values (${id}::uuid, 'paymongo', ${`pi_${id}`}, ${subtotal + 3900}, 'paid', 'gcash', now())`;
      for (const status of ["accepted", "preparing", "ready", "picked_up", "delivered"]) {
        await tx.$executeRaw`select set_config('klikgo.actor_role', '', true)`;
        await tx.$executeRaw`
          update public.orders set status = ${status}::public.order_status,
                 rider_id = case when ${status} = 'picked_up' then ${RICO}::uuid else rider_id end
           where id = ${id}::uuid`;
      }
      return id;
    });
  }

  async function refund(orderId: string, amount: number, status = "succeeded"): Promise<string> {
    const [row] = await prisma.$queryRaw<{ id: string }[]>`
      insert into public.refunds (order_id, payment_id, amount_centavos, reason, status)
      select ${orderId}::uuid, p.id, ${amount}, 'Missing item', ${status}::public.refund_status
        from public.payments p where p.order_id = ${orderId}::uuid
      returning id`;
    return row?.id ?? "";
  }

  /** Runs the job until nothing is left (other tests' orders may be waiting too). */
  async function runUntilDone(): Promise<void> {
    for (;;) {
      const run = await service.processDue(200);
      if (run.earned === 0 && run.reversed === 0) return;
    }
  }

  beforeAll(async () => {
    zoneId = (
      await prisma.merchants.findUniqueOrThrow({ where: { id: KAPE }, select: { zone_id: true } })
    ).zone_id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("reads the suggested settings with points not launched", async () => {
    expect(await settings.current()).toEqual({
      launched: false,
      centavosPerPoint: 1000,
      silverPoints: 500,
      goldPoints: 1500,
    });
  });

  it("earns points once per delivered order and marks the order recorded", async () => {
    const customer = await newCustomer();
    const first = await deliveredOrder(customer, 35_000);
    const second = await deliveredOrder(customer, 12_500);
    const due = await ledger.earningsDue(10_000);
    expect(due.filter((d) => d.customerId === customer)).toEqual([
      { orderId: first, customerId: customer, subtotalCentavos: 35_000 },
      { orderId: second, customerId: customer, subtotalCentavos: 12_500 },
    ]);
    await runUntilDone();

    expect(await ledger.balance(customer)).toBe(47);
    const again = await ledger.record({
      customerId: customer,
      orderId: first,
      refundId: null,
      kind: "earn",
      points: 35,
      basisCentavos: 35_000,
    });
    expect(again).toBe(false);
    expect(await ledger.balance(customer)).toBe(47);
    const recorded = await prisma.orders.findMany({
      where: { id: { in: [first, second] } },
      select: { points_recorded_at: true },
    });
    expect(recorded.every((o) => o.points_recorded_at !== null)).toBe(true);
  });

  it("takes points back for successful refunds only, in proportion and at most once", async () => {
    const customer = await newCustomer();
    const order = await deliveredOrder(customer, 31_100); // 31 points, paid ₱350
    await runUntilDone();
    await refund(order, 17_500, "failed");
    const half = await refund(order, 17_500);
    await runUntilDone();
    expect(await ledger.balance(customer)).toBe(15);

    const due = (await ledger.reversalsDue(10_000)).filter((d) => d.orderId === order);
    expect(due).toEqual([]);
    expect(
      await ledger.record({
        customerId: customer,
        orderId: order,
        refundId: half,
        kind: "reverse",
        points: -15,
        basisCentavos: 17_500,
      }),
    ).toBe(false);

    await refund(order, 17_500);
    const rest = (await ledger.reversalsDue(10_000)).filter((d) => d.orderId === order);
    expect(rest).toMatchObject([
      { paidCentavos: 35_000, earnedPoints: 31, reversedPoints: 16, reversedCentavos: 17_500 },
    ]);
    await runUntilDone();
    expect(await ledger.balance(customer)).toBe(0);
  });

  it("counts customers per tier and the orders still waiting for the admin", async () => {
    const silver = await newCustomer();
    const gold = await newCustomer();
    await deliveredOrder(silver, 600_000);
    await deliveredOrder(gold, 2_000_000);
    const before = await ledger.totals({ silverPoints: 500, goldPoints: 1500 });
    expect(before.ordersToRecord).toBeGreaterThanOrEqual(2);
    await runUntilDone();
    const after = await ledger.totals({ silverPoints: 500, goldPoints: 1500 });
    expect(after.ordersToRecord).toBe(0);
    expect(after.silver).toBeGreaterThanOrEqual(before.silver + 1);
    expect(after.gold).toBeGreaterThanOrEqual(before.gold + 1);
    expect(after.points).toBeGreaterThanOrEqual(before.points + 2600);
    expect(after.lastRecordedAt).toBeInstanceOf(Date);
  });
});
