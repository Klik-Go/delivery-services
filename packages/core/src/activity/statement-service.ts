import type { SessionUser } from "../auth/session-user";
import type { Clock } from "../ports/clock";
import { UnauthorizedError, ValidationError, type AppError } from "../shared/errors";
import { err, ok, type Result } from "../shared/result";
import type { IStatementRenderer, ITransactionRepository, MonthlyStatement } from "./ports";
import {
  SPENDING_MONTHS,
  manilaMonth,
  monthTotals,
  startOfManilaMonth,
} from "./transaction-service";

/** A statement ready to send to the browser. */
export interface StatementFile {
  readonly fileName: string;
  readonly contentType: string;
  readonly bytes: Uint8Array;
}

/** The download name of a month's statement. */
export function statementFileName(month: string): string {
  return `klikgo-statement-${month}.pdf`;
}

/**
 * Monthly statements (Phase 14.9, OPEN_QUESTIONS Q42): the customer downloads one Manila month of
 * Transactions as a file. The month's movements and totals come from the same repository and the
 * same `monthTotals` as the screen, so the two never disagree. Only the signed-in customer's own
 * movements are read (there is no customer id to pass), and only the six months the screen shows
 * can be downloaded. The statement carries no phone number, address or name.
 */
export class StatementService {
  constructor(
    private readonly deps: {
      transactions: ITransactionRepository;
      renderer: IStatementRenderer;
      clock: Clock;
    },
  ) {}

  /** The statement for `month` (`YYYY-MM`, already shape-checked by the caller). */
  async download(
    user: SessionUser | null,
    month: string,
  ): Promise<Result<StatementFile, AppError>> {
    if (!user) return err(new UnauthorizedError());
    const now = this.deps.clock.now();
    const back = this.monthsBack(now, month);
    if (back === null) {
      return err(
        new ValidationError(
          `Statements are available for the last ${String(SPENDING_MONTHS)} months.`,
          [{ path: "month", message: "Outside the months shown in Transactions" }],
        ),
      );
    }

    const periodStart = startOfManilaMonth(now, back);
    const periodEnd = startOfManilaMonth(now, back - 1);
    const records = await this.deps.transactions.since(user.id, periodStart);
    const lines = records
      .filter((record) => manilaMonth(record.at) === month)
      .sort((a, b) => a.at.getTime() - b.at.getTime() || a.id.localeCompare(b.id));
    const totals = monthTotals(month, lines);
    const statement: MonthlyStatement = {
      month,
      periodStart,
      periodEnd,
      lines,
      totals,
      netCentavos: totals.spentCentavos - totals.refundedCentavos,
      generatedAt: now,
    };
    const bytes = await this.deps.renderer.render(statement);
    return ok({
      fileName: statementFileName(month),
      contentType: this.deps.renderer.contentType,
      bytes,
    });
  }

  /** How many months before this one `month` is, or null when the screen doesn't show it. */
  private monthsBack(now: Date, month: string): number | null {
    for (let back = 0; back < SPENDING_MONTHS; back += 1) {
      if (manilaMonth(startOfManilaMonth(now, back)) === month) return back;
    }
    return null;
  }
}
