import {
  ENDING_SOON_MS,
  type ConsolePromoFilter,
  type ConsolePromoRow,
  type ConsolePromoStats,
  type IConsolePromosQuery,
  type PageWindow,
  type PromoPatch,
  type PromoStatus,
  type PromoStatusFacts,
} from "@klikgo/core";
import { Prisma, type PrismaClient } from "@klikgo/db";
import type { ConsolePromoTab, PromoType } from "@klikgo/types";
import { equalsFilter, num, numOrNull, searchFilter } from "./console-sql";

const THIRTY_DAYS_MS = 30 * 86_400_000;

interface PromoRow {
  id: string;
  code: string;
  description: string | null;
  type: PromoType;
  discount_bps: number | null;
  discount_centavos: number | null;
  max_discount_centavos: number | null;
  min_subtotal_centavos: number;
  starts_at: Date;
  ends_at: Date;
  max_redemptions: number | null;
  per_user_limit: number;
  budget_centavos: number | null;
  first_orders: number | null;
  zone_id: string | null;
  zone_name: string | null;
  merchant_id: string | null;
  merchant_name: string | null;
  funded_by: string;
  is_active: boolean;
  created_at: Date;
  redemptions: bigint;
  given: bigint;
  status: PromoStatus;
}

/**
 * Campaign codes (not personal vouchers: those have an owner) with their use so far and a status
 * read by the same rule as `promoStatus` in core: expired, then paused, then scheduled, else active.
 */
function base(now: Date): Prisma.Sql {
  return Prisma.sql`
    select p.id, p.code, p.description, p.type::text as type, p.discount_bps, p.discount_centavos,
           p.max_discount_centavos, p.min_subtotal_centavos, p.starts_at, p.ends_at,
           p.max_redemptions, p.per_user_limit, p.budget_centavos, p.first_orders, p.zone_id,
           z.name as zone_name, p.merchant_id, m.name as merchant_name, p.funded_by, p.is_active,
           p.created_at, u.uses as redemptions, u.given,
           case
             when p.ends_at <= ${now}
               or (p.max_redemptions is not null and u.uses >= p.max_redemptions)
               or (p.budget_centavos is not null and u.given >= p.budget_centavos) then 'expired'
             when not p.is_active then 'paused'
             when p.starts_at > ${now} then 'scheduled'
             else 'active'
           end as status
      from public.promos p
      left join public.zones z on z.id = p.zone_id
      left join public.merchants m on m.id = p.merchant_id
      cross join lateral (
        select count(*) as uses, coalesce(sum(r.discount_centavos), 0) as given
          from public.promo_redemptions r
         where r.promo_id = p.id
      ) u
     where p.owner_id is null`;
}

function where(filter: Omit<ConsolePromoFilter, "tab" | "now">): Prisma.Sql {
  const zone =
    filter.zoneId === undefined ? Prisma.sql`true` : Prisma.sql`b.zone_id = ${filter.zoneId}::uuid`;
  return Prisma.sql`${searchFilter(filter.q, [Prisma.sql`b.code`, Prisma.sql`b.description`])}
    and ${zone} and ${equalsFilter(Prisma.sql`b.type`, filter.discount)}`;
}

const tabFilter = (tab: ConsolePromoTab): Prisma.Sql =>
  tab === "all" ? Prisma.sql`true` : Prisma.sql`b.status = ${tab}`;

export class PrismaConsolePromos implements IConsolePromosQuery {
  constructor(private readonly prisma: PrismaClient) {}

  async rows(filter: ConsolePromoFilter, window: PageWindow): Promise<ConsolePromoRow[]> {
    const rows = await this.prisma.$queryRaw<PromoRow[]>`
      with b as (${base(filter.now)})
      select * from b
       where ${where(filter)} and ${tabFilter(filter.tab)}
       order by array_position(array['active', 'scheduled', 'paused', 'expired'], b.status),
                b.ends_at, b.code
       limit ${window.limit} offset ${window.offset}`;
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      description: row.description,
      type: row.type,
      discountBps: row.discount_bps,
      discountCentavos: row.discount_centavos,
      maxDiscountCentavos: row.max_discount_centavos,
      minSubtotalCentavos: row.min_subtotal_centavos,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      maxRedemptions: row.max_redemptions,
      perUserLimit: row.per_user_limit,
      budgetCentavos: row.budget_centavos,
      firstOrders: row.first_orders,
      zoneId: row.zone_id,
      zoneName: row.zone_name,
      merchantId: row.merchant_id,
      merchantName: row.merchant_name,
      fundedBy: row.funded_by,
      isActive: row.is_active,
      redemptions: num(row.redemptions),
      discountGivenCentavos: num(row.given),
      status: row.status,
      createdAt: row.created_at,
    }));
  }

  async counts(filter: Omit<ConsolePromoFilter, "tab">): Promise<Record<ConsolePromoTab, number>> {
    const [row] = await this.prisma.$queryRaw<Record<ConsolePromoTab, bigint>[]>`
      with b as (${base(filter.now)})
      select count(*) as all,
             count(*) filter (where b.status = 'active') as active,
             count(*) filter (where b.status = 'scheduled') as scheduled,
             count(*) filter (where b.status = 'paused') as paused,
             count(*) filter (where b.status = 'expired') as expired
        from b
       where ${where(filter)}`;
    return {
      all: num(row?.all),
      active: num(row?.active),
      scheduled: num(row?.scheduled),
      paused: num(row?.paused),
      expired: num(row?.expired),
    };
  }

  async stats(now: Date, todayStart: Date): Promise<ConsolePromoStats> {
    const monthAgo = new Date(now.getTime() - THIRTY_DAYS_MS);
    const soon = new Date(now.getTime() + ENDING_SOON_MS);
    const [row] = await this.prisma.$queryRaw<
      {
        active: bigint;
        ending: bigint;
        redemptions_today: bigint;
        given_today: bigint | null;
        orders_today: bigint;
        promo_avg: Prisma.Decimal | null;
        other_avg: Prisma.Decimal | null;
      }[]
    >`
      with b as (${base(now)}),
           today as (
             select r.discount_centavos
               from public.promo_redemptions r
               join public.promos p on p.id = r.promo_id and p.owner_id is null
              where r.created_at >= ${todayStart}),
           recent as (
             select o.total_centavos,
                    exists (select 1 from public.promo_redemptions r
                              join public.promos p on p.id = r.promo_id and p.owner_id is null
                             where r.order_id = o.id) as with_code
               from public.orders o
              where o.placed_at >= ${monthAgo} and o.status <> 'cancelled')
      select (select count(*) from b where b.status = 'active') as active,
             (select count(*) from b where b.status = 'active' and b.ends_at <= ${soon}) as ending,
             (select count(*) from today) as redemptions_today,
             (select sum(discount_centavos) from today) as given_today,
             (select count(*) from public.orders o where o.placed_at >= ${todayStart}) as orders_today,
             (select round(avg(total_centavos)) from recent where with_code) as promo_avg,
             (select round(avg(total_centavos)) from recent where not with_code) as other_avg`;
    return {
      active: num(row?.active),
      endingThisWeek: num(row?.ending),
      redemptionsToday: num(row?.redemptions_today),
      ordersToday: num(row?.orders_today),
      discountTodayCentavos: num(row?.given_today),
      promoAvgOrderCentavos: numOrNull(row?.promo_avg),
      otherAvgOrderCentavos: numOrNull(row?.other_avg),
    };
  }

  async promo(promoId: string): Promise<(PromoStatusFacts & { type: PromoType }) | null> {
    const [row] = await this.prisma.$queryRaw<PromoRow[]>`
      with b as (${base(new Date())}) select * from b where b.id = ${promoId}::uuid`;
    if (!row) return null;
    return {
      type: row.type,
      isActive: row.is_active,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      redemptions: num(row.redemptions),
      maxRedemptions: row.max_redemptions,
      discountGivenCentavos: num(row.given),
      budgetCentavos: row.budget_centavos,
    };
  }

  async zoneExists(zoneId: string): Promise<boolean> {
    return (await this.prisma.zones.count({ where: { id: zoneId } })) > 0;
  }

  async update(promoId: string, patch: PromoPatch): Promise<boolean> {
    const set = (key: string, value: unknown) => (value === undefined ? {} : { [key]: value });
    const updated = await this.prisma.promos.updateMany({
      where: { id: promoId, owner_id: null },
      data: {
        ...set("description", patch.description),
        ...set("discount_centavos", patch.discountCentavos),
        ...set("discount_bps", patch.discountBps),
        ...set("max_discount_centavos", patch.maxDiscountCentavos),
        ...set("min_subtotal_centavos", patch.minSubtotalCentavos),
        ...set("starts_at", patch.startsAt),
        ...set("ends_at", patch.endsAt),
        ...set("max_redemptions", patch.maxRedemptions),
        ...set("per_user_limit", patch.perUserLimit),
        ...set("budget_centavos", patch.budgetCentavos),
        ...set("zone_id", patch.zoneId),
        updated_at: new Date(),
      },
    });
    return updated.count > 0;
  }

  async setActive(promoId: string, isActive: boolean): Promise<boolean> {
    const updated = await this.prisma.promos.updateMany({
      where: { id: promoId, owner_id: null },
      data: { is_active: isActive, updated_at: new Date() },
    });
    return updated.count > 0;
  }
}
