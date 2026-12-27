import { randomUUID } from "node:crypto";
import { getPrismaClient, Prisma } from "@klikgo/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaOwnerSalesQuery } from "./prisma-owner-sales";

if (process.env.CI && !process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be set in CI for repository tests.");
}
const describeDb = describe.skipIf(!process.env.DATABASE_URL);

/** Seeded customer Liza and rider Rico (supabase/seed.sql). */
const LIZA = "5eed0000-0000-4000-8000-0000000000e3";
const RICO = "5eed0000-0000-4000-8000-000000000201";
const AYALA = { lat: 14.5547, lng: 121.0244 };

/**
 * Phase 15.2: the owner's sales against the real database. Orders and ledger rows can't be
 * deleted (append-only), so the test uses its own paused store and a time window of its own.
 */
describeDb("owner sales (local Supabase)", () => {
  const prisma = getPrismaClient();
  const query = new PrismaOwnerSalesQuery(prisma);
  let store = "";
  let zoneId = "";
  // A window in the past that no other test writes into: 1–2 Jan 2020, Manila.
  const range = { from: new Date("2019-12-31T16:00:00Z"), to: new Date("2020-01-02T16:00:00Z") };
  const at = (offsetHours: number): Date =>
    new Date(range.from.getTime() + offsetHours * 3_600_000);

  async function placed(subtotal: number, when: Date): Promise<string> {
    const [row] = await prisma.$queryRaw<{ id: string }[]>`
      insert into public.orders (customer_id, merchant_id, zone_id, status, payment_method,
                                 subtotal_centavos, delivery_fee_centavos, total_centavos,
                                 address_snapshot, dropoff, placed_at)
      values (${LIZA}::uuid, ${store}::uuid, ${zoneId}::uuid, 'placed', 'cod', ${subtotal}, 3900,
              ${subtotal + 3900}, '{"label":"Home","landmark":"Gate","contact_phone":"+639170000031"}',
              extensions.st_setsrid(extensions.st_makepoint(${AYALA.lng}, ${AYALA.lat}), 4326)::extensions.geography,
              ${when})
      returning id`;
    const id = row?.id ?? "";
    await prisma.$executeRaw`
      insert into public.order_items (order_id, name_snapshot, unit_price_centavos, quantity, line_total_centavos)
      values (${id}::uuid, 'Tapsilog', ${subtotal / 2}, 2, ${subtotal})`;
    return id;
  }

  async function move(
    id: string,
    statuses: string[],
    extra: Prisma.Sql = Prisma.empty,
  ): Promise<void> {
    await prisma.$transaction(async (tx) => {
      for (const status of statuses) {
        await tx.$executeRaw`select set_config('klikgo.actor_role', '', true)`;
        await tx.$executeRaw`
          update public.orders set status = ${status}::public.order_status,
                 rider_id = case when ${status} = 'picked_up' then ${RICO}::uuid else rider_id end,
                 rider_earnings_centavos = case when ${status} = 'picked_up' then 3500 else rider_earnings_centavos end
           where id = ${id}::uuid`;
      }
      if (extra !== Prisma.empty) await tx.$executeRaw`${extra}`;
    });
  }

  /** Books delivery like LedgerService: store 16,000, rider 3,500, Klik Go 4,400 (₱40 commission). */
  async function settle(id: string, when: Date): Promise<void> {
    const txn = randomUUID();
    await prisma.$executeRaw`
      insert into public.ledger_entries (txn_id, account, party_type, party_id, debit_centavos, credit_centavos, order_id, memo, created_at)
      values (${txn}::uuid, 'rider_cash_on_hand', 'rider', ${RICO}::uuid, 23900, 0, ${id}::uuid, 'test', ${when}),
             (${txn}::uuid, 'merchant_payable', 'merchant', ${store}::uuid, 0, 16000, ${id}::uuid, 'test', ${when}),
             (${txn}::uuid, 'rider_payable', 'rider', ${RICO}::uuid, 0, 3500, ${id}::uuid, 'test', ${when}),
             (${txn}::uuid, 'platform_revenue', 'platform', null, 0, 4400, ${id}::uuid, 'test', ${when})`;
  }

  beforeAll(async () => {
    const seeded = await prisma.merchants.findFirstOrThrow({
      where: { slug: "kapet-tinapay" },
      select: { owner_id: true, zone_id: true },
    });
    zoneId = seeded.zone_id;
    const [row] = await prisma.$queryRaw<{ id: string }[]>`
      insert into public.merchants (zone_id, owner_id, name, slug, category, location, status, is_open)
      values (${zoneId}::uuid, ${seeded.owner_id}::uuid, ${`Sales test ${randomUUID().slice(0, 6)}`},
              ${`sales-test-${randomUUID().slice(0, 8)}`}, 'food',
              extensions.st_setsrid(extensions.st_makepoint(${AYALA.lng}, ${AYALA.lat}), 4326)::extensions.geography,
              'pending', false)
      returning id`;
    store = row?.id ?? "";

    // Delivered at 12:40 on 1 Jan (Wednesday), placed at noon; ready 15 minutes after accepting.
    const delivered = await placed(20000, at(12));
    await move(delivered, ["accepted", "preparing", "ready", "picked_up", "delivered"]);
    await prisma.$executeRaw`
      update public.orders set accepted_at = ${at(12.05)}, ready_at = ${at(12.3)}, delivered_at = ${at(12.66)}
       where id = ${delivered}::uuid`;
    await settle(delivered, at(12.66));

    const rejected = await placed(10000, at(13));
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`select set_config('klikgo.actor_role', '', true)`;
      await tx.$executeRaw`update public.orders set status = 'rejected', reject_reason = 'Too busy right now' where id = ${rejected}::uuid`;
    });
    const missed = await placed(6000, at(14));
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`select set_config('klikgo.actor_role', '', true)`;
      await tx.$executeRaw`update public.orders set status = 'cancelled', cancel_reason = 'merchant_timeout' where id = ${missed}::uuid`;
    });

    const adjustment = randomUUID();
    await prisma.$executeRaw`
      insert into public.ledger_entries (txn_id, account, party_type, party_id, debit_centavos, credit_centavos, memo, created_at)
      values (${adjustment}::uuid, 'merchant_payable', 'merchant', ${store}::uuid, 500, 0, 'test charge', ${at(20)}),
             (${adjustment}::uuid, 'manual_adjustments', 'platform', null, 0, 500, 'test charge', ${at(20)})`;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("totals delivered sales, commission and the store's ledger share, and adjustments", async () => {
    expect(await query.money([store], range)).toEqual({
      grossCentavos: 20000,
      orders: 1,
      commissionCentavos: 4000,
      earnedCentavos: 16000,
      adjustmentsCentavos: -500,
      refundsCentavos: 0,
      refunds: 0,
    });
  });

  it("counts accepted, rejected and missed orders, the value lost and the prep time", async () => {
    expect(await query.outcomes([store], range)).toEqual({
      placed: 3,
      accepted: 1,
      rejected: 1,
      missed: 1,
      cancelled: 0,
      lostCentavos: 16000,
      prepMedianMinutes: 15,
      prepP90Minutes: 15,
      ratingAverage: null,
      ratings: 0,
    });
    expect(await query.lost([store], range)).toEqual([
      { reason: "rejected", detail: "Too busy right now", orders: 1, subtotalCentavos: 10000 },
      { reason: "missed", detail: null, orders: 1, subtotalCentavos: 6000 },
    ]);
  });

  it("groups sales by Manila day and hour, payment method and item", async () => {
    expect(await query.series([store], range, "day")).toEqual([
      { start: range.from, grossCentavos: 20000, orders: 1 },
    ]);
    expect(await query.series([store], range, "hour")).toEqual([
      { start: at(12), grossCentavos: 20000, orders: 1 },
    ]);
    expect(await query.hours([store], range)).toEqual([{ weekday: 2, hour: 12, orders: 1 }]);
    expect(await query.payments([store], range)).toEqual([
      { method: "cod", orders: 1, grossCentavos: 20000 },
    ]);
    expect(await query.items([store], range, 10)).toEqual([
      { name: "Tapsilog", quantity: 2, salesCentavos: 20000 },
    ]);
  });

  it("lists orders newest first with commission and earnings only once delivered", async () => {
    const rows = await query.orders([store], range, 10);

    expect(rows.map((r) => [r.status, r.items, r.commissionCentavos, r.earnedCentavos])).toEqual([
      ["cancelled", 2, null, null],
      ["rejected", 2, null, null],
      ["delivered", 2, 4000, 16000],
    ]);
    expect(Object.keys(rows[0] ?? {})).not.toContain("customerId");
  });

  it("splits by store and reads nothing for stores it was not given", async () => {
    const [row] = await query.byStore([store], range);

    expect(row?.money.grossCentavos).toBe(20000);
    expect(row?.outcomes.placed).toBe(3);
    expect(await query.money([randomUUID()], range)).toMatchObject({ grossCentavos: 0, orders: 0 });
    expect(await query.storeNames([])).toEqual([]);
  });
});
