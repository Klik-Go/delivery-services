import type {
  ConsoleMerchantFilter,
  ConsoleMerchantRow,
  ConsoleMerchantStats,
  IConsoleMerchantsQuery,
  MerchantProfilePatch,
  PageWindow,
  ZoneScope,
} from "@klikgo/core";
import { Prisma, type PrismaClient } from "@klikgo/db";
import type { ConsoleMerchantTab, MerchantCategory, OrderStatus } from "@klikgo/types";
import { equalsFilter, num, numOrNull, searchFilter, zoneFilter } from "./console-sql";

const DAY_MS = 86_400_000;
const NOT_SALES: OrderStatus[] = ["awaiting_payment", "rejected", "cancelled"];

interface MerchantRow {
  kind: "store" | "application";
  id: string;
  name: string;
  slug: string | null;
  category: MerchantCategory;
  owner_name: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  zone_id: string | null;
  zone_name: string | null;
  status: ConsoleMerchantRow["status"];
  is_open: boolean;
  commission_bps: number | null;
  rating_avg: Prisma.Decimal | null;
  rating_count: number;
  orders_30d: bigint;
  strikes: bigint;
  created_at: Date;
}

/**
 * Stores and waiting partner applications as one list. Applications outside every zone have no
 * zone, so only admins (scope "all") see them. Searches the store's and the owner's names.
 */
export class PrismaConsoleMerchants implements IConsoleMerchantsQuery {
  constructor(private readonly prisma: PrismaClient) {}

  /** Both kinds with the same columns, filtered by scope, search and category. */
  private union(filter: Omit<ConsoleMerchantFilter, "tab">): Prisma.Sql {
    const appZone =
      filter.scope === "all" ? Prisma.sql`true` : zoneFilter(Prisma.sql`a.zone_id`, filter.scope);
    return Prisma.sql`
      select 'store' as kind, m.id, m.name, m.slug, m.category::text as category,
             op.full_name as owner_name, m.phone, null::text as email,
             nullif(m.address_line, '') as address, m.zone_id, z.name as zone_name,
             m.status::text as status, m.is_open, m.commission_bps,
             m.rating_avg, m.rating_count,
             (select count(*) from public.orders o
               where o.merchant_id = m.id and o.placed_at >= ${filter.since}
                 and o.status::text <> all(${NOT_SALES})) as orders_30d,
             (select count(*) from public.orders o
               where o.merchant_id = m.id and o.cancel_reason = 'merchant_timeout'
                 and o.placed_at >= ${filter.strikesSince}) as strikes,
             m.created_at
        from public.merchants m
        join public.zones z on z.id = m.zone_id
        left join public.profiles op on op.id = m.owner_id
       where ${zoneFilter(Prisma.sql`m.zone_id`, filter.scope)}
         and ${equalsFilter(Prisma.sql`m.category`, filter.category)}
         and ${searchFilter(filter.q, [Prisma.sql`m.name`, Prisma.sql`op.full_name`])}
      union all
      select 'application' as kind, a.id, a.business_name as name, null::text as slug,
             a.category::text as category, a.owner_name, a.phone, a.email,
             concat_ws(', ', nullif(a.address_line, ''), a.barangay, a.city) as address, a.zone_id, az.name as zone_name,
             'pending' as status, false as is_open, null::int as commission_bps,
             null::numeric as rating_avg, 0 as rating_count, 0::bigint as orders_30d,
             0::bigint as strikes, a.created_at
        from public.merchant_applications a
        left join public.zones az on az.id = a.zone_id
       where a.status = 'pending' and ${appZone}
         and ${equalsFilter(Prisma.sql`a.category`, filter.category)}
         and ${searchFilter(filter.q, [Prisma.sql`a.business_name`, Prisma.sql`a.owner_name`])}`;
  }

  async rows(filter: ConsoleMerchantFilter, window: PageWindow): Promise<ConsoleMerchantRow[]> {
    const tab = filter.tab === "all" ? Prisma.sql`true` : Prisma.sql`x.status = ${filter.tab}`;
    const rows = await this.prisma.$queryRaw<MerchantRow[]>`
      select * from (${this.union(filter)}) x
       where ${tab}
       order by (x.status = 'pending') desc, x.name, x.id
       limit ${window.limit} offset ${window.offset}`;
    return rows.map((row) => ({
      kind: row.kind,
      id: row.id,
      name: row.name,
      slug: row.slug,
      category: row.category,
      ownerName: row.owner_name,
      phone: row.phone,
      email: row.email,
      address: row.address,
      zoneId: row.zone_id,
      zoneName: row.zone_name,
      status: row.status,
      isOpen: row.is_open,
      commissionBps: row.commission_bps,
      ratingAvg: row.rating_count > 0 ? numOrNull(row.rating_avg) : null,
      ratingCount: row.rating_count,
      orders30d: num(row.orders_30d),
      strikes: num(row.strikes),
      createdAt: row.created_at,
    }));
  }

  async counts(
    filter: Omit<ConsoleMerchantFilter, "tab">,
  ): Promise<Record<ConsoleMerchantTab, number>> {
    const [row] = await this.prisma.$queryRaw<Record<ConsoleMerchantTab, bigint>[]>`
      select count(*) as all,
             count(*) filter (where x.status = 'active') as active,
             count(*) filter (where x.status = 'pending') as pending,
             count(*) filter (where x.status = 'suspended') as suspended
        from (${this.union(filter)}) x`;
    return {
      all: num(row?.all),
      active: num(row?.active),
      pending: num(row?.pending),
      suspended: num(row?.suspended),
    };
  }

  async stats(scope: ZoneScope, now: Date): Promise<ConsoleMerchantStats> {
    const weekAgo = new Date(now.getTime() - 7 * DAY_MS);
    const twoWeeksAgo = new Date(now.getTime() - 14 * DAY_MS);
    const monthAgo = new Date(now.getTime() - 30 * DAY_MS);
    const appZone = scope === "all" ? Prisma.sql`true` : zoneFilter(Prisma.sql`a.zone_id`, scope);
    const [row] = await this.prisma.$queryRaw<
      {
        active: bigint;
        new_month: bigint;
        avg_bps: number | null;
        min_bps: number | null;
        max_bps: number | null;
        pending: bigint;
        oldest: Date | null;
        prep_now: number | null;
        prep_before: number | null;
      }[]
    >`
      select
        (select count(*) from public.merchants m
          where m.status = 'active' and ${zoneFilter(Prisma.sql`m.zone_id`, scope)}) as active,
        (select count(*) from public.merchants m
          where m.status = 'active' and m.created_at >= ${monthAgo}
            and ${zoneFilter(Prisma.sql`m.zone_id`, scope)}) as new_month,
        (select avg(m.commission_bps)::float8 from public.merchants m
          where m.status = 'active' and ${zoneFilter(Prisma.sql`m.zone_id`, scope)}) as avg_bps,
        (select min(m.commission_bps) from public.merchants m
          where m.status = 'active' and ${zoneFilter(Prisma.sql`m.zone_id`, scope)}) as min_bps,
        (select max(m.commission_bps) from public.merchants m
          where m.status = 'active' and ${zoneFilter(Prisma.sql`m.zone_id`, scope)}) as max_bps,
        (select count(*) from public.merchant_applications a
          where a.status = 'pending' and ${appZone}) as pending,
        (select min(a.created_at) from public.merchant_applications a
          where a.status = 'pending' and ${appZone}) as oldest,
        (select (avg(extract(epoch from (o.ready_at - o.accepted_at))) / 60)::float8
           from public.orders o
          where o.accepted_at >= ${weekAgo} and o.ready_at is not null
            and ${zoneFilter(Prisma.sql`o.zone_id`, scope)}) as prep_now,
        (select (avg(extract(epoch from (o.ready_at - o.accepted_at))) / 60)::float8
           from public.orders o
          where o.accepted_at >= ${twoWeeksAgo} and o.accepted_at < ${weekAgo}
            and o.ready_at is not null
            and ${zoneFilter(Prisma.sql`o.zone_id`, scope)}) as prep_before`;
    const round = (value: number | null): number | null =>
      value === null ? null : Math.round(value);
    return {
      active: num(row?.active),
      newThisMonth: num(row?.new_month),
      pendingApplications: num(row?.pending),
      oldestApplicationAt: row?.oldest ?? null,
      avgCommissionBps: round(numOrNull(row?.avg_bps)),
      minCommissionBps: numOrNull(row?.min_bps),
      maxCommissionBps: numOrNull(row?.max_bps),
      avgPrepMinutes: round(numOrNull(row?.prep_now)),
      avgPrepMinutesBefore: round(numOrNull(row?.prep_before)),
    };
  }

  async storeZone(merchantId: string): Promise<string | null> {
    const store = await this.prisma.merchants.findUnique({
      where: { id: merchantId },
      select: { zone_id: true },
    });
    return store?.zone_id ?? null;
  }

  async updateProfile(merchantId: string, patch: MerchantProfilePatch): Promise<boolean> {
    const result = await this.prisma.merchants.updateMany({
      where: { id: merchantId },
      data: {
        ...(patch.name === undefined ? {} : { name: patch.name }),
        ...(patch.category === undefined ? {} : { category: patch.category }),
        ...(patch.phone === undefined ? {} : { phone: patch.phone }),
        ...(patch.addressLine === undefined ? {} : { address_line: patch.addressLine }),
      },
    });
    return result.count === 1;
  }
}
