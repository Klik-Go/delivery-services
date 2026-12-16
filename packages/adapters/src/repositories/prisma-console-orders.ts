import type {
  ConsoleOrderFilter,
  ConsoleOrderRow,
  ConsoleOrderStats,
  IConsoleOrdersQuery,
  PageWindow,
  ZoneScope,
} from "@klikgo/core";
import { Prisma, type PrismaClient } from "@klikgo/db";
import type { ConsoleOrderTab, OrderStatus, PaymentMethod, PaymentStatus } from "@klikgo/types";
import { equalsFilter, num, numOrNull, searchFilter, zoneFilter } from "./console-sql";

const LIVE: OrderStatus[] = ["placed", "accepted", "preparing", "ready", "picked_up"];
const STORE_HAS_IT: OrderStatus[] = ["accepted", "preparing", "ready"];
const CALLED_OFF: OrderStatus[] = ["cancelled", "rejected", "failed_delivery"];

function tabFilter(tab: ConsoleOrderTab, now: Date): Prisma.Sql {
  switch (tab) {
    case "all":
      return Prisma.sql`true`;
    case "live":
      return Prisma.sql`o.status::text = any(${LIVE})`;
    case "scheduled":
      return Prisma.sql`o.scheduled_for > ${now}`;
    case "delivered":
      return Prisma.sql`o.status = 'delivered'`;
    case "cancelled":
      return Prisma.sql`o.status::text = any(${CALLED_OFF})`;
  }
}

interface OrderRow {
  id: string;
  code: string;
  status: OrderStatus;
  zone_id: string;
  zone_name: string;
  customer_name: string | null;
  merchant_name: string;
  rider_name: string | null;
  total_centavos: number;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  placed_at: Date | null;
  scheduled_for: Date | null;
  address: string | null;
}

/**
 * Every order for the console's Orders screen, read straight from `orders` with the store's name
 * from private.order_pickups (stores and Pabili runs alike). Searches the order code, the
 * customer's name and the store's name; never phone numbers or addresses.
 */
export class PrismaConsoleOrders implements IConsoleOrdersQuery {
  constructor(private readonly prisma: PrismaClient) {}

  private where(filter: Omit<ConsoleOrderFilter, "tab">): Prisma.Sql {
    return Prisma.sql`${zoneFilter(Prisma.sql`o.zone_id`, filter.scope)}
      and ${equalsFilter(Prisma.sql`o.payment_method`, filter.method)}
      and ${searchFilter(filter.q, [Prisma.sql`o.code`, Prisma.sql`cp.full_name`, Prisma.sql`m.name`])}`;
  }

  private readonly from = Prisma.sql`
    from public.orders o
    join public.zones z on z.id = o.zone_id
    join private.order_pickups m on m.order_id = o.id
    left join public.profiles cp on cp.id = o.customer_id
    left join public.riders r on r.id = o.rider_id
    left join public.profiles rp on rp.id = r.user_id`;

  async rows(filter: ConsoleOrderFilter, window: PageWindow): Promise<ConsoleOrderRow[]> {
    const rows = await this.prisma.$queryRaw<OrderRow[]>`
      select o.id, o.code, o.status::text as status, o.zone_id, z.name as zone_name,
             cp.full_name as customer_name, m.name as merchant_name, rp.full_name as rider_name,
             o.total_centavos, o.payment_method::text as payment_method,
             o.payment_status::text as payment_status, o.placed_at, o.scheduled_for,
             nullif(concat_ws(', ', nullif(o.address_snapshot->>'street', ''),
                    nullif(o.address_snapshot->>'barangay', ''),
                    nullif(o.address_snapshot->>'city', '')), '') as address
        ${this.from}
       where ${this.where(filter)} and ${tabFilter(filter.tab, filter.now)}
       order by coalesce(o.placed_at, o.created_at) desc, o.code desc
       limit ${window.limit} offset ${window.offset}`;
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      status: row.status,
      zoneId: row.zone_id,
      zoneName: row.zone_name,
      customerName: row.customer_name,
      merchantName: row.merchant_name,
      riderName: row.rider_name,
      totalCentavos: row.total_centavos,
      paymentMethod: row.payment_method,
      paymentStatus: row.payment_status,
      placedAt: row.placed_at,
      scheduledFor: row.scheduled_for,
      address: row.address,
    }));
  }

  async counts(filter: Omit<ConsoleOrderFilter, "tab">): Promise<Record<ConsoleOrderTab, number>> {
    const [row] = await this.prisma.$queryRaw<Record<ConsoleOrderTab, bigint>[]>`
      select count(*) as all,
             count(*) filter (where ${tabFilter("live", filter.now)}) as live,
             count(*) filter (where ${tabFilter("scheduled", filter.now)}) as scheduled,
             count(*) filter (where ${tabFilter("delivered", filter.now)}) as delivered,
             count(*) filter (where ${tabFilter("cancelled", filter.now)}) as cancelled
        ${this.from}
       where ${this.where(filter)}`;
    return {
      all: num(row?.all),
      live: num(row?.live),
      scheduled: num(row?.scheduled),
      delivered: num(row?.delivered),
      cancelled: num(row?.cancelled),
    };
  }

  async stats(input: {
    readonly scope: ZoneScope;
    readonly todayStart: Date;
    readonly now: Date;
  }): Promise<ConsoleOrderStats> {
    const { scope, todayStart, now } = input;
    const hourAgo = new Date(now.getTime() - 3_600_000);
    const [row] = await this.prisma.$queryRaw<
      {
        live: bigint;
        placed_last_hour: bigint;
        avg_delivery: number | null;
        unassigned: bigint;
        longest_wait: number | null;
        cancelled_today: bigint;
        orders_today: bigint;
        placed: bigint;
        preparing: bigint;
        ready: bigint;
        on_the_way: bigint;
        delivered_today: bigint;
      }[]
    >`
      select
        count(*) filter (where o.status::text = any(${LIVE})) as live,
        count(*) filter (where o.placed_at >= ${hourAgo}) as placed_last_hour,
        (avg(extract(epoch from (o.delivered_at - o.placed_at)) / 60)
           filter (where o.delivered_at >= ${todayStart} and o.placed_at is not null))::float8
           as avg_delivery,
        count(*) filter (where o.status::text = any(${STORE_HAS_IT}) and o.rider_id is null)
          as unassigned,
        (max(extract(epoch from (${now}::timestamptz - o.accepted_at)) / 60)
           filter (where o.status::text = any(${STORE_HAS_IT}) and o.rider_id is null))::float8
           as longest_wait,
        count(*) filter (where o.status::text = any(${CALLED_OFF})
                           and coalesce(o.cancelled_at, o.rejected_at, o.failed_at, o.updated_at)
                               >= ${todayStart}) as cancelled_today,
        count(*) filter (where o.placed_at >= ${todayStart}) as orders_today,
        count(*) filter (where o.status = 'placed') as placed,
        count(*) filter (where o.status in ('accepted', 'preparing')) as preparing,
        count(*) filter (where o.status = 'ready') as ready,
        count(*) filter (where o.status = 'picked_up') as on_the_way,
        count(*) filter (where o.delivered_at >= ${todayStart}) as delivered_today
        from public.orders o
       where ${zoneFilter(Prisma.sql`o.zone_id`, scope)}
         and (o.status::text = any(${LIVE}) or coalesce(o.placed_at, o.created_at) >= ${todayStart}
              or o.delivered_at >= ${todayStart})`;
    const unassigned = num(row?.unassigned);
    const avg = numOrNull(row?.avg_delivery);
    const wait = numOrNull(row?.longest_wait);
    return {
      live: num(row?.live),
      placedLastHour: num(row?.placed_last_hour),
      avgDeliveryMinutes: avg === null ? null : Math.round(avg),
      unassigned,
      longestUnassignedMinutes: wait === null ? null : Math.max(0, Math.round(wait)),
      cancelledToday: num(row?.cancelled_today),
      ordersToday: num(row?.orders_today),
      stages: {
        placed: num(row?.placed),
        preparing: num(row?.preparing),
        ready: num(row?.ready),
        findingRider: unassigned,
        onTheWay: num(row?.on_the_way),
        deliveredToday: num(row?.delivered_today),
      },
    };
  }
}
