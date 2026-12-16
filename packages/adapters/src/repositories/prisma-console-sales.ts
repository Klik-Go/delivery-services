import type {
  ConsoleSalesFilter,
  ConsoleSalesRow,
  IConsoleSalesQuery,
  PageWindow,
  SalesBucket,
  SalesFigures,
  ZoneScope,
} from "@klikgo/core";
import { Prisma, type PrismaClient } from "@klikgo/db";
import type { ConsoleSalesTab, OrderStatus, PaymentMethod, PaymentStatus } from "@klikgo/types";
import { equalsFilter, num, numOrNull, searchFilter, shortCode, zoneFilter } from "./console-sql";

/** Orders that never became a sale: never paid, or called off before the store made them. */
const NOT_SALES: OrderStatus[] = ["awaiting_payment", "rejected", "cancelled"];

/** Gross as the overview counts it: what was charged before tips and discounts. */
const GROSS = Prisma.sql`(o.subtotal_centavos + o.delivery_fee_centavos + o.service_fee_centavos
  + o.small_order_fee_centavos)`;

function saleTab(tab: ConsoleSalesTab): Prisma.Sql {
  switch (tab) {
    case "all":
    case "adjustments":
      return Prisma.sql`true`;
    case "paid":
      return Prisma.sql`o.payment_status = 'paid'`;
    case "pending":
      return Prisma.sql`o.payment_status in ('pending', 'processing')`;
    case "refunded":
      return Prisma.sql`o.payment_status in ('refunded', 'partially_refunded')`;
  }
}

interface SaleRow {
  kind: "order";
  id: string;
  ref_id: string;
  code: string;
  merchant_name: string;
  zone_name: string;
  at: Date | null;
  total_centavos: number;
  commission: bigint | null;
  refunded: bigint;
  method: PaymentMethod;
  status: PaymentStatus;
}

interface AdjustmentRow {
  kind: "adjustment";
  id: string;
  number: number;
  party_type: "merchant" | "rider";
  party_id: string;
  party_name: string | null;
  order_code: string | null;
  amount_centavos: number;
  reason: string;
  at: Date;
  created_by_name: string | null;
  reverses_number: number | null;
  reversed_by_number: number | null;
}

const adjustmentCode = (n: number | null): string | null =>
  n === null ? null : `ADJ-${String(n)}`;

/**
 * The Sales screen's read model. A "sale" is an order past checkout with its payment status; its
 * commission is worked out from the delivery settlement in the ledger (platform revenue, less
 * the fees, plus the rider's pay), so it is only known once the order is delivered. Adjustments
 * come from ledger_adjustments with the store's or rider's name.
 */
export class PrismaConsoleSales implements IConsoleSalesQuery {
  constructor(private readonly prisma: PrismaClient) {}

  private readonly saleFrom = Prisma.sql`
    from public.orders o
    join public.zones z on z.id = o.zone_id
    join private.order_pickups m on m.order_id = o.id
    left join lateral (
      select p.id from public.payments p where p.order_id = o.id order by p.created_at desc limit 1
    ) pay on true`;

  private saleWhere(filter: Omit<ConsoleSalesFilter, "tab">): Prisma.Sql {
    // Past checkout; a called-off order stays listed only when money moved (paid or refunded).
    return Prisma.sql`o.status <> 'awaiting_payment'
      and not (o.status in ('cancelled', 'rejected') and o.payment_status in ('pending', 'failed'))
      and ${zoneFilter(Prisma.sql`o.zone_id`, filter.scope)}
      and ${equalsFilter(Prisma.sql`o.payment_method`, filter.method)}
      and ${searchFilter(filter.q, [
        Prisma.sql`o.code`,
        Prisma.sql`m.name`,
        Prisma.sql`('TX-' || upper(left(coalesce(pay.id, o.id)::text, 8)))`,
      ])}`;
  }

  private readonly adjustmentFrom = Prisma.sql`
    from public.ledger_adjustments a
    left join public.merchants am on a.party_type = 'merchant' and am.id = a.party_id
    left join public.riders ar on a.party_type = 'rider' and ar.id = a.party_id
    left join public.profiles arp on arp.id = ar.user_id
    left join public.orders ao on ao.id = a.order_id
    left join public.ledger_adjustments rev on rev.id = a.reverses_id
    left join public.ledger_adjustments rby on rby.reverses_id = a.id
    left join public.profiles cb on cb.id = a.created_by`;

  private adjustmentWhere(filter: Omit<ConsoleSalesFilter, "tab">): Prisma.Sql {
    const zone =
      filter.scope === "all"
        ? Prisma.sql`true`
        : zoneFilter(Prisma.sql`coalesce(am.zone_id, ar.zone_id)`, filter.scope);
    // Adjustments carry no payment method: a method filter hides them.
    const method = filter.method === undefined ? Prisma.sql`true` : Prisma.sql`false`;
    return Prisma.sql`${zone} and ${method} and ${searchFilter(filter.q, [
      Prisma.sql`('ADJ-' || a.number::text)`,
      Prisma.sql`coalesce(am.name, arp.full_name)`,
      Prisma.sql`ao.code`,
    ])}`;
  }

  async rows(filter: ConsoleSalesFilter, window: PageWindow): Promise<ConsoleSalesRow[]> {
    const sales = Prisma.sql`
      select 'order' as kind, o.id, coalesce(pay.id, o.id) as ref_id, o.code,
             m.name as merchant_name, z.name as zone_name,
             coalesce(o.placed_at, o.created_at) as at, o.total_centavos,
             (select sum(l.credit_centavos - l.debit_centavos) from public.ledger_entries l
               where l.order_id = o.id and l.account = 'platform_revenue')
               - (o.delivery_fee_centavos + o.service_fee_centavos + o.small_order_fee_centavos)
               + coalesce(o.rider_earnings_centavos, 0) as commission,
             (select coalesce(sum(rf.amount_centavos), 0) from public.refunds rf
               where rf.order_id = o.id and rf.status::text <> 'failed') as refunded,
             o.payment_method::text as method, o.payment_status::text as status
        ${this.saleFrom}
       where ${this.saleWhere(filter)} and ${saleTab(filter.tab)}`;
    const adjustments = Prisma.sql`
      select 'adjustment' as kind, a.id, a.number, a.party_type::text as party_type, a.party_id,
             coalesce(am.name, arp.full_name) as party_name, ao.code as order_code,
             a.amount_centavos, a.reason, a.created_at as at, cb.full_name as created_by_name,
             rev.number as reverses_number, rby.number as reversed_by_number
        ${this.adjustmentFrom}
       where ${this.adjustmentWhere(filter)}`;

    if (filter.tab === "adjustments") {
      const rows = await this.prisma.$queryRaw<AdjustmentRow[]>`
        ${adjustments} order by a.created_at desc, a.number desc
        limit ${window.limit} offset ${window.offset}`;
      return rows.map((row) => this.adjustment(row));
    }
    if (filter.tab !== "all") {
      const rows = await this.prisma.$queryRaw<SaleRow[]>`
        ${sales} order by at desc, o.code desc limit ${window.limit} offset ${window.offset}`;
      return rows.map((row) => this.sale(row));
    }
    // "All" interleaves both by time: page over ids first, then load each kind.
    const page = await this.prisma.$queryRaw<{ kind: "order" | "adjustment"; id: string }[]>`
      select kind, id from (
        select 'order' as kind, o.id, coalesce(o.placed_at, o.created_at) as at
          ${this.saleFrom} where ${this.saleWhere(filter)}
        union all
        select 'adjustment' as kind, a.id, a.created_at as at
          ${this.adjustmentFrom} where ${this.adjustmentWhere(filter)}
      ) everything
      order by at desc, id desc
      limit ${window.limit} offset ${window.offset}`;
    const orderIds = page.filter((p) => p.kind === "order").map((p) => p.id);
    const adjustmentIds = page.filter((p) => p.kind === "adjustment").map((p) => p.id);
    const [saleRows, adjustmentRows] = await Promise.all([
      orderIds.length
        ? this.prisma.$queryRaw<SaleRow[]>`${sales} and o.id = any(${orderIds}::uuid[])`
        : Promise.resolve([]),
      adjustmentIds.length
        ? this.prisma.$queryRaw<AdjustmentRow[]>`${adjustments}
            and a.id = any(${adjustmentIds}::uuid[])`
        : Promise.resolve([]),
    ]);
    const byId = new Map<string, ConsoleSalesRow>([
      ...saleRows.map((row) => [row.id, this.sale(row)] as const),
      ...adjustmentRows.map((row) => [row.id, this.adjustment(row)] as const),
    ]);
    return page.flatMap((p) => {
      const row = byId.get(p.id);
      return row ? [row] : [];
    });
  }

  async counts(filter: Omit<ConsoleSalesFilter, "tab">): Promise<Record<ConsoleSalesTab, number>> {
    const [[sales], [adjustments]] = await Promise.all([
      this.prisma.$queryRaw<{ all: bigint; paid: bigint; pending: bigint; refunded: bigint }[]>`
        select count(*) as all,
               count(*) filter (where ${saleTab("paid")}) as paid,
               count(*) filter (where ${saleTab("pending")}) as pending,
               count(*) filter (where ${saleTab("refunded")}) as refunded
          ${this.saleFrom} where ${this.saleWhere(filter)}`,
      this.prisma.$queryRaw<{ count: bigint }[]>`
        select count(*) as count ${this.adjustmentFrom} where ${this.adjustmentWhere(filter)}`,
    ]);
    const adjustmentCount = num(adjustments?.count);
    return {
      all: num(sales?.all) + adjustmentCount,
      paid: num(sales?.paid),
      pending: num(sales?.pending),
      refunded: num(sales?.refunded),
      adjustments: adjustmentCount,
    };
  }

  async figures(scope: ZoneScope, from: Date, to: Date): Promise<SalesFigures> {
    const [[orders], [refunds]] = await Promise.all([
      this.prisma.$queryRaw<{ gross: bigint | null; orders: bigint; commission: bigint | null }[]>`
        select sum(${GROSS}) as gross, count(*) as orders,
               sum((select sum(l.credit_centavos - l.debit_centavos) from public.ledger_entries l
                     where l.order_id = o.id and l.account = 'platform_revenue')
                   - (o.delivery_fee_centavos + o.service_fee_centavos + o.small_order_fee_centavos)
                   + coalesce(o.rider_earnings_centavos, 0)) filter (where o.status = 'delivered') as commission
          from public.orders o
         where o.status::text <> all(${NOT_SALES})
           and o.placed_at >= ${from} and o.placed_at < ${to}
           and ${zoneFilter(Prisma.sql`o.zone_id`, scope)}`,
      this.prisma.$queryRaw<{ amount: bigint | null; count: bigint }[]>`
        select sum(rf.amount_centavos) as amount, count(*) as count
          from public.refunds rf
          join public.orders o on o.id = rf.order_id
         where rf.status::text <> 'failed'
           and rf.created_at >= ${from} and rf.created_at < ${to}
           and ${zoneFilter(Prisma.sql`o.zone_id`, scope)}`,
    ]);
    return {
      grossCentavos: num(orders?.gross),
      orders: num(orders?.orders),
      commissionCentavos: num(orders?.commission),
      refundsCentavos: num(refunds?.amount),
      refunds: num(refunds?.count),
    };
  }

  async series(
    scope: ZoneScope,
    from: Date,
    to: Date,
    bucket: "day" | "hour",
  ): Promise<readonly SalesBucket[]> {
    const unit = bucket === "day" ? Prisma.sql`'day'` : Prisma.sql`'hour'`;
    const rows = await this.prisma.$queryRaw<{ start: Date; gross: bigint | null }[]>`
      select timezone('Asia/Manila', date_trunc(${unit}, timezone('Asia/Manila', o.placed_at)))
               as start,
             sum(${GROSS}) as gross
        from public.orders o
       where o.status::text <> all(${NOT_SALES})
         and o.placed_at >= ${from} and o.placed_at < ${to}
         and ${zoneFilter(Prisma.sql`o.zone_id`, scope)}
       group by 1 order by 1`;
    return rows.map((row) => ({ start: row.start, grossCentavos: num(row.gross) }));
  }

  private sale(row: SaleRow): ConsoleSalesRow {
    const commission = numOrNull(row.commission);
    return {
      kind: "order",
      id: row.id,
      reference: shortCode("TX", row.ref_id),
      orderCode: row.code,
      merchantName: row.merchant_name,
      zoneName: row.zone_name,
      placedAt: row.at,
      totalCentavos: row.total_centavos,
      commissionCentavos: commission === null ? null : Math.max(0, commission),
      refundedCentavos: num(row.refunded),
      method: row.method,
      status: row.status,
    };
  }

  private adjustment(row: AdjustmentRow): ConsoleSalesRow {
    return {
      kind: "adjustment",
      id: row.id,
      reference: `ADJ-${String(row.number)}`,
      partyType: row.party_type,
      partyId: row.party_id,
      partyName: row.party_name ?? "—",
      orderCode: row.order_code,
      amountCentavos: row.amount_centavos,
      reason: row.reason,
      createdAt: row.at,
      createdByName: row.created_by_name,
      reversesReference: adjustmentCode(row.reverses_number),
      reversedByReference: adjustmentCode(row.reversed_by_number),
    };
  }
}
