import { randomUUID } from "node:crypto";
import { adjustmentTxn, manilaMidnight } from "@klikgo/core";
import { getPrismaClient } from "@klikgo/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaConsoleMerchants } from "./prisma-console-merchants";
import { PrismaConsoleOrders } from "./prisma-console-orders";
import { PrismaConsolePayouts } from "./prisma-console-payouts";
import { PrismaConsoleRiders } from "./prisma-console-riders";
import { PrismaConsoleSales } from "./prisma-console-sales";
import { PrismaLedgerAdjustments } from "./prisma-ledger-adjustments";
import { PrismaManualOrderLookup } from "./prisma-manual-order-lookup";
import { PrismaOrderRepository } from "./prisma-order-repository";

if (process.env.CI && !process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be set in CI for repository tests.");
}
const describeDb = describe.skipIf(!process.env.DATABASE_URL);

const CARMEN = "5eed0000-0000-4000-8000-0000000000e1";
const KAPE = "5eed0000-0000-4000-8000-000000000102";
const ADMIN = "5eed0000-0000-4000-8000-0000000000a1";
const RICO = "5eed0000-0000-4000-8000-000000000201";
const REY = "5eed0000-0000-4000-8000-000000000203";
const FIRST_PAGE = { offset: 0, limit: 20 };

/**
 * The console list read models against the seeded database. The order they add is cancelled and
 * the application removed; the draft payout (a random 2019 week) and the adjustments stay, like
 * the ledger, until the next `pnpm db:reset` (payouts are frozen against deletes).
 */
describeDb("console records (local Supabase, seed data)", () => {
  const prisma = getPrismaClient();
  const repo = new PrismaOrderRepository(prisma);
  const orders = new PrismaConsoleOrders(prisma);
  const sales = new PrismaConsoleSales(prisma);
  const adjustments = new PrismaLedgerAdjustments(prisma);
  const riders = new PrismaConsoleRiders(prisma);
  const merchants = new PrismaConsoleMerchants(prisma);
  const payouts = new PrismaConsolePayouts(prisma);
  const lookup = new PrismaManualOrderLookup(prisma);
  const now = new Date();
  const code = `T${randomUUID().slice(0, 6).toUpperCase()}`;
  let makati: string;
  let orderId: string;
  let orderCode: string;
  let payoutId: string;
  let applicationId: string;

  beforeAll(async () => {
    makati = (await prisma.zones.findUniqueOrThrow({ where: { slug: "makati" } })).id;
    const item = await prisma.menu_items.findFirstOrThrow({
      where: { merchant_id: KAPE, name: "Kapeng Barako" },
    });
    const placed = await repo.create({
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
      tipCentavos: 0,
      totalCentavos: 15900,
      address: { label: "Office", landmark: "Lobby", contactPhone: "+639170000031" },
      dropoff: { lat: 14.5547, lng: 121.0244 },
      scheduledFor: null,
      prepMinutes: 15,
      idempotencyKey: `repo-records-${randomUUID()}`,
      requestHash: "f".repeat(64),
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
    orderId = placed.id;
    orderCode = (await prisma.orders.findUniqueOrThrow({ where: { id: orderId } })).code;
    // A random Monday in 2019, so reruns never collide with an earlier draft.
    const monday = Date.UTC(2019, 0, 7) + Math.floor(Math.random() * 50) * 7 * 86_400_000;
    payoutId = (
      await prisma.payouts.create({
        data: {
          party_type: "rider",
          party_id: RICO,
          period_start: new Date(monday),
          period_end: new Date(monday + 6 * 86_400_000),
          amount_centavos: 98_600,
          earnings_centavos: 98_600,
        },
      })
    ).id;
    // The map pin is a PostGIS column, which the Prisma client cannot write.
    const [application] = await prisma.$queryRaw<{ id: string }[]>`
      insert into public.merchant_applications
        (business_name, owner_name, phone, email, category, barangay, city, location, zone_id)
      values (${`Sizzle House Grill ${code}`}, 'Carlo Domingo', '+639175550111',
              'carlo@example.com', 'food', 'Poblacion', 'Makati',
              extensions.st_point(121.0244, 14.5547)::extensions.geography, ${makati}::uuid)
      returning id`;
    if (!application) throw new Error("application not created");
    applicationId = application.id;
  });

  afterAll(async () => {
    if (!orderId) return;
    await repo.changeStatus({
      orderId,
      from: "placed",
      steps: ["cancelled"],
      actor: { id: ADMIN, role: "admin" },
      meta: {},
    });
    if (applicationId) {
      await prisma.merchant_applications.deleteMany({ where: { id: applicationId } });
    }
    await prisma.$disconnect();
  });

  it("lists orders by tab with the store's and customer's names, and counts each tab", async () => {
    const filter = { scope: [makati], q: orderCode, method: undefined, now };

    const live = await orders.rows({ ...filter, tab: "live" }, FIRST_PAGE);
    const counts = await orders.counts(filter);
    const none = await orders.rows({ ...filter, tab: "delivered" }, FIRST_PAGE);
    const otherMethod = await orders.counts({ ...filter, method: "gcash" });

    expect(live).toEqual([
      expect.objectContaining({
        id: orderId,
        status: "placed",
        customerName: "Carmen Customer",
        riderName: null,
        totalCentavos: 15900,
        paymentMethod: "cod",
      }),
    ]);
    expect(live[0]?.merchantName).toBeTruthy();
    expect(counts).toMatchObject({ all: 1, live: 1, delivered: 0, cancelled: 0 });
    expect(none).toEqual([]);
    expect(otherMethod.all).toBe(0);
  });

  it("works out the live figures for the zones in scope", async () => {
    const stats = await orders.stats({ scope: [makati], todayStart: manilaMidnight(now), now });
    const elsewhere = await orders.stats({ scope: [], todayStart: manilaMidnight(now), now });
    expect(stats.live).toBeGreaterThanOrEqual(1);
    expect(stats.stages.placed).toBeGreaterThanOrEqual(1);
    expect(elsewhere.live).toBe(0);
  });

  it("finds the customer by phone with saved addresses and map pins", async () => {
    const customer = await lookup.byPhone("+639170000031");
    expect(customer?.user).toMatchObject({ id: CARMEN, aal: "aal1" });
    expect(customer?.user.roles.some((grant) => grant.role === "customer")).toBe(true);
    expect(customer?.addresses[0]?.lat).toBeCloseTo(14.5, 0);
    expect(await lookup.byPhone("+639999999999")).toBeNull();
    expect(await lookup.storeZone(KAPE)).toBe(makati);
  });

  it("books an adjustment with its ledger, lists it, and allows one reversal", async () => {
    const party = await adjustments.party("rider", RICO);
    const found = await adjustments.parties("rider", "rico");
    const saved = await adjustments.record({
      partyType: "rider",
      partyId: RICO,
      orderId,
      amountCentavos: 2_500,
      reason: `Fuel top-up ${code}`,
      reversesId: null,
      createdBy: ADMIN,
      ledger: adjustmentTxn("rider", RICO, 2_500, "Manual adjustment"),
    });
    if (!saved) throw new Error("adjustment not saved");
    const reversal = {
      partyType: "rider" as const,
      partyId: RICO,
      orderId,
      amountCentavos: -2_500,
      reason: `Reverses ${saved.reference}`,
      reversesId: saved.id,
      createdBy: ADMIN,
      ledger: adjustmentTxn("rider", RICO, -2_500, "Manual adjustment"),
    };
    const reversed = await adjustments.record(reversal);
    const twice = await adjustments.record(reversal);
    const stored = await adjustments.adjustment(saved.id);
    const listed = await sales.rows(
      { scope: "all", tab: "adjustments", q: orderCode, method: undefined },
      FIRST_PAGE,
    );
    const ledger = await prisma.ledger_entries.findMany({
      where: { party_id: RICO, account: "rider_payable", memo: "Manual adjustment" },
    });

    expect(party?.name).toBe("Rico Rider");
    expect(found.map((p) => p.id)).toContain(RICO);
    expect(saved.reference).toMatch(/^ADJ-\d+$/);
    expect(reversed).not.toBeNull();
    expect(twice).toBeNull();
    expect(stored).toMatchObject({ amountCentavos: 2_500, reversedById: reversed?.id });
    const original = listed.find((row) => row.id === saved.id);
    expect(listed).toHaveLength(2);
    expect(original).toMatchObject({
      kind: "adjustment",
      partyName: "Rico Rider",
      amountCentavos: 2_500,
      orderCode,
      reversedByReference: reversed?.reference,
    });
    expect(ledger.some((l) => l.credit_centavos === 2_500)).toBe(true);
    expect(await adjustments.orderIdByCode(orderCode)).toBe(orderId);
  });

  it("lists sales and adjustments together on the All tab, and counts both", async () => {
    const all = await sales.rows(
      { scope: "all", tab: "all", q: undefined, method: undefined },
      {
        offset: 0,
        limit: 100,
      },
    );
    const counts = await sales.counts({ scope: "all", q: undefined, method: undefined });
    const cod = await sales.counts({ scope: "all", q: undefined, method: "cod" });

    expect(all.some((row) => row.kind === "adjustment")).toBe(true);
    // Every sale is in exactly one payment tab or none (failed); adjustments only in their own.
    expect(counts.all).toBeGreaterThanOrEqual(
      counts.paid + counts.pending + counts.refunded + counts.adjustments,
    );
    expect(counts.adjustments).toBeGreaterThanOrEqual(2);
    expect(cod.adjustments).toBe(0);
  });

  it("adds up gross and draws it by day and hour", async () => {
    const todayStart = manilaMidnight(now);
    const later = new Date(Date.now() + 60_000);
    const figures = await sales.figures([makati], todayStart, later);
    const days = await sales.series(
      [makati],
      new Date(todayStart.getTime() - 86_400_000),
      later,
      "day",
    );
    const hours = await sales.series([makati], todayStart, later, "hour");

    expect(figures.grossCentavos).toBeGreaterThanOrEqual(15_900);
    expect(days.at(-1)?.start).toEqual(todayStart);
    expect(hours.reduce((sum, b) => sum + b.grossCentavos, 0)).toBe(figures.grossCentavos);
  });

  it("lists riders with documents, delivery and rating, and edits their vehicle", async () => {
    const filter = {
      scope: [makati],
      q: undefined,
      vehicle: undefined,
      todayStart: manilaMidnight(now),
    };
    const pending = await riders.rows({ ...filter, tab: "pending" }, FIRST_PAGE);
    const counts = await riders.counts(filter);
    const stats = await riders.stats([makati], now);
    const before = await prisma.riders.findUniqueOrThrow({ where: { id: RICO } });

    const changed = await riders.updateProfile(RICO, { plateNo: "TST 1234" });
    const after = await prisma.riders.findUniqueOrThrow({ where: { id: RICO } });
    await riders.updateProfile(RICO, { plateNo: before.plate_no });

    expect(pending.map((r) => r.id)).toContain(REY);
    expect(pending.find((r) => r.id === REY)?.documents).toMatch(/missing|pending|rejected/);
    expect(counts.all).toBeGreaterThanOrEqual(3);
    expect(stats.pending).toBeGreaterThanOrEqual(1);
    expect(await riders.rider(RICO)).toEqual({ zoneId: makati, activeOrderId: null });
    expect(changed).toBe(true);
    expect(after.plate_no).toBe("TST 1234");
    expect(await riders.userIdByPhone("+639170000031")).toBe(CARMEN);
  });

  it("lists stores with waiting applications and edits a store's listing", async () => {
    const filter = {
      scope: [makati],
      q: code,
      category: undefined,
      since: new Date(0),
      strikesSince: new Date(0),
    };
    const pending = await merchants.rows({ ...filter, tab: "pending" }, FIRST_PAGE);
    const stores = await merchants.rows(
      { ...filter, q: undefined, tab: "active" },
      { offset: 0, limit: 100 },
    );
    const counts = await merchants.counts(filter);
    const stats = await merchants.stats([makati], now);
    const before = await prisma.merchants.findUniqueOrThrow({ where: { id: KAPE } });

    const changed = await merchants.updateProfile(KAPE, { addressLine: `Test address ${code}` });
    const after = await prisma.merchants.findUniqueOrThrow({ where: { id: KAPE } });
    await prisma.merchants.update({
      where: { id: KAPE },
      data: { address_line: before.address_line },
    });

    expect(pending).toEqual([
      expect.objectContaining({
        kind: "application",
        id: applicationId,
        status: "pending",
        slug: null,
        email: "carlo@example.com",
        address: "Poblacion, Makati",
      }),
    ]);
    const kape = stores.find((s) => s.id === KAPE);
    expect(kape).toMatchObject({ kind: "store", zoneId: makati, email: null });
    expect(kape?.strikes).toBeGreaterThanOrEqual(0);
    expect(pending[0]?.strikes).toBe(0);
    expect(kape?.slug).toBeTruthy();
    expect(counts).toMatchObject({ all: 1, pending: 1 });
    expect(stats.pendingApplications).toBeGreaterThanOrEqual(1);
    expect(stats.active).toBeGreaterThanOrEqual(1);
    expect(changed).toBe(true);
    expect(after.address_line).toBe(`Test address ${code}`);
    expect(await merchants.storeZone(KAPE)).toBe(makati);
  });

  it("lists payouts by finance status with a quotable code", async () => {
    const filter = { q: "Rico", party: "rider" as const, method: undefined };
    const scheduled = await payouts.rows({ ...filter, tab: "scheduled" }, FIRST_PAGE);
    const counts = await payouts.counts(filter);
    const stats = await payouts.stats(manilaMidnight(now));

    expect(scheduled.find((p) => p.id === payoutId)).toMatchObject({
      status: "draft",
      partyName: "Rico Rider",
      amountCentavos: 98_600,
      code: `PO-${payoutId.slice(0, 8).toUpperCase()}`,
    });
    expect(counts.scheduled).toBeGreaterThanOrEqual(1);
    expect(stats.dueCentavos).toBeGreaterThanOrEqual(98_600);
  });
});
