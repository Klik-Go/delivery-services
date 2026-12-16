import type { CsvFile } from "../finance/payout-service";
import { payoutsCsv } from "./exports";
import type { ConsolePayoutTab, ConsolePayoutsQuery } from "@klikgo/types";
import type { SessionUser } from "../auth/session-user";
import type { PayoutMethod, PayoutParty, PayoutRecord } from "../finance/ports";
import { weekOf, type Week } from "../finance/week";
import type { ConsoleAccess } from "../ops/console-access";
import { manilaMidnight } from "../pilot/kpi-service";
import type { Clock } from "../ports/clock";
import type { AppError } from "../shared/errors";
import type { Centavos } from "../shared/money";
import { ok, type Result } from "../shared/result";
import {
  auditedExport,
  EXPORT_LIMIT,
  pageWindow,
  type PageWindow,
  type RecordPage,
} from "./records";

/** A payout row, with PO- plus the start of its id for people to quote (`reference` is the transfer's). */
export type ConsolePayoutRow = PayoutRecord & { readonly code: string };

export interface ConsolePayoutStats {
  /** Settled, not yet sent (drafts). */
  readonly dueCentavos: Centavos;
  readonly duePayees: number;
  readonly releasedTodayCentavos: Centavos;
  readonly releasedToday: number;
  /** Failed checks in the most recent settled week (their money went back to the payee's balance). */
  readonly onHold: number;
  /** The week the next settlement run pays (it runs once that week ends). */
  readonly nextWeek: { readonly start: string; readonly end: string };
}

export interface ConsolePayoutFilter {
  readonly tab: ConsolePayoutTab;
  readonly q: string | undefined;
  readonly party: PayoutParty | undefined;
  readonly method: PayoutMethod | undefined;
}

export interface IConsolePayoutsQuery {
  rows(filter: ConsolePayoutFilter, window: PageWindow): Promise<ConsolePayoutRow[]>;
  counts(filter: Omit<ConsolePayoutFilter, "tab">): Promise<Record<ConsolePayoutTab, number>>;
  stats(todayStart: Date): Promise<Omit<ConsolePayoutStats, "nextWeek">>;
}

export type ConsolePayoutsPage = RecordPage<ConsolePayoutRow, ConsolePayoutTab, ConsolePayoutStats>;

function weekDates(week: Week): { start: string; end: string } {
  return { start: week.start, end: week.end };
}

/**
 * The console's Payouts screen (admins): every payout across weeks with its status. Settling a
 * week, marking a payout paid and putting one on hold stay with SettlementService and
 * PayoutService, which keep the ledger balanced and paid payouts frozen.
 */
export class ConsolePayoutsService {
  constructor(
    private readonly deps: {
      readonly access: ConsoleAccess;
      readonly query: IConsolePayoutsQuery;
      readonly clock: Clock;
    },
  ) {}

  async list(
    user: SessionUser | null,
    input: ConsolePayoutsQuery,
  ): Promise<Result<ConsolePayoutsPage, AppError>> {
    const allowed = this.deps.access.platform(user);
    if (!allowed.ok) return allowed;
    const window = pageWindow(input.page);
    const now = this.deps.clock.now();
    const filter = { tab: input.tab, q: input.q, party: input.party, method: input.method };
    const [rows, counts, stats] = await Promise.all([
      this.deps.query.rows(filter, window),
      this.deps.query.counts(filter),
      this.deps.query.stats(manilaMidnight(now)),
    ]);
    return ok({
      rows,
      total: counts[input.tab],
      page: input.page,
      pageSize: window.limit,
      counts,
      stats: { ...stats, nextWeek: weekDates(weekOf(now)) },
    });
  }

  async exportRows(
    user: SessionUser | null,
    input: Omit<ConsolePayoutsQuery, "page">,
  ): Promise<Result<ConsolePayoutRow[], AppError>> {
    const allowed = this.deps.access.platform(user);
    if (!allowed.ok) return allowed;
    return ok(
      await this.deps.query.rows(
        { tab: input.tab, q: input.q, party: input.party, method: input.method },
        { offset: 0, limit: EXPORT_LIMIT },
      ),
    );
  }

  /** The current tab and filters as a CSV download (audited). */
  async exportCsv(
    user: SessionUser | null,
    input: Omit<ConsolePayoutsQuery, "page">,
  ): Promise<Result<CsvFile, AppError>> {
    return auditedExport(
      this.deps.access,
      user,
      "payouts",
      input.tab,
      await this.exportRows(user, input),
      (rows) => payoutsCsv(rows, this.deps.clock.now()),
    );
  }
}
