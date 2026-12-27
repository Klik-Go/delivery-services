import {
  DEFAULT_POINTS_SETTINGS,
  type EarningDue,
  type IPointsLedger,
  type IPointsReader,
  type IPointsSettings,
  type PointsEntry,
  type PointsSettings,
  type PointsTotals,
  type ReversalDue,
} from "@klikgo/core";
import type { PrismaClient } from "@klikgo/db";
import { PointsRolloutSchema } from "@klikgo/types";

/** The flag that holds the earning rate, the tiers and the "Launch points" switch. */
export const POINTS_FLAG = "points";

/**
 * The points ledger (Phase 14.10). Earn rows are claimed with the order's `points_recorded_at`
 * in one transaction; the unique indexes (one earn per order, one reversal per refund) make a
 * second run that reaches the same row change nothing.
 */
export class PrismaPointsLedger implements IPointsLedger, IPointsReader {
  constructor(private readonly prisma: PrismaClient) {}

  async earningsDue(limit: number): Promise<EarningDue[]> {
    const rows = await this.prisma.$queryRaw<
      { order_id: string; customer_id: string; subtotal_centavos: number }[]
    >`
      select o.id as order_id, o.customer_id, o.subtotal_centavos
        from public.orders o
       where o.status = 'delivered' and o.points_recorded_at is null
       order by o.delivered_at, o.id
       limit ${limit}`;
    return rows.map((row) => ({
      orderId: row.order_id,
      customerId: row.customer_id,
      subtotalCentavos: row.subtotal_centavos,
    }));
  }

  async reversalsDue(limit: number): Promise<ReversalDue[]> {
    const rows = await this.prisma.$queryRaw<
      {
        refund_id: string;
        order_id: string;
        customer_id: string;
        refund_centavos: number;
        paid_centavos: number;
        earned_points: number;
        reversed_points: number;
        reversed_centavos: number;
      }[]
    >`
      select r.id as refund_id, r.order_id, e.customer_id, r.amount_centavos as refund_centavos,
             p.amount_centavos as paid_centavos, e.points as earned_points,
             coalesce((select -sum(l.points) from public.points_ledger l
                        where l.order_id = r.order_id and l.kind = 'reverse'), 0)::int as reversed_points,
             coalesce((select sum(l.basis_centavos) from public.points_ledger l
                        where l.order_id = r.order_id and l.kind = 'reverse'), 0)::int as reversed_centavos
        from public.refunds r
        join public.points_ledger e on e.order_id = r.order_id and e.kind = 'earn'
        join public.payments p on p.id = r.payment_id
       where r.status = 'succeeded'
         and not exists (select 1 from public.points_ledger x where x.refund_id = r.id)
       order by r.created_at, r.id
       limit ${limit}`;
    return rows.map((row) => ({
      refundId: row.refund_id,
      orderId: row.order_id,
      customerId: row.customer_id,
      refundCentavos: row.refund_centavos,
      paidCentavos: row.paid_centavos,
      earnedPoints: row.earned_points,
      reversedPoints: row.reversed_points,
      reversedCentavos: row.reversed_centavos,
    }));
  }

  async record(entry: PointsEntry): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const inserted = await tx.$executeRaw`
        insert into public.points_ledger (customer_id, order_id, refund_id, kind, points, basis_centavos)
        values (${entry.customerId}::uuid, ${entry.orderId}::uuid, ${entry.refundId}::uuid,
                ${entry.kind}, ${entry.points}, ${entry.basisCentavos})
        on conflict do nothing`;
      if (inserted === 0) return false;
      if (entry.kind === "earn") {
        await tx.$executeRaw`
          update public.orders set points_recorded_at = now()
           where id = ${entry.orderId}::uuid and points_recorded_at is null`;
      }
      return true;
    });
  }

  async balance(customerId: string): Promise<number> {
    const [row] = await this.prisma.$queryRaw<{ points: bigint }[]>`
      select coalesce(sum(points), 0)::bigint as points
        from public.points_ledger where customer_id = ${customerId}::uuid`;
    return Number(row?.points ?? 0);
  }

  async totals(tiers: {
    readonly silverPoints: number;
    readonly goldPoints: number;
  }): Promise<PointsTotals> {
    const [row] = await this.prisma.$queryRaw<
      {
        customers: number;
        points: bigint;
        silver: number;
        gold: number;
        orders_to_record: number;
        last_recorded_at: Date | null;
      }[]
    >`
      with balances as (
        select customer_id, sum(points)::bigint as points
          from public.points_ledger group by customer_id
      )
      select (select count(*)::int from balances) as customers,
             (select coalesce(sum(points), 0)::bigint from balances) as points,
             (select count(*)::int from balances
               where points >= ${tiers.silverPoints} and points < ${tiers.goldPoints}) as silver,
             (select count(*)::int from balances where points >= ${tiers.goldPoints}) as gold,
             (select count(*)::int from public.orders
               where status = 'delivered' and points_recorded_at is null) as orders_to_record,
             (select max(created_at) from public.points_ledger) as last_recorded_at`;
    return {
      customers: row?.customers ?? 0,
      points: Number(row?.points ?? 0),
      silver: row?.silver ?? 0,
      gold: row?.gold ?? 0,
      ordersToRecord: row?.orders_to_record ?? 0,
      lastRecordedAt: row?.last_recorded_at ?? null,
    };
  }
}

/**
 * The `points` row, cached briefly like the other settings, so a change applies on every server
 * within seconds and at once on the server where the admin saved it (`forget`). A missing or
 * broken row means the suggested numbers with points not launched.
 */
export class PrismaPointsSettings implements IPointsSettings {
  private cache: { at: number; value: PointsSettings } | null = null;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly ttlMs = 10_000,
    private readonly now: () => number = () => Date.now(),
  ) {}

  forget(): void {
    this.cache = null;
  }

  async current(): Promise<PointsSettings> {
    if (this.cache && this.now() - this.cache.at <= this.ttlMs) return this.cache.value;
    const row = await this.prisma.feature_flags.findUnique({
      where: { key: POINTS_FLAG },
      select: { enabled: true, rollout: true },
    });
    const parsed = PointsRolloutSchema.safeParse(row?.rollout ?? null);
    const value: PointsSettings = parsed.success
      ? {
          launched: row?.enabled === true,
          centavosPerPoint: parsed.data.centavos_per_point,
          silverPoints: parsed.data.silver_points,
          goldPoints: parsed.data.gold_points,
        }
      : { ...DEFAULT_POINTS_SETTINGS, launched: row?.enabled === true };
    this.cache = { at: this.now(), value };
    return value;
  }
}
