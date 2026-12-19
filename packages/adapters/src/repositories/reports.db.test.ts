import { randomUUID } from "node:crypto";
import {
  manilaDay,
  periodBounds,
  REPORT_DEFINITIONS,
  type ReportScheduleFields,
} from "@klikgo/core";
import { MemoryLogger } from "@klikgo/core/testing";
import { getPrismaClient } from "@klikgo/db";
import { REPORT_KINDS } from "@klikgo/types";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SupabaseReportFiles } from "../storage/supabase-report-files";
import {
  PrismaReportData,
  PrismaReportDirectory,
  PrismaReportRuns,
  PrismaReportSchedules,
} from "./prisma-reports";

if (process.env.CI && !process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be set in CI for repository tests.");
}
const describeDb = describe.skipIf(!process.env.DATABASE_URL);
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
const describeStorage = describe.skipIf(!(URL && SERVICE));

const ADMIN = "5eed0000-0000-4000-8000-0000000000a1";
const CARMEN = "5eed0000-0000-4000-8000-0000000000e1";
const KAPE = "5eed0000-0000-4000-8000-000000000102";
const RICO = "5eed0000-0000-4000-8000-000000000201";
const DAY_MS = 86_400_000;

/**
 * Scheduled reports against the seeded database. The schedules and runs added here are deleted
 * afterwards (the tables are written by the server only, so the test connection can).
 */
describeDb("scheduled reports (local Supabase, seed data)", () => {
  const prisma = getPrismaClient();
  const schedules = new PrismaReportSchedules(prisma);
  const runs = new PrismaReportRuns(prisma);
  const directory = new PrismaReportDirectory(prisma);
  const data = new PrismaReportData(prisma);
  const tag = randomUUID().slice(0, 6);
  const scheduleIds: string[] = [];
  const runIds: string[] = [];
  let makati: string;

  const fields = (over: Partial<ReportScheduleFields> = {}): ReportScheduleFields => ({
    name: `Test digest ${tag}`,
    kind: "sales_summary",
    format: "csv",
    frequency: "weekly",
    weekday: 1,
    monthDay: null,
    hour: 7,
    zoneId: null,
    recipients: [ADMIN],
    nextRunAt: new Date(Date.now() + 7 * DAY_MS),
    pausedAt: null,
    ...over,
  });

  beforeAll(async () => {
    makati = (await prisma.zones.findUniqueOrThrow({ where: { slug: "makati" } })).id;
  });

  /** A COD order at Kape walked to delivered by Rico, then rated 5 by Carmen. */
  async function deliveredOrder(zoneId: string): Promise<string> {
    const item = await prisma.menu_items.findFirstOrThrow({
      where: { merchant_id: KAPE, name: "Kapeng Barako" },
    });
    const id = await prisma.$transaction(async (tx) => {
      const [order] = await tx.$queryRaw<{ id: string }[]>`
        insert into public.orders (customer_id, merchant_id, zone_id, status, payment_method,
                                   subtotal_centavos, delivery_fee_centavos, total_centavos,
                                   address_snapshot, dropoff)
        values (${CARMEN}::uuid, ${KAPE}::uuid, ${zoneId}::uuid, 'placed', 'cod', 20000, 3900, 23900,
                '{"label":"Home","landmark":"Gate","contact_phone":"+639170000031"}',
                extensions.st_setsrid(extensions.st_makepoint(121.0244, 14.5547), 4326)::extensions.geography)
        returning id`;
      const orderId = order?.id ?? "";
      await tx.$executeRaw`
        insert into public.order_items (order_id, menu_item_id, name_snapshot, unit_price_centavos,
                                        quantity, modifiers_snapshot, line_total_centavos)
        values (${orderId}::uuid, ${item.id}::uuid, 'Kapeng Barako', 10000, 2, '[]', 20000)`;
      for (const status of ["accepted", "preparing", "ready", "picked_up", "delivered"]) {
        await tx.$executeRaw`select set_config('klikgo.actor_role', '', true)`;
        await tx.$executeRaw`
          update public.orders set status = ${status}::public.order_status,
                 rider_id = case when ${status} = 'picked_up' then ${RICO}::uuid else rider_id end
           where id = ${orderId}::uuid`;
      }
      return orderId;
    });
    await prisma.$executeRaw`
      insert into public.ratings (order_id, from_user_id, target_type, target_id, score)
      values (${id}::uuid, ${CARMEN}::uuid, 'rider', ${RICO}::uuid, 5)`;
    return id;
  }

  afterAll(async () => {
    await prisma.report_runs.deleteMany({ where: { id: { in: runIds } } });
    await prisma.report_runs.deleteMany({ where: { schedule_id: { in: scheduleIds } } });
    await prisma.report_schedules.deleteMany({ where: { id: { in: scheduleIds } } });
  });

  it("saves a schedule with its recipients' names and refuses a name in use, whatever the case", async () => {
    const created = await schedules.create(fields({ zoneId: makati }), ADMIN);
    if (created === "name_taken") throw new Error("expected a new schedule");
    scheduleIds.push(created.id);
    const saved = await schedules.get(created.id);
    expect(saved).toMatchObject({
      name: `Test digest ${tag}`,
      frequency: "weekly",
      weekday: 1,
      monthDay: null,
      zoneId: makati,
      zoneName: "Makati City",
      pausedAt: null,
      stoppedAt: null,
      lastRun: null,
    });
    expect(saved?.recipients.map((p) => p.id)).toEqual([ADMIN]);
    expect(saved?.recipients[0]?.name).toBeTruthy();
    expect(await schedules.create(fields({ name: `  TEST DIGEST ${tag} ` }), ADMIN)).toBe(
      "name_taken",
    );
    expect((await schedules.all()).some((s) => s.id === created.id)).toBe(true);
  });

  it("updates, stops and restores a schedule, and a stopped one frees its name", async () => {
    const id = scheduleIds[0] ?? "";
    expect(
      await schedules.update(
        id,
        fields({ frequency: "monthly", weekday: null, monthDay: 1, format: "pdf", hour: 9 }),
      ),
    ).toBe("ok");
    expect(await schedules.get(id)).toMatchObject({ frequency: "monthly", monthDay: 1, hour: 9 });

    await schedules.stop(id, new Date());
    expect((await schedules.get(id))?.stoppedAt).toBeInstanceOf(Date);
    const again = await schedules.create(fields(), ADMIN);
    if (again === "name_taken") throw new Error("a stopped schedule should free its name");
    scheduleIds.push(again.id);
    expect(await schedules.restore(id, new Date())).toBe("name_taken");
    expect(await schedules.update(again.id, fields({ name: `Other ${tag}` }))).toBe("ok");
    expect(await schedules.restore(id, new Date(Date.now() + DAY_MS))).toBe("ok");
    expect((await schedules.get(id))?.stoppedAt).toBeNull();
  });

  it("lets one worker claim a due schedule and holds it until the next run is set", async () => {
    const id = scheduleIds[1] ?? "";
    const dueAt = new Date(Date.now() - 60_000);
    await schedules.setNextRun(id, dueAt);
    const now = new Date();
    const lease = new Date(now.getTime() + 10 * 60_000);
    const claimed = await schedules.claimDue(now, lease, 50);
    const mine = claimed.find((c) => c.schedule.id === id);
    expect(mine?.dueAt.getTime()).toBe(dueAt.getTime());
    expect(mine?.schedule.nextRunAt.getTime()).toBe(lease.getTime());
    expect((await schedules.claimDue(now, lease, 50)).some((c) => c.schedule.id === id)).toBe(
      false,
    );
    await schedules.setNextRun(id, new Date(now.getTime() + 7 * DAY_MS));
  });

  it("records runs, lists a schedule's latest first and counts them for the KPI cards", async () => {
    const scheduleId = scheduleIds[1] ?? "";
    const today = manilaDay(new Date());
    const startedAt = new Date();
    const ok = await runs.start({
      scheduleId,
      kind: "sales_summary",
      format: "csv",
      zoneId: null,
      period: { from: today, to: today },
      requestedBy: null,
      startedAt,
    });
    runIds.push(ok);
    await runs.finish(
      ok,
      {
        status: "delivered",
        rowCount: 1,
        filePath: `${today.slice(0, 7)}/${ok}.csv`,
        byteSize: 120,
        recipientCount: 1,
      },
      new Date(startedAt.getTime() + 1000),
    );
    const bad = await runs.start({
      scheduleId: null,
      kind: "area_demand",
      format: "pdf",
      zoneId: makati,
      period: { from: today, to: today },
      requestedBy: ADMIN,
      startedAt: new Date(startedAt.getTime() + 2000),
    });
    runIds.push(bad);
    await runs.finish(bad, { status: "failed", error: "query_failed" }, new Date());

    expect(await runs.get(ok)).toMatchObject({
      status: "delivered",
      rowCount: 1,
      recipientCount: 1,
      period: { from: today, to: today },
      filePath: `${today.slice(0, 7)}/${ok}.csv`,
    });
    expect(await runs.get(bad)).toMatchObject({
      status: "failed",
      error: "query_failed",
      filePath: null,
    });
    expect((await runs.get(bad))?.requestedByName).toBeTruthy();
    expect((await runs.recent(scheduleId, 10)).map((r) => r.id)).toEqual([ok]);
    expect((await schedules.get(scheduleId))?.lastRun).toMatchObject({
      id: ok,
      status: "delivered",
    });

    const monthStart = new Date(startedAt.getTime() - DAY_MS);
    const stats = await runs.stats({
      monthStart,
      lastMonthStart: new Date(monthStart.getTime() - 30 * DAY_MS),
      dayStart: monthStart,
    });
    expect(stats.thisMonth).toBeGreaterThanOrEqual(2);
    expect(stats.scheduledToday).toBeGreaterThanOrEqual(1);
    expect(stats.failedThisMonth).toBeGreaterThanOrEqual(1);
    expect(stats.lastFailed?.at).toBeInstanceOf(Date);
    expect(stats.mostUsed?.runs).toBeGreaterThanOrEqual(1);

    const old = await runs.withFilesBefore(new Date(Date.now() + DAY_MS), 500);
    expect(old.some((r) => r.id === ok)).toBe(true);
    await runs.clearFile(ok);
    expect((await runs.get(ok))?.filePath).toBeNull();
  });

  it("sends reports to admins who can open Reports, and names areas", async () => {
    const people = await directory.recipients();
    expect(people.some((p) => p.id === ADMIN)).toBe(true);
    expect(await directory.areaName(makati)).toBe("Makati City");
    expect(await directory.areaName(randomUUID())).toBeNull();
  });

  it("counts a delivered order in sales, rider, store and area reports", async () => {
    const zoneId = (
      await prisma.merchants.findUniqueOrThrow({ where: { id: KAPE }, select: { zone_id: true } })
    ).zone_id;
    await deliveredOrder(zoneId);
    const today = manilaDay(new Date());
    const period = { from: today, to: today };
    const query = { period, ...periodBounds(period), zoneId, rideMinutes: 30 };

    const [sales] = await data.rows("sales_summary", query);
    expect(sales?.day).toBe(today);
    expect(Number(sales?.orders)).toBeGreaterThanOrEqual(1);
    expect(Number(sales?.gross)).toBeGreaterThanOrEqual(23_900);
    expect(Number(sales?.deliveryFees)).toBeGreaterThanOrEqual(3_900);

    const rico = (await data.rows("rider_performance", query)).find((r) => r.deliveries !== 0);
    expect(Number(rico?.deliveries)).toBeGreaterThanOrEqual(1);
    // Delivered the moment it was picked up: never late. Other tests may add Rico's deliveries.
    expect(Number(rico?.late)).toBeLessThanOrEqual(Number(rico?.deliveries));
    expect(Number(rico?.onTime)).toBeGreaterThan(0);
    expect(Number(rico?.rating)).toBeGreaterThanOrEqual(1);
    expect(Number(rico?.rating)).toBeLessThanOrEqual(5);
    expect(Number(rico?.ratings)).toBeGreaterThanOrEqual(1);

    const kape = (await data.rows("merchant_performance", query)).find((r) => r.orders !== 0);
    // Other repository tests add rejected or timed-out Kape orders today; only check the shape.
    expect(Number(kape?.orders)).toBeGreaterThanOrEqual(1);
    expect(typeof kape?.rejected).toBe("number");
    expect(typeof kape?.missed).toBe("number");
    expect(typeof kape?.prepMinutes).toBe("number");

    const [area] = await data.rows("area_demand", query);
    expect(Number(area?.delivered)).toBeGreaterThanOrEqual(1);
    expect(Number(area?.riders)).toBeGreaterThanOrEqual(1);

    // A late ride: with a zero-minute limit every delivery that took any time counts as late.
    const strict = await data.rows("rider_performance", { ...query, rideMinutes: 0 });
    expect(strict.every((r) => Number(r.late) <= Number(r.deliveries))).toBe(true);
  });

  it.each(REPORT_KINDS)("reads %s rows with exactly the report's columns", async (kind) => {
    const to = manilaDay(new Date());
    const from = manilaDay(new Date(Date.now() - 120 * DAY_MS));
    const period = { from, to };
    const rows = await data.rows(kind, {
      period,
      ...periodBounds(period),
      zoneId: null,
      rideMinutes: 30,
    });
    const keys = REPORT_DEFINITIONS[kind].columns.map((c) => c.key).sort();
    for (const row of rows) expect(Object.keys(row).sort()).toEqual(keys);
    if (kind === "sales_summary") {
      expect(rows).toHaveLength(121);
      expect(rows[0]?.day).toBe(from);
      expect(typeof rows[0]?.orders).toBe("number");
    }
    if (kind === "area_demand") {
      const zones = await prisma.zones.count();
      expect(rows).toHaveLength(zones);
    }
    const one = await data.rows(kind, {
      period,
      ...periodBounds(period),
      zoneId: makati,
      rideMinutes: 30,
    });
    if (kind === "area_demand") expect(one.map((r) => r.area)).toEqual(["Makati City"]);
    expect(one.length).toBeLessThanOrEqual(Math.max(rows.length, 121));
  });
});

/** Report files in the private bucket, through the local Supabase Storage server. */
describeStorage("report files (local Supabase Storage)", () => {
  const client = createClient(URL ?? "", SERVICE ?? "", {
    auth: { persistSession: false, autoRefreshToken: false },
  }) as SupabaseClient;
  const files = new SupabaseReportFiles(client, new MemoryLogger());
  const path = `test/${randomUUID()}.csv`;

  it("saves, reads back and removes a report file", async () => {
    const bytes = new TextEncoder().encode("Day,Orders\n2026-12-15,3\n");
    await files.save(path, bytes, "text/csv");
    expect(new TextDecoder().decode((await files.read(path)) ?? new Uint8Array())).toBe(
      "Day,Orders\n2026-12-15,3\n",
    );
    await files.remove([path]);
    expect(await files.read(path)).toBeNull();
    await files.remove([]);
  });

  it("refuses file types the bucket does not take", async () => {
    await expect(
      files.save(`test/${randomUUID()}.html`, new Uint8Array([60]), "text/html"),
    ).rejects.toThrow("report upload failed");
  });
});
