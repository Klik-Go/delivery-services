import type {
  Centavos,
  DayFigures,
  IConsoleOverviewQuery,
  OverviewOrder,
  OverviewSnapshot,
  ZoneScope,
} from "@klikgo/core";
import { Prisma, type PrismaClient } from "@klikgo/db";
import type { OrderStatus } from "@klikgo/types";

const LIVE: OrderStatus[] = ["placed", "accepted", "preparing", "ready", "picked_up"];
/** Outcomes that are not sales: never paid, or called off before delivery. */
const NOT_SALES: OrderStatus[] = ["awaiting_payment", "rejected", "cancelled"];
const CALLED_OFF: OrderStatus[] = ["rejected", "cancelled"];
/** A promo is near its limit once this share of redemptions is used. */
const NEAR_LIMIT = 0.9;

function zoneFilter(column: Prisma.Sql, scope: ZoneScope): Prisma.Sql {
  if (scope === "all") return Prisma.sql`true`;
  if (scope.length === 0) return Prisma.sql`false`;
  return Prisma.sql`${column} = any(${[...scope]}::uuid[])`;
}

const num = (value: bigint | number | Prisma.Decimal | null | undefined): number =>
  Number(value ?? 0);

interface DayRow {
  gross: bigint | null;
  orders: bigint;
  cancelled: bigint;
  avg_delivery: number | null;
}

interface HourRow {
  hour: number;
  orders: bigint;
  gross: bigint | null;
}

/**
 * The console overview's read model: a handful of aggregate queries, all narrowed to the
 * caller's zones. Days are Manila days; "gross" is what customers were charged before tips and
 * discounts (the KPI dashboard's GMV), for orders placed that day that were not called off.
 */
export class PrismaConsoleOverview implements IConsoleOverviewQuery {
  constructor(private readonly prisma: PrismaClient) {}

  async viewerName(userId: string): Promise<string | null> {
    const profile = await this.prisma.profiles.findUnique({
      where: { id: userId },
      select: { full_name: true },
    });
    return profile?.full_name ?? null;
  }

  async snapshot(input: {
    readonly scope: ZoneScope;
    readonly todayStart: Date;
    readonly weekAgoStart: Date;
    readonly now: Date;
  }): Promise<OverviewSnapshot> {
    const { scope, todayStart, weekAgoStart, now } = input;
    const elapsed = now.getTime() - todayStart.getTime();
    const [counts, today, lastWeek, zones, recentOrders, attention, promos, inactive] =
      await Promise.all([
        this.counts(scope),
        this.day(scope, todayStart, now),
        this.day(scope, weekAgoStart, new Date(weekAgoStart.getTime() + elapsed)),
        this.zones(scope),
        this.recentOrders(scope),
        this.attention(scope),
        this.promosNearLimit(scope, now),
        this.prisma.$queryRaw<{ id: string; name: string }[]>`
          select id, name from public.zones
           where not is_active and ${zoneFilter(Prisma.sql`id`, scope)}
           order by name`,
      ]);
    return {
      ...counts,
      today,
      sameDayLastWeek: lastWeek,
      zones,
      recentOrders,
      ...attention,
      promosNearLimit: promos,
      inactiveZones: inactive.map((zone) => ({ zoneId: zone.id, zoneName: zone.name })),
    };
  }

  private async counts(scope: ZoneScope): Promise<{
    liveOrders: number;
    ridersActive: number;
    ridersOnline: number;
    ridersOnDelivery: number;
    merchantsOpen: number;
  }> {
    const [row] = await this.prisma.$queryRaw<
      {
        live: bigint;
        active: bigint;
        online: bigint;
        on_delivery: bigint;
        open: bigint;
      }[]
    >`
      select
        (select count(*) from public.orders o
          where o.status::text = any(${LIVE}) and ${zoneFilter(Prisma.sql`o.zone_id`, scope)}) as live,
        (select count(*) from public.riders r
          where r.status = 'active' and ${zoneFilter(Prisma.sql`r.zone_id`, scope)}) as active,
        (select count(*) from public.riders r
          where r.status = 'active' and r.is_online
            and ${zoneFilter(Prisma.sql`r.zone_id`, scope)}) as online,
        (select count(distinct o.rider_id) from public.orders o
           join public.riders r on r.id = o.rider_id
          where o.status::text = any(${LIVE}) and r.status = 'active' and r.is_online
            and ${zoneFilter(Prisma.sql`r.zone_id`, scope)}) as on_delivery,
        (select count(*) from public.merchants m
          where m.status = 'active' and m.is_open
            and ${zoneFilter(Prisma.sql`m.zone_id`, scope)}) as open`;
    return {
      liveOrders: num(row?.live),
      ridersActive: num(row?.active),
      ridersOnline: num(row?.online),
      ridersOnDelivery: num(row?.on_delivery),
      merchantsOpen: num(row?.open),
    };
  }

  private async day(scope: ZoneScope, from: Date, to: Date): Promise<DayFigures> {
    const inZones = zoneFilter(Prisma.sql`o.zone_id`, scope);
    const gross = Prisma.sql`o.subtotal_centavos + o.delivery_fee_centavos + o.service_fee_centavos + o.small_order_fee_centavos`;
    const [[totals], hours] = await Promise.all([
      this.prisma.$queryRaw<DayRow[]>`
        select
          (select sum(${gross}) from public.orders o
            where o.placed_at >= ${from} and o.placed_at < ${to}
              and not (o.status::text = any(${NOT_SALES})) and ${inZones}) as gross,
          (select count(*) from public.orders o
            where o.placed_at >= ${from} and o.placed_at < ${to} and ${inZones}) as orders,
          (select count(*) from public.orders o
            where o.placed_at >= ${from} and o.placed_at < ${to}
              and o.status::text = any(${CALLED_OFF}) and ${inZones}) as cancelled,
          (select avg(extract(epoch from (o.delivered_at - o.placed_at)) / 60)::float8
             from public.orders o
            where o.status = 'delivered' and o.delivered_at >= ${from} and o.delivered_at < ${to}
              and o.placed_at is not null and ${inZones}) as avg_delivery`,
      this.prisma.$queryRaw<HourRow[]>`
        select extract(hour from timezone('Asia/Manila', o.placed_at))::int as hour,
               count(*) as orders,
               sum(case when o.status::text = any(${NOT_SALES}) then 0 else ${gross} end) as gross
          from public.orders o
         where o.placed_at >= ${from} and o.placed_at < ${to} and ${inZones}
         group by 1`,
    ]);
    const ordersByHour = Array.from({ length: 24 }, () => 0);
    const grossByHour: Centavos[] = Array.from({ length: 24 }, () => 0);
    for (const row of hours) {
      ordersByHour[row.hour] = num(row.orders);
      grossByHour[row.hour] = num(row.gross);
    }
    return {
      grossCentavos: num(totals?.gross),
      orders: num(totals?.orders),
      cancelled: num(totals?.cancelled),
      avgDeliveryMinutes: totals?.avg_delivery ?? null,
      ordersByHour,
      grossByHour,
    };
  }

  private async zones(scope: ZoneScope): Promise<OverviewSnapshot["zones"]> {
    const rows = await this.prisma.$queryRaw<
      { id: string; name: string; riders: bigint; live: bigint }[]
    >`
      select z.id, z.name,
             (select count(*) from public.riders r
               where r.zone_id = z.id and r.status = 'active' and r.is_online) as riders,
             (select count(*) from public.orders o
               where o.zone_id = z.id and o.status::text = any(${LIVE})) as live
        from public.zones z
       where z.is_active and ${zoneFilter(Prisma.sql`z.id`, scope)}
       order by z.name`;
    return rows.map((row) => ({
      zoneId: row.id,
      zoneName: row.name,
      ridersOnline: num(row.riders),
      liveOrders: num(row.live),
    }));
  }

  private async recentOrders(scope: ZoneScope): Promise<OverviewOrder[]> {
    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        code: string;
        status: OrderStatus;
        zone_id: string;
        zone_name: string;
        merchant_name: string;
        rider_name: string | null;
        total_centavos: number;
        placed_at: Date | null;
      }[]
    >`
      select o.id, o.code, o.status::text as status, o.zone_id, z.name as zone_name,
             m.name as merchant_name, rp.full_name as rider_name, o.total_centavos, o.placed_at
        from public.orders o
        join public.zones z on z.id = o.zone_id
        join private.order_pickups m on m.order_id = o.id
        left join public.riders r on r.id = o.rider_id
        left join public.profiles rp on rp.id = r.user_id
       where o.status::text = any(${LIVE}) and ${zoneFilter(Prisma.sql`o.zone_id`, scope)}
       order by coalesce(o.placed_at, o.created_at) desc
       limit 6`;
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      status: row.status,
      zoneId: row.zone_id,
      zoneName: row.zone_name,
      merchantName: row.merchant_name,
      riderName: row.rider_name,
      totalCentavos: row.total_centavos,
      placedAt: row.placed_at,
    }));
  }

  private async attention(scope: ZoneScope): Promise<{
    pendingApplications: number;
    oldestApplicationAt: Date | null;
    pendingKycDocuments: number;
    failedPayouts: number;
  }> {
    const [row] = await this.prisma.$queryRaw<
      { apps: bigint; oldest: Date | null; docs: bigint; payouts: bigint }[]
    >`
      select
        (select count(*) from public.merchant_applications a
          where a.status = 'pending' and ${zoneFilter(Prisma.sql`a.zone_id`, scope)}) as apps,
        (select min(a.created_at) from public.merchant_applications a
          where a.status = 'pending' and ${zoneFilter(Prisma.sql`a.zone_id`, scope)}) as oldest,
        (select count(*) from public.rider_kyc_documents d
           join public.riders r on r.id = d.rider_id
          where d.status = 'pending' and d.purged_at is null
            and ${zoneFilter(Prisma.sql`r.zone_id`, scope)}) as docs,
        (select count(*) from public.payouts p where p.status = 'failed') as payouts`;
    return {
      pendingApplications: num(row?.apps),
      oldestApplicationAt: row?.oldest ?? null,
      pendingKycDocuments: num(row?.docs),
      failedPayouts: num(row?.payouts),
    };
  }

  private async promosNearLimit(
    scope: ZoneScope,
    now: Date,
  ): Promise<OverviewSnapshot["promosNearLimit"]> {
    const rows = await this.prisma.$queryRaw<{ code: string; used: bigint; max: number }[]>`
      select p.code, count(r.id) as used, p.max_redemptions as max
        from public.promos p
        left join public.promo_redemptions r on r.promo_id = p.id
       where p.is_active and p.max_redemptions is not null and p.ends_at > ${now}
         and (p.zone_id is null or ${zoneFilter(Prisma.sql`p.zone_id`, scope)})
       group by p.id
      having count(r.id) >= ${NEAR_LIMIT}::float8 * p.max_redemptions
       order by count(r.id)::float8 / p.max_redemptions desc, p.code
       limit 5`;
    return rows.map((row) => ({ code: row.code, used: num(row.used), limit: row.max }));
  }
}
