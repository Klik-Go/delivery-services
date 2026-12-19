import type { AppRole, ConsoleLogsQuery, ConsoleLogTab, LogLevel } from "@klikgo/types";
import type { SessionUser } from "../auth/session-user";
import type { CsvFile } from "../finance/payout-service";
import type { ConsoleAccess } from "../ops/console-access";
import type { Clock } from "../ports/clock";
import { type AppError } from "../shared/errors";
import { ok, type Result } from "../shared/result";
import { manilaDate } from "../shared/time";
import { logsCsv } from "./exports";
import {
  auditedExport,
  EXPORT_LIMIT,
  pageWindow,
  type PageWindow,
  type RecordPage,
} from "./records";

/*
 * The console's Activity logs screen: the append-only audit log, read-only. How serious an entry
 * is comes from its action; the lists below are the one place that decides it (the SQL filters
 * use them too, so a tab and a level badge always agree).
 */

/** Staff sign-ins: the second factor passed, or a wrong password for an existing account. */
export const SIGN_IN_ACTIONS: readonly string[] = ["auth.sign_in", "auth.failed"];

/** Looking or downloading changes nothing; the "Admin changes" tab leaves these out. */
export const READ_ACTIONS: readonly string[] = [
  "console.export",
  "kyc.view",
  "ledger.export",
  "payout.export",
  "privacy.export",
  "pabili.receipt_viewed",
  "report.download",
];

/** Money or data that cannot be taken back. */
export const CRITICAL_ACTIONS: readonly string[] = ["payout.failed", "privacy.erase"];

/** Changes that take something away or need a second look. */
export const WARNING_ACTIONS: readonly string[] = [
  "auth.failed",
  "user.disable",
  "user.reset_two_step",
  "user.role_remove",
  "role.revoke",
  "role.archive",
  "zone.pause",
  "promo.deactivate",
  "merchant.suspend",
  "merchant.reject",
  "rider.suspend",
  "kyc.reject",
  "order.refund",
  "ledger.adjustment_reverse",
  "feature_flag.update",
  "tag.archive",
  "report_schedule.stop",
  "beta_tester.remove",
];

/** How serious an entry is. */
export function logLevel(action: string): LogLevel {
  if (CRITICAL_ACTIONS.includes(action)) return "critical";
  if (WARNING_ACTIONS.includes(action)) return "warning";
  return "info";
}

/** One audit log entry, with names instead of ids where the record still exists. */
export interface ConsoleLogRow {
  readonly id: string;
  readonly at: Date;
  /** Null for the system (background jobs) and for failed sign-ins. */
  readonly actorId: string | null;
  readonly actorName: string | null;
  readonly actorRole: AppRole | null;
  readonly action: string;
  readonly entityType: string;
  readonly entityId: string | null;
  /** The record's name or code (order code, store, area, person…), when it can be found. */
  readonly entityLabel: string | null;
  readonly ip: string | null;
  readonly level: LogLevel;
  /** What changed: the reason and the fields the change recorded. */
  readonly meta: Readonly<Record<string, string | number | boolean | null>>;
}

export interface ConsoleLogStats {
  /** Entries since the start of today (Manila). */
  readonly events: number;
  /** People who made them, and whether the system did too. */
  readonly people: number;
  readonly systemEvents: number;
  readonly changes: number;
  readonly warnings: number;
  readonly critical: number;
}

export interface ConsoleLogFilter {
  readonly tab: ConsoleLogTab;
  readonly q: string | undefined;
  /** A person's id, or "system". */
  readonly actor: string | undefined;
  readonly from: Date;
  /** Exclusive. */
  readonly to: Date;
}

/** The action lists the repository filters with (from this file, so levels and tabs agree). */
export interface LogActionSets {
  readonly signIns: readonly string[];
  readonly reads: readonly string[];
  readonly warnings: readonly string[];
  readonly critical: readonly string[];
}

export const LOG_ACTION_SETS: LogActionSets = {
  signIns: SIGN_IN_ACTIONS,
  reads: READ_ACTIONS,
  warnings: WARNING_ACTIONS,
  critical: CRITICAL_ACTIONS,
};

export interface IConsoleLogsQuery {
  rows(filter: ConsoleLogFilter, sets: LogActionSets, window: PageWindow): Promise<ConsoleLogRow[]>;
  counts(
    filter: Omit<ConsoleLogFilter, "tab">,
    sets: LogActionSets,
  ): Promise<Record<ConsoleLogTab, number>>;
  stats(since: Date, sets: LogActionSets): Promise<ConsoleLogStats>;
  /** People who appear in the log since a time (for the Person filter), by name. */
  actors(since: Date): Promise<{ readonly id: string; readonly name: string }[]>;
}

export interface ConsoleLogsPage extends RecordPage<ConsoleLogRow, ConsoleLogTab, ConsoleLogStats> {
  readonly actors: readonly { readonly id: string; readonly name: string }[];
}

const DAY_MS = 86_400_000;

/** The start of a Manila day ("2026-12-17") as a UTC instant. */
function manilaDayStart(day: string): Date {
  return new Date(`${day}T00:00:00+08:00`);
}

/** The [from, to) window a range covers, in Manila days. */
export function logWindow(
  input: Pick<ConsoleLogsQuery, "range" | "from" | "to">,
  now: Date,
): { readonly from: Date; readonly to: Date } {
  const today = manilaDayStart(manilaDate(now));
  const tomorrow = new Date(today.getTime() + DAY_MS);
  switch (input.range) {
    case "today":
      return { from: today, to: tomorrow };
    case "7d":
      return { from: new Date(today.getTime() - 6 * DAY_MS), to: tomorrow };
    case "30d":
      return { from: new Date(today.getTime() - 29 * DAY_MS), to: tomorrow };
    case "custom":
      return {
        from: input.from ? manilaDayStart(input.from) : new Date(0),
        to: input.to ? new Date(manilaDayStart(input.to).getTime() + DAY_MS) : tomorrow,
      };
  }
}

/**
 * Activity logs (admins): every audited change, sign-in and download, newest first. The log is
 * append-only in the database; this screen only reads and exports it (exports are audited too).
 */
export class ConsoleLogsService {
  constructor(
    private readonly deps: {
      readonly access: ConsoleAccess;
      readonly query: IConsoleLogsQuery;
      readonly clock: Clock;
    },
  ) {}

  async list(
    user: SessionUser | null,
    input: ConsoleLogsQuery,
  ): Promise<Result<ConsoleLogsPage, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const now = this.deps.clock.now();
    const window = pageWindow(input.page);
    const filter = this.filterOf(input, now);
    const today = logWindow({ range: "today" }, now).from;
    const [rows, counts, stats, actors] = await Promise.all([
      this.deps.query.rows(filter, LOG_ACTION_SETS, window),
      this.deps.query.counts(filter, LOG_ACTION_SETS),
      this.deps.query.stats(today, LOG_ACTION_SETS),
      this.deps.query.actors(new Date(today.getTime() - 29 * DAY_MS)),
    ]);
    return ok({
      rows,
      total: counts[input.tab],
      page: input.page,
      pageSize: window.limit,
      counts,
      stats,
      actors,
    });
  }

  async exportCsv(
    user: SessionUser | null,
    input: Omit<ConsoleLogsQuery, "page">,
  ): Promise<Result<CsvFile, AppError>> {
    const admin = this.deps.access.platform(user);
    const now = this.deps.clock.now();
    const rows: Result<ConsoleLogRow[], AppError> = admin.ok
      ? ok(
          await this.deps.query.rows(this.filterOf(input, now), LOG_ACTION_SETS, {
            offset: 0,
            limit: EXPORT_LIMIT,
          }),
        )
      : admin;
    return auditedExport(this.deps.access, user, "audit_logs", input.tab, rows, (all) =>
      logsCsv(all, now),
    );
  }

  private filterOf(input: Omit<ConsoleLogsQuery, "page">, now: Date): ConsoleLogFilter {
    const { from, to } = logWindow(input, now);
    return { tab: input.tab, q: input.q, actor: input.actor, from, to };
  }
}
