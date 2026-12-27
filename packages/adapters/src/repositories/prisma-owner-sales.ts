import type {
  IOwnerSalesQuery,
  LostReason,
  OwnerSaleRow,
  OwnerSalesBucket,
  OwnerSalesHour,
  OwnerSalesItem,
  OwnerSalesLost,
  OwnerSalesMoney,
  OwnerSalesOutcomes,
  OwnerSalesPayment,
  OwnerSalesStoreRow,
  TimeRange,
} from "@klikgo/core";
import { Prisma, type PrismaClient } from "@klikgo/db";
import type { OrderStatus, PaymentMethod } from "@klikgo/types";
import { num, numOrNull } from "./console-sql";

/**
 * What the ledger owes the store for each order: its merchant_payable lines, leaving out manual
 * adjustments and payouts (they are booked separately), so the figure matches the payout statement.
 */
const SHARE = Prisma.sql`
  select le.order_id, sum(le.credit_centavos - le.debit_centavos) as share
    from public.ledger_entries le
   where le.account = 'merchant_payable' and le.party_type = 'merchant' and le.order_id is not null
     and not exists (select 1 from public.ledger_entries x
                      where x.txn_id = le.txn_id and x.account in ('manual_adjustments', 'payouts_due'))
   group by le.order_id`;

/**
 * Klik Go's commission on a delivered order, worked out like the console's Sales screen: platform
 * revenue less the customer's fees plus the rider's pay (those pass through Klik Go).
 */
const COMMISSION = Prisma.sql`(
  (select sum(l.credit_centavos - l.debit_centavos) from public.ledger_entries l
    where l.order_id = o.id and l.account = 'platform_revenue')
  - (o.delivery_fee_centavos + o.service_fee_centavos + o.small_order_fee_centavos)
  + coalesce(o.rider_earnings_centavos, 0))`;

const stores = (ids: readonly string[]): Prisma.Sql => Prisma.sql`${[...ids]}::uuid[]`;

interface OutcomeRow {
  placed: bigint;
  accepted: bigint;
  rejected: bigint;
  missed: bigint;
  cancelled: bigint;
  lost: bigint | null;
  prep_median: number | null;
  prep_p90: number | null;
}

interface MoneyRow {
  gross: bigint | null;
  orders: bigint;
  commission: bigint | null;
  earned: bigint | null;
}

/** The merchant owner's sales page (Phase 15.2), limited to the stores the service passes in. */
export class PrismaOwnerSalesQuery implements IOwnerSalesQuery {
  constructor(private readonly prisma: PrismaClient) {}

  async money(ids: readonly string[], range: TimeRange): Promise<OwnerSalesMoney> {
    const [[orders], [adjustments], [refunds]] = await Promise.all([
      this.prisma.$queryRaw<MoneyRow[]>`
        with share as (${SHARE})
        select sum(o.subtotal_centavos) as gross, count(*) as orders,
               sum(greatest(0, ${COMMISSION})) as commission, sum(coalesce(s.share, 0)) as earned
          from public.orders o
          left join share s on s.order_id = o.id
         where o.merchant_id = any(${stores(ids)}) and o.status = 'delivered'
           and o.delivered_at >= ${range.from} and o.delivered_at < ${range.to}`,
      this.prisma.$queryRaw<{ amount: bigint | null }[]>`
        select sum(le.credit_centavos - le.debit_centavos) as amount
          from public.ledger_entries le
         where le.account = 'merchant_payable' and le.party_type = 'merchant'
           and le.party_id = any(${stores(ids)})
           and le.created_at >= ${range.from} and le.created_at < ${range.to}
           and exists (select 1 from public.ledger_entries x
                        where x.txn_id = le.txn_id and x.account = 'manual_adjustments')`,
      this.prisma.$queryRaw<{ amount: bigint | null; count: bigint }[]>`
        select sum(rf.amount_centavos) as amount, count(*) as count
          from public.refunds rf
          join public.orders o on o.id = rf.order_id
         where o.merchant_id = any(${stores(ids)}) and rf.status::text <> 'failed'
           and rf.created_at >= ${range.from} and rf.created_at < ${range.to}`,
    ]);
    return {
      grossCentavos: num(orders?.gross),
      orders: num(orders?.orders),
      commissionCentavos: num(orders?.commission),
      earnedCentavos: num(orders?.earned),
      adjustmentsCentavos: num(adjustments?.amount),
      refundsCentavos: num(refunds?.amount),
      refunds: num(refunds?.count),
    };
  }

  async outcomes(ids: readonly string[], range: TimeRange): Promise<OwnerSalesOutcomes> {
    const [[row], [rating]] = await Promise.all([
      this.prisma.$queryRaw<OutcomeRow[]>`
        select count(*) as placed,
               count(*) filter (where o.accepted_at is not null) as accepted,
               count(*) filter (where o.status = 'rejected') as rejected,
               count(*) filter (where o.status = 'cancelled' and o.cancel_reason = 'merchant_timeout') as missed,
               count(*) filter (where o.status = 'cancelled'
                                  and o.cancel_reason is distinct from 'merchant_timeout') as cancelled,
               sum(o.subtotal_centavos) filter (where o.status in ('rejected', 'cancelled')) as lost,
               percentile_cont(0.5) within group (order by extract(epoch from o.ready_at - o.accepted_at) / 60)
                 filter (where o.ready_at is not null and o.accepted_at is not null) as prep_median,
               percentile_cont(0.9) within group (order by extract(epoch from o.ready_at - o.accepted_at) / 60)
                 filter (where o.ready_at is not null and o.accepted_at is not null) as prep_p90
          from public.orders o
         where o.merchant_id = any(${stores(ids)}) and o.status <> 'awaiting_payment'
           and o.placed_at >= ${range.from} and o.placed_at < ${range.to}`,
      this.prisma.$queryRaw<{ average: Prisma.Decimal | null; count: bigint }[]>`
        select round(avg(r.score), 2) as average, count(*) as count
          from public.ratings r
         where r.target_type = 'merchant' and r.target_id = any(${stores(ids)})
           and r.created_at >= ${range.from} and r.created_at < ${range.to}`,
    ]);
    const minutes = (value: number | null | undefined): number | null =>
      value === null || value === undefined ? null : Math.round(Number(value));
    return {
      placed: num(row?.placed),
      accepted: num(row?.accepted),
      rejected: num(row?.rejected),
      missed: num(row?.missed),
      cancelled: num(row?.cancelled),
      lostCentavos: num(row?.lost),
      prepMedianMinutes: minutes(row?.prep_median),
      prepP90Minutes: minutes(row?.prep_p90),
      ratingAverage:
        rating?.average === null || rating === undefined ? null : Number(rating.average),
      ratings: num(rating?.count),
    };
  }

  async byStore(ids: readonly string[], range: TimeRange): Promise<OwnerSalesStoreRow[]> {
    const names = await this.storeNames(ids);
    // A handful of stores per owner: the same two reads per store keep one set of rules.
    return Promise.all(
      names.map(async (store) => ({
        ...store,
        money: await this.money([store.merchantId], range),
        outcomes: await this.outcomes([store.merchantId], range),
      })),
    );
  }

  async series(
    ids: readonly string[],
    range: TimeRange,
    bucket: "day" | "hour",
  ): Promise<OwnerSalesBucket[]> {
    const unit = bucket === "day" ? Prisma.sql`'day'` : Prisma.sql`'hour'`;
    const rows = await this.prisma.$queryRaw<
      { start: Date; gross: bigint | null; orders: bigint }[]
    >`
      select timezone('Asia/Manila', date_trunc(${unit}, timezone('Asia/Manila', o.delivered_at))) as start,
             sum(o.subtotal_centavos) as gross, count(*) as orders
        from public.orders o
       where o.merchant_id = any(${stores(ids)}) and o.status = 'delivered'
         and o.delivered_at >= ${range.from} and o.delivered_at < ${range.to}
       group by 1 order by 1`;
    return rows.map((row) => ({
      start: row.start,
      grossCentavos: num(row.gross),
      orders: num(row.orders),
    }));
  }

  async hours(ids: readonly string[], range: TimeRange): Promise<OwnerSalesHour[]> {
    const rows = await this.prisma.$queryRaw<{ weekday: number; hour: number; orders: bigint }[]>`
      select (extract(isodow from timezone('Asia/Manila', o.placed_at))::int - 1) as weekday,
             extract(hour from timezone('Asia/Manila', o.placed_at))::int as hour,
             count(*) as orders
        from public.orders o
       where o.merchant_id = any(${stores(ids)}) and o.status = 'delivered'
         and o.delivered_at >= ${range.from} and o.delivered_at < ${range.to}
       group by 1, 2 order by 1, 2`;
    return rows.map((row) => ({ weekday: row.weekday, hour: row.hour, orders: num(row.orders) }));
  }

  async payments(ids: readonly string[], range: TimeRange): Promise<OwnerSalesPayment[]> {
    const rows = await this.prisma.$queryRaw<
      { method: PaymentMethod; orders: bigint; gross: bigint | null }[]
    >`
      select o.payment_method::text as method, count(*) as orders, sum(o.subtotal_centavos) as gross
        from public.orders o
       where o.merchant_id = any(${stores(ids)}) and o.status = 'delivered'
         and o.delivered_at >= ${range.from} and o.delivered_at < ${range.to}
       group by 1 order by 3 desc`;
    return rows.map((row) => ({
      method: row.method,
      orders: num(row.orders),
      grossCentavos: num(row.gross),
    }));
  }

  async items(ids: readonly string[], range: TimeRange, limit: number): Promise<OwnerSalesItem[]> {
    const rows = await this.prisma.$queryRaw<
      { name: string; quantity: bigint; sales: bigint | null }[]
    >`
      select i.name_snapshot as name, sum(i.quantity) as quantity, sum(i.line_total_centavos) as sales
        from public.order_items i
        join public.orders o on o.id = i.order_id
       where o.merchant_id = any(${stores(ids)}) and o.status = 'delivered'
         and o.delivered_at >= ${range.from} and o.delivered_at < ${range.to}
       group by 1 order by 2 desc, 3 desc, 1
       limit ${limit}`;
    return rows.map((row) => ({
      name: row.name,
      quantity: num(row.quantity),
      salesCentavos: num(row.sales),
    }));
  }

  async lost(ids: readonly string[], range: TimeRange): Promise<OwnerSalesLost[]> {
    const rows = await this.prisma.$queryRaw<
      { reason: LostReason; detail: string | null; orders: bigint; subtotal: bigint | null }[]
    >`
      select case when o.status = 'rejected' then 'rejected'
                  when o.cancel_reason = 'merchant_timeout' then 'missed'
                  else 'cancelled' end as reason,
             case when o.status = 'rejected' then o.reject_reason
                  when o.cancel_reason = 'merchant_timeout' then null
                  else o.cancel_reason end as detail,
             count(*) as orders, sum(o.subtotal_centavos) as subtotal
        from public.orders o
       where o.merchant_id = any(${stores(ids)}) and o.status in ('rejected', 'cancelled')
         and o.placed_at >= ${range.from} and o.placed_at < ${range.to}
       group by 1, 2 order by 4 desc`;
    return rows.map((row) => ({
      reason: row.reason,
      detail: row.detail,
      orders: num(row.orders),
      subtotalCentavos: num(row.subtotal),
    }));
  }

  async orders(ids: readonly string[], range: TimeRange, limit: number): Promise<OwnerSaleRow[]> {
    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        code: string;
        store_name: string;
        placed_at: Date;
        delivered_at: Date | null;
        status: OrderStatus;
        items: bigint | null;
        method: PaymentMethod;
        subtotal_centavos: number;
        commission: bigint | null;
        earned: bigint | null;
      }[]
    >`
      with share as (${SHARE})
      select o.id, o.code, m.name as store_name, o.placed_at, o.delivered_at, o.status::text as status,
             (select sum(i.quantity) from public.order_items i where i.order_id = o.id) as items,
             o.payment_method::text as method, o.subtotal_centavos,
             case when o.status = 'delivered' then greatest(0, ${COMMISSION}) end as commission,
             case when o.status = 'delivered' then coalesce(s.share, 0) end as earned
        from public.orders o
        join public.merchants m on m.id = o.merchant_id
        left join share s on s.order_id = o.id
       where o.merchant_id = any(${stores(ids)}) and o.status <> 'awaiting_payment'
         and o.placed_at >= ${range.from} and o.placed_at < ${range.to}
       order by o.placed_at desc, o.id
       limit ${limit}`;
    return rows.map((row) => ({
      orderId: row.id,
      code: row.code,
      storeName: row.store_name,
      placedAt: row.placed_at,
      deliveredAt: row.delivered_at,
      status: row.status,
      items: num(row.items),
      method: row.method,
      subtotalCentavos: row.subtotal_centavos,
      commissionCentavos: numOrNull(row.commission),
      earnedCentavos: numOrNull(row.earned),
    }));
  }

  async storeNames(ids: readonly string[]): Promise<{ merchantId: string; name: string }[]> {
    if (ids.length === 0) return [];
    const rows = await this.prisma.merchants.findMany({
      where: { id: { in: [...ids] } },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
    return rows.map((row) => ({ merchantId: row.id, name: row.name }));
  }
}
