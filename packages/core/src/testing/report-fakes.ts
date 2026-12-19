import type { ReportKind } from "@klikgo/types";
import type { ReportRow } from "../console/report-definitions";
import type {
  DueReportSchedule,
  IReportData,
  IReportDirectory,
  IReportFiles,
  IReportRuns,
  IReportSchedules,
  NewReportRun,
  ReportPerson,
  ReportQuery,
  ReportRunOutcome,
  ReportRunRecord,
  ReportRunStats,
  ReportScheduleFields,
  ReportScheduleRecord,
} from "../console/reports";
import type { NotificationMessage } from "../notifications/ports";

/** Ids of the console users and the area the report fakes know. */
export const REPORT_PEOPLE = {
  jha: "00000000-0000-4000-8000-00000000a001",
  hazel: "00000000-0000-4000-8000-00000000a002",
  coordinator: "00000000-0000-4000-8000-00000000c001",
} as const;
export const REPORT_AREA = "00000000-0000-4000-8000-0000000002a1";

/** Console users and areas a report can name. */
export class FakeReportDirectory implements IReportDirectory {
  people: ReportPerson[] = [
    { id: REPORT_PEOPLE.jha, name: "Jha" },
    { id: REPORT_PEOPLE.hazel, name: "Hazel Robles" },
  ];
  areas: Record<string, string> = { [REPORT_AREA]: "Makati City" };

  recipients(): Promise<ReportPerson[]> {
    return Promise.resolve([...this.people]);
  }

  areaName(zoneId: string): Promise<string | null> {
    return Promise.resolve(this.areas[zoneId] ?? null);
  }
}

/** Scheduled reports in memory, with the same name rule as the database. */
export class InMemoryReportSchedules implements IReportSchedules {
  readonly records = new Map<string, ReportScheduleRecord>();
  private next = 1;

  constructor(
    private readonly directory: FakeReportDirectory,
    private readonly runs: InMemoryReportRuns,
  ) {}

  all(): Promise<ReportScheduleRecord[]> {
    return Promise.resolve([...this.records.keys()].map((id) => this.withRun(id)));
  }

  get(id: string): Promise<ReportScheduleRecord | null> {
    return Promise.resolve(this.records.has(id) ? this.withRun(id) : null);
  }

  create(
    fields: ReportScheduleFields,
    _createdBy: string,
  ): Promise<{ readonly id: string } | "name_taken"> {
    if (this.nameTaken(fields.name, null)) return Promise.resolve("name_taken");
    const id = `schedule-${String(this.next++)}`;
    this.records.set(id, this.record(id, fields, null, fields.nextRunAt));
    return Promise.resolve({ id });
  }

  update(id: string, fields: ReportScheduleFields): Promise<"ok" | "name_taken"> {
    const current = this.records.get(id);
    if (!current) return Promise.resolve("ok");
    if (this.nameTaken(fields.name, id)) return Promise.resolve("name_taken");
    this.records.set(
      id,
      this.record(id, fields, current.stoppedAt, fields.nextRunAt, current.createdAt),
    );
    return Promise.resolve("ok");
  }

  stop(id: string, at: Date): Promise<void> {
    const current = this.records.get(id);
    if (current) this.records.set(id, { ...current, stoppedAt: at });
    return Promise.resolve();
  }

  restore(id: string, nextRunAt: Date): Promise<"ok" | "name_taken"> {
    const current = this.records.get(id);
    if (!current) return Promise.resolve("ok");
    if (this.nameTaken(current.name, id)) return Promise.resolve("name_taken");
    this.records.set(id, { ...current, stoppedAt: null, nextRunAt });
    return Promise.resolve("ok");
  }

  claimDue(now: Date, leaseUntil: Date, limit: number): Promise<DueReportSchedule[]> {
    const due = [...this.records.values()]
      .filter((s) => !s.pausedAt && !s.stoppedAt && s.nextRunAt.getTime() <= now.getTime())
      .sort((a, b) => a.nextRunAt.getTime() - b.nextRunAt.getTime())
      .slice(0, limit);
    for (const schedule of due) {
      this.records.set(schedule.id, { ...schedule, nextRunAt: leaseUntil });
    }
    return Promise.resolve(
      due.map((schedule) => ({ schedule: this.withRun(schedule.id), dueAt: schedule.nextRunAt })),
    );
  }

  setNextRun(id: string, at: Date): Promise<void> {
    const current = this.records.get(id);
    if (current) this.records.set(id, { ...current, nextRunAt: at });
    return Promise.resolve();
  }

  private nameTaken(name: string, except: string | null): boolean {
    const key = name.trim().toLowerCase();
    return [...this.records.values()].some(
      (s) => s.id !== except && !s.stoppedAt && s.name.trim().toLowerCase() === key,
    );
  }

  private record(
    id: string,
    fields: ReportScheduleFields,
    stoppedAt: Date | null,
    nextRunAt: Date,
    createdAt: Date = nextRunAt,
  ): ReportScheduleRecord {
    const people = new Map(this.directory.people.map((p) => [p.id, p]));
    return {
      id,
      name: fields.name,
      kind: fields.kind,
      format: fields.format,
      frequency: fields.frequency,
      weekday: fields.weekday,
      monthDay: fields.monthDay,
      hour: fields.hour,
      zoneId: fields.zoneId,
      zoneName: fields.zoneId ? (this.directory.areas[fields.zoneId] ?? null) : null,
      recipients: fields.recipients.flatMap((pid) => {
        const person = people.get(pid);
        return person ? [person] : [];
      }),
      nextRunAt,
      pausedAt: fields.pausedAt,
      stoppedAt,
      createdAt,
      lastRun: null,
    };
  }

  private withRun(id: string): ReportScheduleRecord {
    const record = this.records.get(id);
    if (!record) throw new Error(`No schedule ${id}`);
    const latest = this.runs.latestFor(id);
    return {
      ...record,
      lastRun: latest
        ? { id: latest.id, status: latest.status, startedAt: latest.startedAt }
        : null,
    };
  }
}

/** Report runs in memory. `statsValue` stands in for the database's monthly figures. */
export class InMemoryReportRuns implements IReportRuns {
  readonly records: ReportRunRecord[] = [];
  statsValue: ReportRunStats = {
    thisMonth: 0,
    lastMonth: 0,
    scheduledToday: 0,
    failedThisMonth: 0,
    lastFailed: null,
    mostUsed: null,
  };
  private next = 1;

  start(run: NewReportRun): Promise<string> {
    const id = `run-${String(this.next++)}`;
    this.records.push({
      id,
      scheduleId: run.scheduleId,
      kind: run.kind,
      format: run.format,
      zoneId: run.zoneId,
      period: run.period,
      status: "running",
      rowCount: null,
      recipientCount: 0,
      error: null,
      requestedByName: run.requestedBy,
      startedAt: run.startedAt,
      finishedAt: null,
      filePath: null,
    });
    return Promise.resolve(id);
  }

  finish(id: string, outcome: ReportRunOutcome, at: Date): Promise<void> {
    const index = this.records.findIndex((r) => r.id === id);
    const current = this.records[index];
    if (!current) return Promise.resolve();
    this.records[index] =
      outcome.status === "delivered"
        ? {
            ...current,
            status: "delivered",
            rowCount: outcome.rowCount,
            filePath: outcome.filePath,
            recipientCount: outcome.recipientCount,
            finishedAt: at,
          }
        : { ...current, status: "failed", error: outcome.error, finishedAt: at };
    return Promise.resolve();
  }

  get(id: string): Promise<ReportRunRecord | null> {
    return Promise.resolve(this.records.find((r) => r.id === id) ?? null);
  }

  recent(scheduleId: string, limit: number): Promise<ReportRunRecord[]> {
    return Promise.resolve(
      this.records
        .filter((r) => r.scheduleId === scheduleId)
        .reverse()
        .slice(0, limit),
    );
  }

  stats(): Promise<ReportRunStats> {
    return Promise.resolve(this.statsValue);
  }

  withFilesBefore(before: Date, limit: number): Promise<{ id: string; filePath: string }[]> {
    return Promise.resolve(
      this.records
        .filter((r) => r.filePath !== null && r.startedAt.getTime() < before.getTime())
        .slice(0, limit)
        .map((r) => ({ id: r.id, filePath: r.filePath ?? "" })),
    );
  }

  clearFile(id: string): Promise<void> {
    const index = this.records.findIndex((r) => r.id === id);
    const current = this.records[index];
    if (current) this.records[index] = { ...current, filePath: null };
    return Promise.resolve();
  }

  latestFor(scheduleId: string): ReportRunRecord | undefined {
    return this.records.filter((r) => r.scheduleId === scheduleId).at(-1);
  }
}

/** Rows per report, set by tests; `failing` makes a report's query throw. */
export class FakeReportData implements IReportData {
  rowsByKind: Partial<Record<ReportKind, ReportRow[]>> = {};
  failing = new Set<ReportKind>();
  readonly queries: { kind: ReportKind; query: ReportQuery }[] = [];

  rows(kind: ReportKind, query: ReportQuery): Promise<ReportRow[]> {
    this.queries.push({ kind, query });
    if (this.failing.has(kind)) return Promise.reject(new Error("query failed"));
    return Promise.resolve(this.rowsByKind[kind] ?? []);
  }
}

/** Report files in memory; `failSaves` makes saving throw. */
export class InMemoryReportFiles implements IReportFiles {
  readonly files = new Map<string, { bytes: Uint8Array; contentType: string }>();
  failSaves = false;

  save(path: string, bytes: Uint8Array, contentType: string): Promise<void> {
    if (this.failSaves) return Promise.reject(new Error("storage down"));
    this.files.set(path, { bytes, contentType });
    return Promise.resolve();
  }

  read(path: string): Promise<Uint8Array | null> {
    return Promise.resolve(this.files.get(path)?.bytes ?? null);
  }

  remove(paths: readonly string[]): Promise<void> {
    for (const path of paths) this.files.delete(path);
    return Promise.resolve();
  }
}

/** Records the alerts a service sends; `failFor` makes one person's alert throw. */
export class ReportAlertRecorder {
  readonly sent: NotificationMessage[] = [];
  failFor: string | null = null;

  notify(message: NotificationMessage): Promise<void> {
    if (message.userId === this.failFor) return Promise.reject(new Error("push down"));
    this.sent.push(message);
    return Promise.resolve();
  }
}
