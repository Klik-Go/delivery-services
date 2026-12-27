import { z } from "zod";

// ---------------------------------------------------------------------------
// Notification inbox
// ---------------------------------------------------------------------------

/** GET /api/notifications?before=…: the inbox, newest first, a page at a time. */
export const InboxQuerySchema = z.object({
  before: z.iso.datetime({ offset: true }).optional(),
});

/** POST /api/notifications/read: mark some messages read, or all of them. */
export const InboxReadSchema = z.union([
  z.object({ all: z.literal(true) }).strict(),
  z.object({ ids: z.array(z.uuid()).min(1).max(100) }).strict(),
]);
export type InboxReadInput = z.infer<typeof InboxReadSchema>;

// ---------------------------------------------------------------------------
// Transactions
// ---------------------------------------------------------------------------

/** The list filter on the Transactions screen. */
export const TRANSACTION_FILTERS = ["all", "payments", "refunds", "rewards", "tips"] as const;
export const TransactionFilterSchema = z.enum(TRANSACTION_FILTERS);
export type TransactionFilter = z.infer<typeof TransactionFilterSchema>;

/** GET /api/transactions?filter=…: six months of money in and out. */
export const TransactionQuerySchema = z.object({
  filter: TransactionFilterSchema.default("all"),
});

/** GET /api/transactions/statements/:month — a Manila month as `YYYY-MM`. */
export const StatementMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use a month like 2026-12");
