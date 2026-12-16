import type { PaymentMethod } from "@klikgo/types";
import type { NotificationParams, NotificationTemplate } from "../notifications/ports";
import type { Centavos } from "../shared/money";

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
