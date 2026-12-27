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

/**
 * One month's totals from its movements. Only completed movements count; payments include their
 * tips. The Transactions screen and the monthly statement both use this, so they always agree.
 */
export function monthTotals(month: string, records: readonly TransactionRecord[]): MonthSpending {
  let spentCentavos = 0;
  let refundedCentavos = 0;
  let savedCentavos = 0;
  let tipsCentavos = 0;
  let orders = 0;
  for (const record of records) {
    if (record.state !== "done" || manilaMonth(record.at) !== month) continue;
    if (record.kind === "payment") {
      spentCentavos += record.amountCentavos;
      tipsCentavos += record.tipCentavos;
      orders += 1;
    } else if (record.kind === "refund") {
      refundedCentavos += record.amountCentavos;
    } else {
      savedCentavos += record.amountCentavos;
    }
  }
  return { month, spentCentavos, refundedCentavos, savedCentavos, tipsCentavos, orders };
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

    const months: MonthSpending[] = [];
    for (let back = SPENDING_MONTHS - 1; back >= 0; back -= 1) {
      months.push(monthTotals(manilaMonth(startOfManilaMonth(now, back)), records));
    }

    const items = records
      .filter((record) => matches(record, filter))
      .sort((a, b) => b.at.getTime() - a.at.getTime() || a.id.localeCompare(b.id));
    return ok({ filter, items, months });
  }
}
