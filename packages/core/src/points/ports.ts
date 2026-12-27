import type { Centavos } from "../shared/money";

/** Where a customer stands. Everyone with an account is a member; Silver and Gold need points. */
export type PointsTier = "member" | "silver" | "gold";

/**
 * The `points` settings row (Phase 14.10). `launched` is its switch: off, customers see no points
 * anywhere. Points are recorded either way.
 */
export interface PointsSettings {
  readonly launched: boolean;
  /** Item subtotal per point (1,000 centavos = 1 point per ₱10). */
  readonly centavosPerPoint: number;
  readonly silverPoints: number;
  readonly goldPoints: number;
}

/** The suggested numbers (docs/BUILD_PLAN.md Phase 14.10) until the owner sets them. */
export const DEFAULT_POINTS_SETTINGS: PointsSettings = {
  launched: false,
  centavosPerPoint: 1000,
  silverPoints: 500,
  goldPoints: 1500,
};

/** Reads the current settings (cached briefly by the adapter; a change applies without a deploy). */
export interface IPointsSettings {
  current(): Promise<PointsSettings>;
}

/** A delivered order whose points are not recorded yet (live, or from before Phase 14.10). */
export interface EarningDue {
  readonly orderId: string;
  readonly customerId: string;
  readonly subtotalCentavos: Centavos;
}

/** A successful refund of an order that earned points, not yet taken back. */
export interface ReversalDue {
  readonly refundId: string;
  readonly orderId: string;
  readonly customerId: string;
  readonly refundCentavos: Centavos;
  /** What the customer paid for the order (the payment amount). */
  readonly paidCentavos: Centavos;
  /** What the order earned. */
  readonly earnedPoints: number;
  /** Points and money already taken back by earlier refunds of this order. */
  readonly reversedPoints: number;
  readonly reversedCentavos: Centavos;
}

/** One ledger row to write. Reversals carry negative points. */
export interface PointsEntry {
  readonly customerId: string;
  readonly orderId: string;
  readonly refundId: string | null;
  readonly kind: "earn" | "reverse";
  readonly points: number;
  readonly basisCentavos: Centavos;
}

/** What the background job reads and writes. */
export interface IPointsLedger {
  /** Delivered orders without an earn row, oldest delivery first. */
  earningsDue(limit: number): Promise<EarningDue[]>;
  /** Successful refunds of orders with an earn row and no reversal yet, oldest first. */
  reversalsDue(limit: number): Promise<ReversalDue[]>;
  /** Writes the row; false when it was already written (another run got there first). */
  record(entry: PointsEntry): Promise<boolean>;
}

/** Totals for the admin's Settings page. */
export interface PointsTotals {
  /** Customers with at least one ledger row. */
  readonly customers: number;
  /** Sum of every customer's points. */
  readonly points: number;
  readonly silver: number;
  readonly gold: number;
  /** Delivered orders still waiting for the job (the backfill shows here until it is done). */
  readonly ordersToRecord: number;
  readonly lastRecordedAt: Date | null;
}

/** What customers and admins read. */
export interface IPointsReader {
  /** A customer's points: the sum of their rows (0 with none). */
  balance(customerId: string): Promise<number>;
  totals(tiers: {
    readonly silverPoints: number;
    readonly goldPoints: number;
  }): Promise<PointsTotals>;
}
