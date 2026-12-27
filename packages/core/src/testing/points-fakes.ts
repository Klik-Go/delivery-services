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
} from "../points/ports";
import { tierFor } from "../points/points-service";

/** A delivered order as the points job sees it. */
export interface MemoryPointsOrder {
  readonly id: string;
  readonly customerId: string;
  readonly subtotalCentavos: number;
  readonly paidCentavos: number;
  readonly deliveredAt: Date;
}

/** A successful refund of one of those orders. */
export interface MemoryPointsRefund {
  readonly id: string;
  readonly orderId: string;
  readonly amountCentavos: number;
  readonly createdAt: Date;
}

/** The points ledger in memory, with the same once-only rules as the database. */
export class InMemoryPointsLedger implements IPointsLedger, IPointsReader {
  readonly orders: MemoryPointsOrder[] = [];
  readonly refunds: MemoryPointsRefund[] = [];
  readonly entries: (PointsEntry & { readonly createdAt: Date })[] = [];

  constructor(private readonly now: () => Date = () => new Date()) {}

  private earnOf(orderId: string): PointsEntry | undefined {
    return this.entries.find((e) => e.kind === "earn" && e.orderId === orderId);
  }

  earningsDue(limit: number): Promise<EarningDue[]> {
    return Promise.resolve(
      this.orders
        .filter((o) => !this.earnOf(o.id))
        .sort((a, b) => a.deliveredAt.getTime() - b.deliveredAt.getTime())
        .slice(0, limit)
        .map((o) => ({
          orderId: o.id,
          customerId: o.customerId,
          subtotalCentavos: o.subtotalCentavos,
        })),
    );
  }

  reversalsDue(limit: number): Promise<ReversalDue[]> {
    const due: ReversalDue[] = [];
    const refunds = [...this.refunds].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    for (const refund of refunds) {
      const earn = this.earnOf(refund.orderId);
      const order = this.orders.find((o) => o.id === refund.orderId);
      if (!earn || !order || this.entries.some((e) => e.refundId === refund.id)) continue;
      const earlier = this.entries.filter(
        (e) => e.kind === "reverse" && e.orderId === refund.orderId,
      );
      due.push({
        refundId: refund.id,
        orderId: refund.orderId,
        customerId: order.customerId,
        refundCentavos: refund.amountCentavos,
        paidCentavos: order.paidCentavos,
        earnedPoints: earn.points,
        reversedPoints: -earlier.reduce((sum, e) => sum + e.points, 0),
        reversedCentavos: earlier.reduce((sum, e) => sum + e.basisCentavos, 0),
      });
      if (due.length >= limit) break;
    }
    return Promise.resolve(due);
  }

  record(entry: PointsEntry): Promise<boolean> {
    const duplicate =
      entry.kind === "earn"
        ? this.earnOf(entry.orderId) !== undefined
        : this.entries.some((e) => e.refundId === entry.refundId);
    if (duplicate) return Promise.resolve(false);
    this.entries.push({ ...entry, createdAt: this.now() });
    return Promise.resolve(true);
  }

  balance(customerId: string): Promise<number> {
    return Promise.resolve(
      this.entries.filter((e) => e.customerId === customerId).reduce((s, e) => s + e.points, 0),
    );
  }

  totals(tiers: {
    readonly silverPoints: number;
    readonly goldPoints: number;
  }): Promise<PointsTotals> {
    const byCustomer = new Map<string, number>();
    for (const e of this.entries) {
      byCustomer.set(e.customerId, (byCustomer.get(e.customerId) ?? 0) + e.points);
    }
    const balances = [...byCustomer.values()];
    const last = this.entries.at(-1);
    return Promise.resolve({
      customers: byCustomer.size,
      points: balances.reduce((s, p) => s + p, 0),
      silver: balances.filter((p) => tierFor(p, tiers) === "silver").length,
      gold: balances.filter((p) => tierFor(p, tiers) === "gold").length,
      ordersToRecord: this.orders.filter((o) => !this.earnOf(o.id)).length,
      lastRecordedAt: last ? last.createdAt : null,
    });
  }
}

/** The points settings, changed by tests. */
export class FakePointsSettings implements IPointsSettings {
  value: PointsSettings;

  constructor(value: Partial<PointsSettings> = {}) {
    this.value = { ...DEFAULT_POINTS_SETTINGS, ...value };
  }

  current(): Promise<PointsSettings> {
    return Promise.resolve(this.value);
  }
}
