import type { OrderStatus, PaymentMethod } from "@klikgo/types";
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
} from "../merchant/owner-sales-service";

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const MANILA_OFFSET_MS = 8 * HOUR_MS;

/** An order as the fake keeps it: what the ledger and order tables would hold. */
export interface FakeSaleOrder {
  readonly id: string;
  readonly code: string;
  readonly merchantId: string;
  readonly status: OrderStatus;
  readonly method: PaymentMethod;
  readonly placedAt: Date;
  readonly acceptedAt?: Date;
  readonly readyAt?: Date;
  readonly deliveredAt?: Date;
  readonly subtotalCentavos: number;
  /** Set once delivered. */
  readonly commissionCentavos?: number;
  readonly earnedCentavos?: number;
  readonly items: readonly { name: string; quantity: number; lineCentavos: number }[];
  readonly rejectReason?: string;
  readonly cancelReason?: string;
}

const within = (at: Date | undefined, range: TimeRange): boolean =>
  at !== undefined && at >= range.from && at < range.to;

const quantile = (values: readonly number[], q: number): number | null => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return sorted.at(index) ?? null;
};

/** The owner's sales in memory, with the same rules as the Prisma query. */
export class InMemoryOwnerSalesQuery implements IOwnerSalesQuery {
  readonly stores = new Map<string, string>();
  /** The orders (a field named `orders` would hide the method). */
  readonly sales: FakeSaleOrder[] = [];
  readonly adjustments: { merchantId: string; amountCentavos: number; at: Date }[] = [];
  readonly refunds: { merchantId: string; amountCentavos: number; at: Date }[] = [];
  readonly ratings: { merchantId: string; score: number; at: Date }[] = [];

  private delivered(stores: readonly string[], range: TimeRange): FakeSaleOrder[] {
    return this.sales.filter(
      (o) =>
        stores.includes(o.merchantId) && o.status === "delivered" && within(o.deliveredAt, range),
    );
  }

  private placed(stores: readonly string[], range: TimeRange): FakeSaleOrder[] {
    return this.sales.filter(
      (o) =>
        stores.includes(o.merchantId) &&
        o.status !== "awaiting_payment" &&
        within(o.placedAt, range),
    );
  }

  private lostReason(order: FakeSaleOrder): LostReason | null {
    if (order.status === "rejected") return "rejected";
    if (order.status !== "cancelled") return null;
    return order.cancelReason === "merchant_timeout" ? "missed" : "cancelled";
  }

  money(stores: readonly string[], range: TimeRange): Promise<OwnerSalesMoney> {
    const delivered = this.delivered(stores, range);
    const sum = (values: number[]): number => values.reduce((a, b) => a + b, 0);
    const refunds = this.refunds.filter(
      (r) => stores.includes(r.merchantId) && within(r.at, range),
    );
    return Promise.resolve({
      grossCentavos: sum(delivered.map((o) => o.subtotalCentavos)),
      orders: delivered.length,
      commissionCentavos: sum(delivered.map((o) => o.commissionCentavos ?? 0)),
      earnedCentavos: sum(delivered.map((o) => o.earnedCentavos ?? 0)),
      adjustmentsCentavos: sum(
        this.adjustments
          .filter((a) => stores.includes(a.merchantId) && within(a.at, range))
          .map((a) => a.amountCentavos),
      ),
      refundsCentavos: sum(refunds.map((r) => r.amountCentavos)),
      refunds: refunds.length,
    });
  }

  outcomes(stores: readonly string[], range: TimeRange): Promise<OwnerSalesOutcomes> {
    const placed = this.placed(stores, range);
    const reasons = placed.map((o) => this.lostReason(o));
    const prep = placed.flatMap((o) =>
      o.acceptedAt && o.readyAt ? [(o.readyAt.getTime() - o.acceptedAt.getTime()) / 60_000] : [],
    );
    const ratings = this.ratings.filter(
      (r) => stores.includes(r.merchantId) && within(r.at, range),
    );
    return Promise.resolve({
      placed: placed.length,
      accepted: placed.filter((o) => o.acceptedAt !== undefined).length,
      rejected: reasons.filter((r) => r === "rejected").length,
      missed: reasons.filter((r) => r === "missed").length,
      cancelled: reasons.filter((r) => r === "cancelled").length,
      lostCentavos: placed
        .filter((_, i) => reasons[i] !== null)
        .reduce((sum, o) => sum + o.subtotalCentavos, 0),
      prepMedianMinutes: quantile(prep, 0.5),
      prepP90Minutes: quantile(prep, 0.9),
      ratingAverage:
        ratings.length > 0
          ? Math.round((ratings.reduce((s, r) => s + r.score, 0) / ratings.length) * 100) / 100
          : null,
      ratings: ratings.length,
    });
  }

  async byStore(stores: readonly string[], range: TimeRange): Promise<OwnerSalesStoreRow[]> {
    return Promise.all(
      stores
        .filter((id) => this.stores.has(id))
        .map(async (id) => ({
          merchantId: id,
          name: this.stores.get(id) ?? id,
          money: await this.money([id], range),
          outcomes: await this.outcomes([id], range),
        })),
    );
  }

  series(
    stores: readonly string[],
    range: TimeRange,
    bucket: "day" | "hour",
  ): Promise<OwnerSalesBucket[]> {
    const step = bucket === "hour" ? HOUR_MS : DAY_MS;
    const buckets = new Map<number, { grossCentavos: number; orders: number }>();
    for (const order of this.delivered(stores, range)) {
      const at = (order.deliveredAt ?? order.placedAt).getTime() + MANILA_OFFSET_MS;
      const start = at - (at % step) - MANILA_OFFSET_MS;
      const current = buckets.get(start) ?? { grossCentavos: 0, orders: 0 };
      buckets.set(start, {
        grossCentavos: current.grossCentavos + order.subtotalCentavos,
        orders: current.orders + 1,
      });
    }
    return Promise.resolve(
      [...buckets]
        .sort(([a], [b]) => a - b)
        .map(([start, value]) => ({ start: new Date(start), ...value })),
    );
  }

  hours(stores: readonly string[], range: TimeRange): Promise<OwnerSalesHour[]> {
    const cells = new Map<string, OwnerSalesHour>();
    for (const order of this.delivered(stores, range)) {
      const local = new Date(order.placedAt.getTime() + MANILA_OFFSET_MS);
      const weekday = (local.getUTCDay() + 6) % 7;
      const hour = local.getUTCHours();
      const key = `${String(weekday)}:${String(hour)}`;
      cells.set(key, { weekday, hour, orders: (cells.get(key)?.orders ?? 0) + 1 });
    }
    return Promise.resolve([...cells.values()]);
  }

  payments(stores: readonly string[], range: TimeRange): Promise<OwnerSalesPayment[]> {
    const methods = new Map<PaymentMethod, OwnerSalesPayment>();
    for (const order of this.delivered(stores, range)) {
      const current = methods.get(order.method) ?? {
        method: order.method,
        orders: 0,
        grossCentavos: 0,
      };
      methods.set(order.method, {
        method: order.method,
        orders: current.orders + 1,
        grossCentavos: current.grossCentavos + order.subtotalCentavos,
      });
    }
    return Promise.resolve([...methods.values()].sort((a, b) => b.grossCentavos - a.grossCentavos));
  }

  items(stores: readonly string[], range: TimeRange, limit: number): Promise<OwnerSalesItem[]> {
    const items = new Map<string, OwnerSalesItem>();
    for (const order of this.delivered(stores, range)) {
      for (const item of order.items) {
        const current = items.get(item.name) ?? { name: item.name, quantity: 0, salesCentavos: 0 };
        items.set(item.name, {
          name: item.name,
          quantity: current.quantity + item.quantity,
          salesCentavos: current.salesCentavos + item.lineCentavos,
        });
      }
    }
    return Promise.resolve(
      [...items.values()]
        .sort((a, b) => b.quantity - a.quantity || b.salesCentavos - a.salesCentavos)
        .slice(0, limit),
    );
  }

  lost(stores: readonly string[], range: TimeRange): Promise<OwnerSalesLost[]> {
    const rows = new Map<string, OwnerSalesLost>();
    for (const order of this.placed(stores, range)) {
      const reason = this.lostReason(order);
      if (!reason) continue;
      const detail =
        reason === "rejected"
          ? (order.rejectReason ?? null)
          : reason === "cancelled"
            ? (order.cancelReason ?? null)
            : null;
      const key = `${reason}:${detail ?? ""}`;
      const current = rows.get(key) ?? { reason, detail, orders: 0, subtotalCentavos: 0 };
      rows.set(key, {
        ...current,
        orders: current.orders + 1,
        subtotalCentavos: current.subtotalCentavos + order.subtotalCentavos,
      });
    }
    return Promise.resolve(
      [...rows.values()].sort((a, b) => b.subtotalCentavos - a.subtotalCentavos),
    );
  }

  orders(stores: readonly string[], range: TimeRange, limit: number): Promise<OwnerSaleRow[]> {
    return Promise.resolve(
      this.placed(stores, range)
        .sort((a, b) => b.placedAt.getTime() - a.placedAt.getTime())
        .slice(0, limit)
        .map((o) => ({
          orderId: o.id,
          code: o.code,
          storeName: this.stores.get(o.merchantId) ?? o.merchantId,
          placedAt: o.placedAt,
          deliveredAt: o.deliveredAt ?? null,
          status: o.status,
          items: o.items.reduce((sum, item) => sum + item.quantity, 0),
          method: o.method,
          subtotalCentavos: o.subtotalCentavos,
          commissionCentavos: o.status === "delivered" ? (o.commissionCentavos ?? 0) : null,
          earnedCentavos: o.status === "delivered" ? (o.earnedCentavos ?? 0) : null,
        })),
    );
  }

  storeNames(stores: readonly string[]): Promise<{ merchantId: string; name: string }[]> {
    return Promise.resolve(
      stores.flatMap((id) => {
        const name = this.stores.get(id);
        return name ? [{ merchantId: id, name }] : [];
      }),
    );
  }
}
