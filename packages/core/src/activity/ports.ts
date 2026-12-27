import type { PaymentMethod } from "@klikgo/types";
import type { NotificationParams, NotificationTemplate } from "../notifications/ports";
import type { Centavos } from "../shared/money";
import type { MonthSpending } from "./transaction-service";

// ---------------------------------------------------------------------------
// Inbox (in-app notifications)
// ---------------------------------------------------------------------------

/** One in-app message as stored (a `notifications` row on the in_app channel). */
export interface InboxRecord {
  readonly id: string;
  readonly template: NotificationTemplate;
  readonly params: NotificationParams;
  readonly orderId: string | null;
  readonly createdAt: Date;
  readonly readAt: Date | null;
}

/** The person's own in-app messages. Every method is scoped to one user id. */
export interface IInboxRepository {
  /** Newest first, strictly older than `before` when given. */
  list(userId: string, before: Date | null, limit: number): Promise<InboxRecord[]>;
  unreadCount(userId: string): Promise<number>;
  /** Marks the given messages (or every unread one) read; returns how many changed. */
  markRead(userId: string, ids: readonly string[] | "all", at: Date): Promise<number>;
}

// ---------------------------------------------------------------------------
// Transactions (money in and out for one customer)
// ---------------------------------------------------------------------------

/** Kinds of money movement the customer sees. */
export const TRANSACTION_KINDS = ["payment", "refund", "reward"] as const;
export type TransactionKind = (typeof TRANSACTION_KINDS)[number];

/** Where a movement stands. */
export type TransactionState = "pending" | "done" | "failed";

/** One movement as the repository reads it from orders, payments, refunds and promos. */
export interface TransactionRecord {
  /** Stable id: `<kind>:<source row id>`. */
  readonly id: string;
  readonly kind: TransactionKind;
  readonly orderId: string;
  readonly orderCode: string;
  /** The store; null for a Pabili order. */
  readonly storeName: string | null;
  readonly method: PaymentMethod | null;
  /** Always positive; the kind says which way it moved. */
  readonly amountCentavos: Centavos;
  /** The rider tip inside a payment (0 for other kinds). */
  readonly tipCentavos: Centavos;
  readonly state: TransactionState;
  readonly at: Date;
}

/** Reads one customer's movements. */
export interface ITransactionRepository {
  /** Every movement at or after `since`, any order. */
  since(customerId: string, since: Date): Promise<TransactionRecord[]>;
}

// ---------------------------------------------------------------------------
// Monthly statements (Phase 14.9)
// ---------------------------------------------------------------------------

/** One Manila month of a customer's money movements, ready to print. */
export interface MonthlyStatement {
  /** `YYYY-MM` in Manila time. */
  readonly month: string;
  /** First instant of the month (Manila midnight on the 1st). */
  readonly periodStart: Date;
  /** First instant of the next month. */
  readonly periodEnd: Date;
  /** Every movement of the month, oldest first; pending and failed ones are listed, not totalled. */
  readonly lines: readonly TransactionRecord[];
  /** The same totals as the month on the Transactions screen. */
  readonly totals: MonthSpending;
  /** Paid minus refunded. */
  readonly netCentavos: Centavos;
  readonly generatedAt: Date;
}

/** Writes a statement as a file (a PDF in production). */
export interface IStatementRenderer {
  readonly contentType: string;
  render(statement: MonthlyStatement): Promise<Uint8Array>;
}
