import type {
  ConsoleReportsQuery,
  ReportFormat,
  ReportFrequency,
  ReportKind,
  ReportRunNowInput,
  ReportRunStatus,
  ReportScheduleCreateInput,
  ReportScheduleStatus,
  ReportScheduleTab,
  ReportScheduleUpdateInput,
} from "@klikgo/types";
import { MAX_REPORT_DAYS, REPORT_SCHEDULE_TABS } from "@klikgo/types";
import type { SessionUser } from "../auth/session-user";
import type { CsvFile } from "../finance/payout-service";
import type { NotificationMessage } from "../notifications/ports";
import type { ConsoleAccess } from "../ops/console-access";
import type { IBusinessSettings } from "../ops/business-settings";
import type { Clock } from "../ports/clock";
import type { Logger } from "../ports/logger";
import { toCsv } from "../shared/csv";
import { ConflictError, NotFoundError, ValidationError, type AppError } from "../shared/errors";
import { err, ok, type Result } from "../shared/result";
import { formatManilaDateTime, manilaDate } from "../shared/time";
import { pageWindow, type RecordPage } from "./records";
import {
  REPORT_DEFINITIONS,
  reportTotals,
  type IReportRenderer,
  type ReportDocument,
  type ReportRow,
} from "./report-definitions";
import {
  addDays,
  daysIn,
  manilaDay,
  nextRunAfter,
  periodBounds,
  periodForRun,
  periodLabel,
  type Day,
  type ReportPeriod,
  type ReportTiming,
} from "./report-periods";

// ---------------------------------------------------------------------------
// Records and ports
// ---------------------------------------------------------------------------

/** A console user a report can be sent to. */
export interface ReportPerson {
  readonly id: string;
  readonly name: string;
}

/** A schedule's latest run, as the list shows it. */
export interface ReportRunSummary {
  readonly id: string;
  readonly status: ReportRunStatus;
  readonly startedAt: Date;
}

/** One scheduled report as stored. */
export interface ReportScheduleRecord extends ReportTiming {
  readonly id: string;
  readonly name: string;
  readonly kind: ReportKind;
  readonly format: ReportFormat;
  readonly zoneId: string | null;
  readonly zoneName: string | null;
  /** In the order they were chosen; people who no longer exist are left out. */
  readonly recipients: readonly ReportPerson[];
  readonly nextRunAt: Date;
  readonly pausedAt: Date | null;
  readonly stoppedAt: Date | null;
  readonly createdAt: Date;
  readonly lastRun: ReportRunSummary | null;
}

/** A schedule on the Reports list, with what its status column shows. */
export interface ReportScheduleRow extends ReportScheduleRecord {
  readonly status: ReportScheduleStatus;
}

/** The fields a schedule is saved with. */
export interface ReportScheduleFields extends ReportTiming {
  readonly name: string;
  readonly kind: ReportKind;
  readonly format: ReportFormat;
  readonly zoneId: string | null;
  readonly recipients: readonly string[];
  readonly nextRunAt: Date;
  readonly pausedAt: Date | null;
}

/** A schedule the background job took to run, with the time it was due. */
export interface DueReportSchedule {
  readonly schedule: ReportScheduleRecord;
  readonly dueAt: Date;
}

export interface IReportSchedules {
  /** Every schedule, stopped ones too (a small table; the service filters). */
  all(): Promise<ReportScheduleRecord[]>;
  get(id: string): Promise<ReportScheduleRecord | null>;
  /** "name_taken" when a schedule that isn't stopped already has the name. */
  create(
    fields: ReportScheduleFields,
    createdBy: string,
  ): Promise<{ readonly id: string } | "name_taken">;
  update(id: string, fields: ReportScheduleFields): Promise<"ok" | "name_taken">;
  stop(id: string, at: Date): Promise<void>;
  /** "name_taken" when another schedule in use has the name meanwhile. */
  restore(id: string, nextRunAt: Date): Promise<"ok" | "name_taken">;
  /**
   * Takes up to `limit` schedules that are due (not paused or stopped) so no other worker runs
   * them: their next run moves to `leaseUntil` until the job sets the real one.
   */
  claimDue(now: Date, leaseUntil: Date, limit: number): Promise<DueReportSchedule[]>;
  setNextRun(id: string, at: Date): Promise<void>;
}

/** One report file made, as the drawer and the download see it. */
export interface ReportRunRecord {
  readonly id: string;
  readonly scheduleId: string | null;
  readonly kind: ReportKind;
  readonly format: ReportFormat;
  readonly zoneId: string | null;
  readonly period: ReportPeriod;
  readonly status: ReportRunStatus;
  readonly rowCount: number | null;
  readonly recipientCount: number;
  readonly error: string | null;
  readonly requestedByName: string | null;
  readonly startedAt: Date;
  readonly finishedAt: Date | null;
  /** Null once the file is purged (or when the run failed). */
  readonly filePath: string | null;
}

export interface NewReportRun {
  readonly scheduleId: string | null;
  readonly kind: ReportKind;
  readonly format: ReportFormat;
  readonly zoneId: string | null;
  readonly period: ReportPeriod;
  readonly requestedBy: string | null;
  readonly startedAt: Date;
}

export type ReportRunOutcome =
  | {
      readonly status: "delivered";
      readonly rowCount: number;
      readonly filePath: string;
      readonly byteSize: number;
      readonly recipientCount: number;
    }
  | { readonly status: "failed"; readonly error: string };

/** Figures for the Reports screen's KPI cards. */
export interface ReportRunStats {
  /** Runs (scheduled and Run now) since the start of this Manila month, and the month before. */
  readonly thisMonth: number;
  readonly lastMonth: number;
  /** Scheduled runs since the start of today (Manila). */
  readonly scheduledToday: number;
  readonly failedThisMonth: number;
  /** The latest failed run this month: its schedule's name (or report name) and when. */
  readonly lastFailed: { readonly name: string; readonly at: Date } | null;
  /** The report run most this month. */
  readonly mostUsed: { readonly kind: ReportKind; readonly runs: number } | null;
}

export interface IReportRuns {
  start(run: NewReportRun): Promise<string>;
  finish(id: string, outcome: ReportRunOutcome, at: Date): Promise<void>;
  get(id: string): Promise<ReportRunRecord | null>;
  /** A schedule's latest runs, newest first. */
  recent(scheduleId: string, limit: number): Promise<ReportRunRecord[]>;
  stats(bounds: {
    readonly monthStart: Date;
    readonly lastMonthStart: Date;
    readonly dayStart: Date;
  }): Promise<ReportRunStats>;
  /** Runs whose file is older than `before` and still stored. */
  withFilesBefore(before: Date, limit: number): Promise<{ id: string; filePath: string }[]>;
  clearFile(id: string): Promise<void>;
}

/** What a report's rows are read for. */
export interface ReportQuery {
  readonly period: ReportPeriod;
  /** The instants the period spans (start inclusive, end exclusive). */
  readonly start: Date;
  readonly end: Date;
  /** Null: every area. */
  readonly zoneId: string | null;
  /** A delivery is late when the ride from pickup took longer than this (Business settings). */
  readonly rideMinutes: number;
}

/** The database read models behind the six reports. */
export interface IReportData {
  rows(kind: ReportKind, query: ReportQuery): Promise<ReportRow[]>;
}

/** Private storage for report files (the server reads them for downloads). */
export interface IReportFiles {
  save(path: string, bytes: Uint8Array, contentType: string): Promise<void>;
  read(path: string): Promise<Uint8Array | null>;
  remove(paths: readonly string[]): Promise<void>;
}

export interface IReportDirectory {
  /** Console users who may open Reports (admins, and narrowed admins keeping reports.view). */
  recipients(): Promise<ReportPerson[]>;
  /** An area's name, or null when there is no such area. */
  areaName(zoneId: string): Promise<string | null>;
}

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------

export interface ReportsStats extends ReportRunStats {
  /** Schedules in use (not stopped). */
  readonly scheduled: number;
}

export type ReportsPage = RecordPage<ReportScheduleRow, ReportScheduleTab, ReportsStats>;

/** A finished file for the browser. */
export interface ReportDownload {
  readonly fileName: string;
  readonly contentType: string;
  readonly bytes: Uint8Array;
}

/** The latest runs a drawer lists. */
export const REPORT_RUNS_SHOWN = 10;
/** Report files are kept this long, then deleted (the run row stays). */
export const REPORT_FILE_DAYS = 90;
/** How long a claimed schedule is held before another worker may retry it. */
const CLAIM_LEASE_MS = 10 * 60 * 1000;

const ERROR_CODES = new Set(["no_renderer", "storage_failed", "query_failed", "render_failed"]);

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------

/** What the list's status column shows for a schedule. */
export function scheduleStatus(schedule: ReportScheduleRecord): ReportScheduleStatus {
  if (schedule.stoppedAt) return "stopped";
  if (schedule.pausedAt) return "paused";
  if (!schedule.lastRun || schedule.lastRun.status === "running") return "scheduled";
  return schedule.lastRun.status;
}

function inTab(row: ReportScheduleRow, tab: ReportScheduleTab): boolean {
  if (tab === "stopped") return row.stoppedAt !== null;
  if (row.stoppedAt) return false;
  return tab === "all" || row.frequency === tab;
}

function matches(row: ReportScheduleRow, query: ConsoleReportsQuery): boolean {
  if (query.kind !== undefined && row.kind !== query.kind) return false;
  if (query.format !== undefined && row.format !== query.format) return false;
  if (!query.q) return true;
  const term = query.q.toLowerCase();
  return [row.name, REPORT_DEFINITIONS[row.kind].name, ...row.recipients.map((p) => p.name)].some(
    (text) => text.toLowerCase().includes(term),
  );
}

/** "klikgo-sales-summary-2026-12-09-to-2026-12-15.csv" */
export function reportFileName(kind: ReportKind, period: ReportPeriod, extension: string): string {
  const slug = kind.replace(/_/g, "-");
  const days = period.from === period.to ? period.from : `${period.from}-to-${period.to}`;
  return `klikgo-${slug}-${days}.${extension}`;
}

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** "Daily, 7:00 AM", "Weekly, Monday, 6:00 AM", "Monthly, 1st, 9:00 PM" (CSV export). */
export function timingLabel(timing: ReportTiming): string {
  const hour12 = timing.hour % 12 === 0 ? 12 : timing.hour % 12;
  const time = `${String(hour12)}:00 ${timing.hour < 12 ? "AM" : "PM"}`;
  switch (timing.frequency) {
    case "daily":
      return `Daily, ${time}`;
    case "weekly":
      return `Weekly, ${WEEKDAYS[(timing.weekday ?? 1) - 1] ?? "Monday"}, ${time}`;
    case "monthly": {
      const day = timing.monthDay ?? 1;
      const suffix =
        day % 10 === 1 && day !== 11
          ? "st"
          : day % 10 === 2 && day !== 12
            ? "nd"
            : day % 10 === 3 && day !== 13
              ? "rd"
              : "th";
      return `Monthly, ${String(day)}${suffix}, ${time}`;
    }
  }
}

const FREQUENCY_ORDER: Readonly<Record<ReportFrequency, number>> = {
  daily: 0,
  weekly: 1,
  monthly: 2,
};

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

/**
 * The console's Reports screen (admins). Six reports can be run now for chosen days, or made on
 * a schedule: daily (covers yesterday), weekly (the seven days before) or monthly (the month
 * before), at an hour in Manila time, for every area or one area, as CSV, Excel or PDF. A
 * scheduled report goes to chosen console users: no email provider is connected yet, so each
 * recipient gets a push and an in-app note, and downloads the file from the schedule's drawer.
 * Files are private and stream through the BFF; every run, download and change is in the
 * activity log. Schedules are paused or stopped, never deleted, so their runs stay.
 */
export class ConsoleReportsService {
  private readonly renderers: ReadonlyMap<ReportFormat, IReportRenderer>;

  constructor(
    private readonly deps: {
      readonly access: ConsoleAccess;
      readonly schedules: IReportSchedules;
      readonly runs: IReportRuns;
      readonly data: IReportData;
      readonly files: IReportFiles;
      readonly directory: IReportDirectory;
      readonly renderers: readonly IReportRenderer[];
      readonly settings: IBusinessSettings;
      readonly notifier: { notify(message: NotificationMessage): Promise<void> };
      readonly clock: Clock;
      readonly logger: Logger;
    },
  ) {
    this.renderers = new Map(deps.renderers.map((renderer) => [renderer.format, renderer]));
  }

  // -- Reading -------------------------------------------------------------

  async list(
    user: SessionUser | null,
    query: ConsoleReportsQuery,
  ): Promise<Result<ReportsPage, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const [all, stats] = await Promise.all([this.rows(), this.runStats()]);
    const filtered = all.filter((row) => matches(row, query));
    const counts = Object.fromEntries(
      REPORT_SCHEDULE_TABS.map((tab) => [tab, filtered.filter((row) => inTab(row, tab)).length]),
    ) as Record<ReportScheduleTab, number>;
    const tabRows = filtered.filter((row) => inTab(row, query.tab));
    const window = pageWindow(query.page);
    return ok({
      rows: tabRows.slice(window.offset, window.offset + window.limit),
      total: tabRows.length,
      page: query.page,
      pageSize: window.limit,
      counts,
      stats: { ...stats, scheduled: all.filter((row) => !row.stoppedAt).length },
    });
  }

  /** People a schedule can be sent to (the form's recipient list). */
  async recipients(user: SessionUser | null): Promise<Result<ReportPerson[], AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    return ok(await this.deps.directory.recipients());
  }

  /** A schedule's latest runs (the drawer's "Recent activity"). */
  async runs(
    user: SessionUser | null,
    scheduleId: string,
  ): Promise<Result<ReportRunRecord[], AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const schedule = await this.deps.schedules.get(scheduleId);
    if (!schedule) return err(new NotFoundError("Scheduled report", scheduleId));
    return ok(await this.deps.runs.recent(scheduleId, REPORT_RUNS_SHOWN));
  }

  /** The schedules list as CSV (the header's "Export CSV"). */
  async export(
    user: SessionUser | null,
    query: ConsoleReportsQuery,
  ): Promise<Result<CsvFile, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const rows = (await this.rows()).filter((row) => matches(row, query) && inTab(row, query.tab));
    await this.deps.access.record(
      admin.value,
      "console.export",
      { type: "report_schedules", id: null },
      { tab: query.tab, rows: rows.length },
    );
    const header = [
      "Scheduled report",
      "Report",
      "Frequency",
      "Area",
      "Format",
      "Recipients",
      "Status",
      "Last run",
      "Next run",
    ];
    const body = rows.map((row) => [
      row.name,
      REPORT_DEFINITIONS[row.kind].name,
      timingLabel(row),
      row.zoneName ?? "All areas",
      row.format.toUpperCase(),
      row.recipients.map((person) => person.name).join("; "),
      row.status,
      row.lastRun ? formatManilaDateTime(row.lastRun.startedAt) : null,
      row.stoppedAt || row.pausedAt ? null : formatManilaDateTime(row.nextRunAt),
    ]);
    return ok({
      filename: `klikgo-scheduled-reports-${manilaDate(this.deps.clock.now())}.csv`,
      body: toCsv(header, body),
    });
  }

  // -- Changing schedules ---------------------------------------------------

  async create(
    user: SessionUser | null,
    input: ReportScheduleCreateInput,
  ): Promise<Result<{ readonly scheduleId: string }, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const checked = await this.checkFields(input);
    if (!checked.ok) return checked;
    const now = this.deps.clock.now();
    const created = await this.deps.schedules.create(this.fields(input, now, null), admin.value.id);
    if (created === "name_taken") return err(nameTaken());
    await this.deps.access.record(
      admin.value,
      "report_schedule.create",
      { type: "report_schedules", id: created.id },
      this.auditFields(input),
    );
    return ok({ scheduleId: created.id });
  }

  async update(
    user: SessionUser | null,
    scheduleId: string,
    input: ReportScheduleUpdateInput,
  ): Promise<Result<{ readonly scheduleId: string }, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const current = await this.deps.schedules.get(scheduleId);
    if (!current) return err(new NotFoundError("Scheduled report", scheduleId));
    if (current.stoppedAt) {
      return err(new ConflictError("This scheduled report is stopped. Restore it first."));
    }
    const checked = await this.checkFields(input);
    if (!checked.ok) return checked;
    const now = this.deps.clock.now();
    const fields = this.fields(input, now, current.pausedAt);
    // Same timing and still running: keep the run that is already due.
    const sameTiming =
      current.frequency === input.frequency &&
      current.weekday === input.weekday &&
      current.monthDay === input.monthDay &&
      current.hour === input.hour &&
      !current.pausedAt &&
      !input.paused;
    const saved = await this.deps.schedules.update(
      scheduleId,
      sameTiming ? { ...fields, nextRunAt: current.nextRunAt } : fields,
    );
    if (saved === "name_taken") return err(nameTaken());
    const action =
      !current.pausedAt && input.paused
        ? "report_schedule.pause"
        : current.pausedAt && !input.paused
          ? "report_schedule.resume"
          : "report_schedule.update";
    await this.deps.access.record(
      admin.value,
      action,
      { type: "report_schedules", id: scheduleId },
      { ...this.auditFields(input), reason: input.reason },
    );
    return ok({ scheduleId });
  }

  /** "Delete": the schedule stops; it and its runs are kept and it can be restored. */
  async stop(
    user: SessionUser | null,
    scheduleId: string,
    reason: string,
  ): Promise<Result<{ readonly scheduleId: string }, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const current = await this.deps.schedules.get(scheduleId);
    if (!current) return err(new NotFoundError("Scheduled report", scheduleId));
    if (current.stoppedAt)
      return err(new ConflictError("This scheduled report is already stopped."));
    await this.deps.schedules.stop(scheduleId, this.deps.clock.now());
    await this.deps.access.record(
      admin.value,
      "report_schedule.stop",
      { type: "report_schedules", id: scheduleId },
      { name: current.name, reason },
    );
    return ok({ scheduleId });
  }

  async restore(
    user: SessionUser | null,
    scheduleId: string,
    reason: string,
  ): Promise<Result<{ readonly scheduleId: string }, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const current = await this.deps.schedules.get(scheduleId);
    if (!current) return err(new NotFoundError("Scheduled report", scheduleId));
    if (!current.stoppedAt) return err(new ConflictError("This scheduled report isn't stopped."));
    const restored = await this.deps.schedules.restore(
      scheduleId,
      nextRunAfter(current, this.deps.clock.now()),
    );
    if (restored === "name_taken") return err(nameTaken());
    await this.deps.access.record(
      admin.value,
      "report_schedule.restore",
      { type: "report_schedules", id: scheduleId },
      { name: current.name, reason },
    );
    return ok({ scheduleId });
  }

  // -- Running and downloading ---------------------------------------------

  /** "Run now": makes the report for the chosen days and returns its run for the download. */
  async runNow(
    user: SessionUser | null,
    input: ReportRunNowInput,
  ): Promise<Result<{ readonly runId: string; readonly rowCount: number }, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const period: ReportPeriod = { from: input.from, to: input.to };
    const today = manilaDay(this.deps.clock.now());
    if (period.to > today) {
      return err(fieldError("to", "Choose days up to today."));
    }
    if (daysIn(period) > MAX_REPORT_DAYS) {
      return err(fieldError("from", "Choose at most a year of days."));
    }
    if (input.zoneId) {
      const area = await this.deps.directory.areaName(input.zoneId);
      if (area === null) return err(fieldError("zoneId", "Choose an area from the list."));
    }
    const made = await this.make({
      kind: input.kind,
      format: input.format,
      zoneId: input.zoneId,
      period,
      scheduleId: null,
      requestedBy: admin.value.id,
      recipients: [],
      scheduleName: null,
    });
    await this.deps.access.record(
      admin.value,
      "report.run",
      { type: "report_runs", id: made.runId },
      {
        kind: input.kind,
        format: input.format,
        from: period.from,
        to: period.to,
        area: input.zoneId ?? "all",
        rows: made.rowCount,
      },
    );
    if (!made.ok) {
      return err(new ConflictError("We couldn't make this report. Please try again."));
    }
    return ok({ runId: made.runId, rowCount: made.rowCount });
  }

  /** A run's file, for a console user who may open Reports. Every download is recorded. */
  async download(
    user: SessionUser | null,
    runId: string,
  ): Promise<Result<ReportDownload, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const run = await this.deps.runs.get(runId);
    if (!run) return err(new NotFoundError("Report", runId));
    if (run.status !== "delivered" || !run.filePath) {
      return err(new ConflictError("This report has no file to download."));
    }
    const renderer = this.renderers.get(run.format);
    const bytes = await this.deps.files.read(run.filePath);
    if (!bytes || !renderer) {
      return err(new ConflictError("This report's file is no longer kept. Run it again."));
    }
    await this.deps.access.record(
      admin.value,
      "report.download",
      { type: "report_runs", id: runId },
      { kind: run.kind, format: run.format, from: run.period.from, to: run.period.to },
    );
    return ok({
      fileName: reportFileName(run.kind, run.period, renderer.extension),
      contentType: renderer.contentType,
      bytes,
    });
  }

  // -- Background job ------------------------------------------------------

  /**
   * Makes every scheduled report that is due (called by the background job every 30 seconds).
   * A run that was missed while the job was down is made once, then the schedule moves to its
   * next time after now; a failed run is recorded and the schedule still moves on.
   */
  async runDue(limit: number): Promise<{ readonly made: number; readonly failed: number }> {
    const now = this.deps.clock.now();
    const due = await this.deps.schedules.claimDue(
      now,
      new Date(now.getTime() + CLAIM_LEASE_MS),
      limit,
    );
    let made = 0;
    let failed = 0;
    for (const { schedule, dueAt } of due) {
      const result = await this.make({
        kind: schedule.kind,
        format: schedule.format,
        zoneId: schedule.zoneId,
        period: periodForRun(schedule.frequency, manilaDay(dueAt)),
        scheduleId: schedule.id,
        requestedBy: null,
        recipients: schedule.recipients.map((person) => person.id),
        scheduleName: schedule.name,
      });
      if (result.ok) made += 1;
      else failed += 1;
      await this.deps.schedules.setNextRun(
        schedule.id,
        nextRunAfter(schedule, this.deps.clock.now()),
      );
    }
    return { made, failed };
  }

  /** Deletes report files older than REPORT_FILE_DAYS (the runs stay, without a file). */
  async purgeExpired(limit: number): Promise<{ readonly purged: number }> {
    const before = new Date(this.deps.clock.now().getTime() - REPORT_FILE_DAYS * 86_400_000);
    const expired = await this.deps.runs.withFilesBefore(before, limit);
    if (expired.length === 0) return { purged: 0 };
    await this.deps.files.remove(expired.map((run) => run.filePath));
    for (const run of expired) await this.deps.runs.clearFile(run.id);
    return { purged: expired.length };
  }

  // -- Internals -----------------------------------------------------------

  private async rows(): Promise<ReportScheduleRow[]> {
    const all = await this.deps.schedules.all();
    return all
      .map((schedule) => ({ ...schedule, status: scheduleStatus(schedule) }))
      .sort(
        (a, b) =>
          FREQUENCY_ORDER[a.frequency] - FREQUENCY_ORDER[b.frequency] ||
          a.name.localeCompare(b.name),
      );
  }

  private runStats(): Promise<ReportRunStats> {
    const today = manilaDay(this.deps.clock.now());
    const monthStart = `${today.slice(0, 8)}01`;
    const lastMonthStart = `${addDays(monthStart, -1).slice(0, 8)}01`;
    return this.deps.runs.stats({
      monthStart: periodBounds({ from: monthStart, to: monthStart }).start,
      lastMonthStart: periodBounds({ from: lastMonthStart, to: lastMonthStart }).start,
      dayStart: periodBounds({ from: today, to: today }).start,
    });
  }

  private fields(
    input: ReportScheduleCreateInput,
    now: Date,
    pausedAt: Date | null,
  ): ReportScheduleFields {
    return {
      name: input.name,
      kind: input.kind,
      format: input.format,
      frequency: input.frequency,
      weekday: input.weekday,
      monthDay: input.monthDay,
      hour: input.hour,
      zoneId: input.zoneId,
      recipients: input.recipients,
      nextRunAt: nextRunAfter(input, now),
      pausedAt: input.paused ? (pausedAt ?? now) : null,
    };
  }

  private auditFields(input: ReportScheduleCreateInput): Record<string, string | number> {
    return {
      name: input.name,
      kind: input.kind,
      format: input.format,
      timing: timingLabel(input),
      area: input.zoneId ?? "all",
      recipients: input.recipients.length,
    };
  }

  /** Recipients must be able to open Reports; the area must exist. */
  private async checkFields(input: ReportScheduleCreateInput): Promise<Result<void, AppError>> {
    const eligible = new Set((await this.deps.directory.recipients()).map((person) => person.id));
    if (input.recipients.some((id) => !eligible.has(id))) {
      return err(fieldError("recipients", "Choose people who can open Reports."));
    }
    if (input.zoneId && (await this.deps.directory.areaName(input.zoneId)) === null) {
      return err(fieldError("zoneId", "Choose an area from the list."));
    }
    return ok(undefined);
  }

  /** Makes one file: reads the rows, writes the format, stores it, records the run. */
  private async make(spec: {
    readonly kind: ReportKind;
    readonly format: ReportFormat;
    readonly zoneId: string | null;
    readonly period: ReportPeriod;
    readonly scheduleId: string | null;
    readonly scheduleName: string | null;
    readonly requestedBy: string | null;
    readonly recipients: readonly string[];
  }): Promise<{ readonly ok: boolean; readonly runId: string; readonly rowCount: number }> {
    const startedAt = this.deps.clock.now();
    const runId = await this.deps.runs.start({
      scheduleId: spec.scheduleId,
      kind: spec.kind,
      format: spec.format,
      zoneId: spec.zoneId,
      period: spec.period,
      requestedBy: spec.requestedBy,
      startedAt,
    });
    const fail = async (
      error: string,
      cause?: unknown,
    ): Promise<{ ok: false; runId: string; rowCount: number }> => {
      this.deps.logger.error("reports.run_failed", {
        runId,
        kind: spec.kind,
        format: spec.format,
        error,
        cause: cause instanceof Error ? cause.name : undefined,
      });
      await this.deps.runs.finish(
        runId,
        { status: "failed", error: ERROR_CODES.has(error) ? error : "render_failed" },
        this.deps.clock.now(),
      );
      return { ok: false, runId, rowCount: 0 };
    };

    const renderer = this.renderers.get(spec.format);
    if (!renderer) return fail("no_renderer");

    let rows: ReportRow[];
    try {
      const { start, end } = periodBounds(spec.period);
      const { orderTimes } = await this.deps.settings.current();
      rows = await this.deps.data.rows(spec.kind, {
        period: spec.period,
        start,
        end,
        zoneId: spec.zoneId,
        rideMinutes: orderTimes.rideMinutes,
      });
    } catch (cause) {
      return fail("query_failed", cause);
    }

    let bytes: Uint8Array;
    try {
      bytes = await renderer.render(await this.document(spec, rows, startedAt));
    } catch (cause) {
      return fail("render_failed", cause);
    }

    const path = `${spec.period.to.slice(0, 7)}/${runId}.${renderer.extension}`;
    try {
      await this.deps.files.save(path, bytes, renderer.contentType);
    } catch (cause) {
      return fail("storage_failed", cause);
    }

    const recipientCount = await this.tell(spec, runId);
    await this.deps.runs.finish(
      runId,
      {
        status: "delivered",
        rowCount: rows.length,
        filePath: path,
        byteSize: bytes.byteLength,
        recipientCount,
      },
      this.deps.clock.now(),
    );
    return { ok: true, runId, rowCount: rows.length };
  }

  private async document(
    spec: {
      readonly kind: ReportKind;
      readonly zoneId: string | null;
      readonly period: ReportPeriod;
      readonly scheduleName: string | null;
    },
    rows: readonly ReportRow[],
    madeAt: Date,
  ): Promise<ReportDocument> {
    const definition = REPORT_DEFINITIONS[spec.kind];
    const area = spec.zoneId
      ? ((await this.deps.directory.areaName(spec.zoneId)) ?? "One area")
      : "All areas";
    return {
      title: spec.scheduleName ? `${spec.scheduleName} (${definition.name})` : definition.name,
      subtitle: `${periodLabel(spec.period)} · ${area} · Made ${formatManilaDateTime(madeAt)}`,
      columns: definition.columns,
      rows,
      totals: reportTotals(definition.columns, rows),
    };
  }

  /** Tells a scheduled report's recipients it is ready (those who may still open Reports). */
  private async tell(
    spec: {
      readonly scheduleId: string | null;
      readonly scheduleName: string | null;
      readonly period: ReportPeriod;
      readonly recipients: readonly string[];
    },
    runId: string,
  ): Promise<number> {
    if (!spec.scheduleId || spec.recipients.length === 0) return 0;
    const eligible = new Set((await this.deps.directory.recipients()).map((person) => person.id));
    const people = spec.recipients.filter((id) => eligible.has(id));
    for (const userId of people) {
      try {
        await this.deps.notifier.notify({
          userId,
          template: "report_ready",
          orderId: null,
          params: {
            name: spec.scheduleName ?? "Your report",
            period: periodLabel(spec.period),
            scheduleId: spec.scheduleId,
            runId,
          },
        });
      } catch (cause) {
        // The file is made; a failed alert must not fail the run.
        this.deps.logger.warn("reports.notify_failed", {
          runId,
          cause: cause instanceof Error ? cause.name : "unknown",
        });
      }
    }
    return people.length;
  }
}

function nameTaken(): AppError {
  return new ConflictError("Another scheduled report already has this name.");
}

function fieldError(path: string, message: string): AppError {
  return new ValidationError(message, [{ path, message }]);
}

export type { Day };
