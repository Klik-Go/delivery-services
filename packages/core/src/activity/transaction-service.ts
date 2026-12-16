import type { TransactionFilter } from "@klikgo/types";
import type { SessionUser } from "../auth/session-user";
import type { Clock } from "../ports/clock";
import { UnauthorizedError, type AppError } from "../shared/errors";
import type { Centavos } from "../shared/money";
import { err, ok, type Result } from "../shared/result";
import type { ITransactionRepository, TransactionRecord } from "./ports";

/** Months shown in the spending chart, this one included. */
export const SPENDING_MONTHS = 6;

/** Philippine time has no daylight saving: Manila is always UTC+8. */
const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;

/** One month of the chart, keyed `YYYY-MM` in Manila time. */
export interface MonthSpending {
  readonly month: string;
  /** Completed payments, tips included. */
  readonly spentCentavos: Centavos;
  readonly refundedCentavos: Centavos;
  /** Promo and voucher discounts. */
  readonly savedCentavos: Centavos;
  readonly tipsCentavos: Centavos;
  /** Orders paid for that month. */
  readonly orders: number;
}

/** The Transactions screen: the filtered list, newest first, and six months of totals. */
export interface TransactionHistory {
  readonly filter: TransactionFilter;
  readonly items: readonly TransactionRecord[];
  /** Oldest month first, ending with this month. */
  readonly months: readonly MonthSpending[];
}

/** `YYYY-MM` of an instant in Manila time. */
export function manilaMonth(instant: Date): string {
  const shifted = new Date(instant.getTime() + MANILA_OFFSET_MS);
  return `${String(shifted.getUTCFullYear())}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** The first instant of the Manila month `back` months before the month of `now`. */
export function startOfManilaMonth(now: Date, back: number): Date {
  const shifted = new Date(now.getTime() + MANILA_OFFSET_MS);
  return new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth() - back, 1) - MANILA_OFFSET_MS,
  );
}

function matches(record: TransactionRecord, filter: TransactionFilter): boolean {
  switch (filter) {
    case "all":
      return true;
    case "payments":
      return record.kind === "payment";
    case "refunds":
      return record.kind === "refund";
    case "rewards":
      return record.kind === "reward";
    case "tips":
      return record.kind === "payment" && record.tipCentavos > 0;
  }
}

/**
 * The customer's money history (docs/BUSINESS.md §9.1 transactions): what they paid, what came
 * back as refunds, what promos and rewards saved them, and the tips they gave riders, over the
 * last six months in Manila time. Read-only; nothing here moves money.
 */
export class TransactionService {
  constructor(private readonly deps: { transactions: ITransactionRepository; clock: Clock }) {}

  async history(
    user: SessionUser | null,
    filter: TransactionFilter,
  ): Promise<Result<TransactionHistory, AppError>> {
    if (!user) return err(new UnauthorizedError());
    const now = this.deps.clock.now();
    const since = startOfManilaMonth(now, SPENDING_MONTHS - 1);
    const records = await this.deps.transactions.since(user.id, since);

    const months = new Map<string, { -readonly [K in keyof MonthSpending]: MonthSpending[K] }>();
    for (let back = SPENDING_MONTHS - 1; back >= 0; back -= 1) {
      const month = manilaMonth(startOfManilaMonth(now, back));
      months.set(month, {
        month,
        spentCentavos: 0,
        refundedCentavos: 0,
        savedCentavos: 0,
        tipsCentavos: 0,
        orders: 0,
      });
    }
    for (const record of records) {
      const bucket = months.get(manilaMonth(record.at));
      if (!bucket || record.state !== "done") continue;
      if (record.kind === "payment") {
        bucket.spentCentavos += record.amountCentavos;
        bucket.tipsCentavos += record.tipCentavos;
        bucket.orders += 1;
      } else if (record.kind === "refund") {
        bucket.refundedCentavos += record.amountCentavos;
      } else {
        bucket.savedCentavos += record.amountCentavos;
      }
    }

    const items = records
      .filter((record) => matches(record, filter))
      .sort((a, b) => b.at.getTime() - a.at.getTime() || a.id.localeCompare(b.id));
    return ok({ filter, items, months: [...months.values()] });
  }
}
