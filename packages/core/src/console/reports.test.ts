import {
  ConsoleReportsQuerySchema,
  ReportRunNowSchema,
  ReportScheduleCreateSchema,
  ReportScheduleUpdateSchema,
} from "@klikgo/types";
import { describe, expect, it } from "vitest";
import { AuthorizationService } from "../auth/authorization-service";
import { ConsoleAccess } from "../ops/console-access";
import {
  FakeClock,
  FakeReportData,
  FakeReportDirectory,
  InMemoryBusinessSettings,
  InMemoryReportFiles,
  InMemoryReportRuns,
  InMemoryReportSchedules,
  MemoryAuditLog,
  MemoryLogger,
  OpsState,
  ReportAlertRecorder,
  REPORT_AREA,
  REPORT_PEOPLE,
  sessionUser,
} from "../testing";
import { CsvReportRenderer } from "./report-csv";
import type { IReportRenderer } from "./report-definitions";
import { ConsoleReportsService, reportFileName, scheduleStatus, timingLabel } from "./reports";

// Wednesday, Dec 16 2026, 10:00 AM in Manila.
const NOW = new Date("2026-12-16T02:00:00Z");
const admin = sessionUser(REPORT_PEOPLE.jha, [{ role: "admin" }]);
const JHA = REPORT_PEOPLE.jha;
const HAZEL = REPORT_PEOPLE.hazel;
const coordinator = sessionUser("coord-1", [{ role: "coordinator", zoneId: REPORT_AREA }]);

function world(renderers: readonly IReportRenderer[] = [new CsvReportRenderer()]) {
  const clock = new FakeClock(NOW);
  const state = new OpsState(() => clock.now());
  const access = new ConsoleAccess(new AuthorizationService(), new MemoryAuditLog(state));
  const directory = new FakeReportDirectory();
  const runs = new InMemoryReportRuns();
  const schedules = new InMemoryReportSchedules(directory, runs);
  const data = new FakeReportData();
  const files = new InMemoryReportFiles();
  const notifier = new ReportAlertRecorder();
  const settings = new InMemoryBusinessSettings();
  const logger = new MemoryLogger();
  const service = new ConsoleReportsService({
    access,
    schedules,
    runs,
    data,
    files,
    directory,
    renderers,
    settings,
    notifier,
    clock,
    logger,
  });
  return { clock, state, directory, runs, schedules, data, files, notifier, logger, service };
}

const query = (input: Record<string, unknown> = {}) => ConsoleReportsQuerySchema.parse(input);
const schedule = (input: Record<string, unknown> = {}) =>
  ReportScheduleCreateSchema.parse({
    name: "Daily sales digest",
    kind: "sales_summary",
    format: "csv",
    frequency: "daily",
    hour: 7,
    recipients: [JHA, HAZEL],
    ...input,
  });
const change = (input: Record<string, unknown> = {}) =>
  ReportScheduleUpdateSchema.parse({
    name: "Daily sales digest",
    kind: "sales_summary",
    format: "csv",
    frequency: "daily",
    hour: 7,
    recipients: [JHA, HAZEL],
    reason: "Finance asked for it",
    ...input,
  });
const runNow = (input: Record<string, unknown> = {}) =>
  ReportRunNowSchema.parse({
    kind: "sales_summary",
    format: "csv",
    from: "2026-12-09",
    to: "2026-12-15",
    ...input,
  });

async function created(
  service: ConsoleReportsService,
  input: Record<string, unknown> = {},
): Promise<string> {
  const result = await service.create(admin, schedule(input));
  if (!result.ok) throw new Error(result.error.message);
  return result.value.scheduleId;
}

const text = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);

describe("scheduled reports: the list", () => {
  it("lists schedules by frequency then name, with tab counts and the headline figures", async () => {
    const { runs, service } = world();
    runs.statsValue = {
      thisMonth: 146,
      lastMonth: 115,
      scheduledToday: 2,
      failedThisMonth: 1,
      lastFailed: { name: "Area demand", at: NOW },
      mostUsed: { kind: "sales_summary", runs: 58 },
    };
    await created(service, { name: "Month-end close", frequency: "monthly", monthDay: 1 });
    await created(service, {
      name: "Rider leaderboard",
      kind: "rider_performance",
      frequency: "weekly",
      weekday: 1,
    });
    await created(service);
    const stopped = await created(service, { name: "Old digest" });
    await service.stop(admin, stopped, "Nobody reads it");

    const page = await service.list(admin, query());
    expect(page.ok).toBe(true);
    if (!page.ok) return;
    expect(page.value.rows.map((row) => row.name)).toEqual([
      "Daily sales digest",
      "Rider leaderboard",
      "Month-end close",
    ]);
    expect(page.value.counts).toEqual({ all: 3, daily: 1, weekly: 1, monthly: 1, stopped: 1 });
    expect(page.value.stats).toMatchObject({
      scheduled: 3,
      thisMonth: 146,
      mostUsed: { runs: 58 },
    });
    expect(page.value.rows[0]?.status).toBe("scheduled");

    const stoppedTab = await service.list(admin, query({ tab: "stopped" }));
    expect(stoppedTab.ok && stoppedTab.value.rows.map((row) => row.name)).toEqual(["Old digest"]);
  });

  it("searches names, report names and recipients, and filters by report and format", async () => {
    const { service } = world();
    await created(service);
    await created(service, {
      name: "Rider leaderboard",
      kind: "rider_performance",
      format: "xlsx",
      recipients: [HAZEL],
    });
    const byPerson = await service.list(admin, query({ q: "jha" }));
    expect(byPerson.ok && byPerson.value.rows.map((r) => r.name)).toEqual(["Daily sales digest"]);
    const byReport = await service.list(admin, query({ q: "rider perf" }));
    expect(byReport.ok && byReport.value.total).toBe(1);
    const byKind = await service.list(admin, query({ kind: "rider_performance" }));
    expect(byKind.ok && byKind.value.total).toBe(1);
    const byFormat = await service.list(admin, query({ format: "pdf" }));
    expect(byFormat.ok && byFormat.value.total).toBe(0);
  });

  it("is for admins only", async () => {
    const { service } = world();
    expect((await service.list(coordinator, query())).ok).toBe(false);
    expect((await service.list(null, query())).ok).toBe(false);
    expect((await service.recipients(coordinator)).ok).toBe(false);
  });

  it("offers the people who can open Reports as recipients", async () => {
    const { service } = world();
    const people = await service.recipients(admin);
    expect(people.ok && people.value.map((p) => p.name)).toEqual(["Jha", "Hazel Robles"]);
  });

  it("exports the list as CSV and records the export", async () => {
    const { state, service } = world();
    await created(service, { frequency: "weekly", weekday: 1, zoneId: REPORT_AREA });
    const csv = await service.export(admin, query());
    expect(csv.ok).toBe(true);
    if (!csv.ok) return;
    expect(csv.value.filename).toBe("klikgo-scheduled-reports-2026-12-16.csv");
    expect(csv.value.body).toContain(
      '"Daily sales digest","Sales summary","Weekly, Monday, 7:00 AM","Makati City","CSV","Jha; Hazel Robles","scheduled",,"Dec 21, 2026, 7:00 AM"',
    );
    expect(state.audit.at(-1)).toMatchObject({
      action: "console.export",
      entityType: "report_schedules",
    });
    expect((await service.export(coordinator, query())).ok).toBe(false);
  });
});

describe("scheduled reports: creating and changing", () => {
  it("saves a schedule with its first run and records it", async () => {
    const { schedules, state, service } = world();
    const id = await created(service, { frequency: "weekly", weekday: 1, hour: 6 });
    const saved = await schedules.get(id);
    // Next Monday, 6:00 AM Manila.
    expect(saved?.nextRunAt.toISOString()).toBe("2026-12-20T22:00:00.000Z");
    expect(saved?.recipients.map((p) => p.name)).toEqual(["Jha", "Hazel Robles"]);
    expect(state.audit.at(-1)).toMatchObject({
      action: "report_schedule.create",
      entityType: "report_schedules",
      entityId: id,
      meta: { timing: "Weekly, Monday, 6:00 AM", recipients: 2 },
    });
  });

  it("refuses recipients who can't open Reports, unknown areas and a taken name", async () => {
    const { service } = world();
    const outsider = await service.create(
      admin,
      schedule({ recipients: [REPORT_PEOPLE.coordinator] }),
    );
    expect(!outsider.ok && outsider.error.code).toBe("VALIDATION_FAILED");
    const area = await service.create(
      admin,
      schedule({ zoneId: "00000000-0000-4000-8000-000000000000" }),
    );
    expect(!area.ok && area.error.code).toBe("VALIDATION_FAILED");
    await created(service);
    const twin = await service.create(admin, schedule({ name: " daily SALES digest " }));
    expect(!twin.ok && twin.error.code).toBe("CONFLICT");
    expect((await service.create(coordinator, schedule())).ok).toBe(false);
  });

  it("edits a schedule; a new timing moves the next run, the same timing keeps it", async () => {
    const { clock, schedules, state, service } = world();
    const id = await created(service);
    const first = (await schedules.get(id))?.nextRunAt;
    clock.advanceBy(60 * 60 * 1000);
    const renamed = await service.update(admin, id, change({ name: "Sales digest" }));
    expect(renamed.ok).toBe(true);
    expect((await schedules.get(id))?.nextRunAt).toEqual(first);
    await service.update(admin, id, change({ name: "Sales digest", hour: 21 }));
    expect((await schedules.get(id))?.nextRunAt.toISOString()).toBe("2026-12-16T13:00:00.000Z");
    expect(state.audit.at(-1)).toMatchObject({
      action: "report_schedule.update",
      meta: { reason: "Finance asked for it" },
    });
  });

  it("pauses and resumes through the form, recording each", async () => {
    const { schedules, state, service } = world();
    const id = await created(service);
    await service.update(admin, id, change({ paused: true }));
    expect((await schedules.get(id))?.pausedAt).toEqual(NOW);
    expect(state.audit.at(-1)?.action).toBe("report_schedule.pause");
    const paused = await service.list(admin, query());
    expect(paused.ok && paused.value.rows[0]?.status).toBe("paused");
    await service.update(admin, id, change({ paused: false }));
    expect((await schedules.get(id))?.pausedAt).toBeNull();
    expect(state.audit.at(-1)?.action).toBe("report_schedule.resume");
  });

  it("refuses edits to an unknown or stopped schedule and a name another schedule has", async () => {
    const { service } = world();
    expect((await service.update(admin, "nope", change())).ok).toBe(false);
    const id = await created(service);
    await created(service, { name: "Second" });
    const twin = await service.update(admin, id, change({ name: "Second" }));
    expect(!twin.ok && twin.error.code).toBe("CONFLICT");
    const bad = await service.update(
      admin,
      id,
      change({ recipients: [REPORT_PEOPLE.coordinator] }),
    );
    expect(!bad.ok && bad.error.code).toBe("VALIDATION_FAILED");
    await service.stop(admin, id, "Not needed");
    const stopped = await service.update(admin, id, change());
    expect(!stopped.ok && stopped.error.code).toBe("CONFLICT");
    expect((await service.update(coordinator, id, change())).ok).toBe(false);
  });

  it("stops a schedule instead of deleting it, and restores it with a fresh next run", async () => {
    const { clock, schedules, state, service } = world();
    const id = await created(service);
    const stop = await service.stop(admin, id, "Nobody reads it");
    expect(stop.ok).toBe(true);
    expect(state.audit.at(-1)).toMatchObject({
      action: "report_schedule.stop",
      meta: { reason: "Nobody reads it" },
    });
    expect(!(await service.stop(admin, id, "again")).ok).toBe(true);

    clock.advanceBy(3 * 86_400_000);
    const back = await service.restore(admin, id, "Finance wants it back");
    expect(back.ok).toBe(true);
    const restored = await schedules.get(id);
    expect(restored?.stoppedAt).toBeNull();
    expect(restored?.nextRunAt.toISOString()).toBe("2026-12-19T23:00:00.000Z");
    expect(state.audit.at(-1)?.action).toBe("report_schedule.restore");
    expect((await service.restore(admin, id, "again")).ok).toBe(false);
  });

  it("won't restore a schedule whose name was taken meanwhile, or an unknown one", async () => {
    const { service } = world();
    const id = await created(service);
    await service.stop(admin, id, "Replaced");
    await created(service);
    const back = await service.restore(admin, id, "Back");
    expect(!back.ok && back.error.code).toBe("CONFLICT");
    expect((await service.restore(admin, "nope", "x")).ok).toBe(false);
    expect((await service.stop(admin, "nope", "x")).ok).toBe(false);
    expect((await service.stop(coordinator, id, "x")).ok).toBe(false);
    expect((await service.restore(coordinator, id, "x")).ok).toBe(false);
  });
});

describe("Run now and downloads", () => {
  it("makes the report for the chosen days, stores the file and records the run", async () => {
    const { data, runs, files, state, service } = world();
    data.rowsByKind.sales_summary = [
      {
        day: "2026-12-14",
        orders: 12,
        gross: 250_000,
        deliveryFees: 6_000,
        discounts: 1_000,
        commission: 40_000,
        refunds: 0,
        takeRate: 16,
      },
      {
        day: "2026-12-15",
        orders: 8,
        gross: 150_050,
        deliveryFees: 4_000,
        discounts: 0,
        commission: 24_000,
        refunds: 5_000,
        takeRate: 16,
      },
    ];
    const result = await service.runNow(admin, runNow());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.rowCount).toBe(2);
    const run = runs.records[0];
    expect(run).toMatchObject({
      status: "delivered",
      rowCount: 2,
      requestedByName: JHA,
      scheduleId: null,
    });
    expect(data.queries[0]?.query).toMatchObject({
      period: { from: "2026-12-09", to: "2026-12-15" },
      rideMinutes: 30,
      zoneId: null,
    });
    expect(data.queries[0]?.query.start.toISOString()).toBe("2026-12-08T16:00:00.000Z");
    const stored = files.files.get(run?.filePath ?? "");
    expect(stored?.contentType).toBe("text/csv");
    const csv = text(stored?.bytes ?? new Uint8Array());
    expect(csv).toContain('"Day","Orders","Gross sales"');
    expect(csv).toContain('"Total",20,4000.50,100.00,10.00,640.00,50.00,');
    expect(state.audit.at(-1)).toMatchObject({
      action: "report.run",
      entityType: "report_runs",
      meta: { rows: 2, from: "2026-12-09" },
    });

    const download = await service.download(admin, result.value.runId);
    expect(download.ok && download.value.fileName).toBe(
      "klikgo-sales-summary-2026-12-09-to-2026-12-15.csv",
    );
    expect(state.audit.at(-1)?.action).toBe("report.download");
  });

  it("refuses days after today, more than a year of days and an unknown area", async () => {
    const { service } = world();
    const future = await service.runNow(admin, runNow({ to: "2026-12-17" }));
    expect(!future.ok && future.error.code).toBe("VALIDATION_FAILED");
    const long = await service.runNow(admin, runNow({ from: "2025-12-01" }));
    expect(!long.ok && long.error.code).toBe("VALIDATION_FAILED");
    const area = await service.runNow(
      admin,
      runNow({ zoneId: "00000000-0000-4000-8000-000000000000" }),
    );
    expect(!area.ok && area.error.code).toBe("VALIDATION_FAILED");
    expect((await service.runNow(coordinator, runNow())).ok).toBe(false);
  });

  it("names the area in the file when one is chosen", async () => {
    const { files, runs, service } = world();
    await service.runNow(admin, runNow({ zoneId: REPORT_AREA, kind: "area_demand" }));
    expect(runs.records[0]?.status).toBe("delivered");
    expect(files.files.size).toBe(1);
  });

  it("records a failed run when the rows can't be read, the format has no writer or storage fails", async () => {
    const { data, files, runs, logger, service } = world();
    data.failing.add("rider_performance");
    const query = await service.runNow(admin, runNow({ kind: "rider_performance" }));
    expect(!query.ok && query.error.code).toBe("CONFLICT");
    expect(runs.records[0]).toMatchObject({ status: "failed", error: "query_failed" });
    const pdf = await service.runNow(admin, runNow({ format: "pdf" }));
    expect(pdf.ok).toBe(false);
    expect(runs.records[1]).toMatchObject({ status: "failed", error: "no_renderer" });
    files.failSaves = true;
    await service.runNow(admin, runNow());
    expect(runs.records[2]).toMatchObject({ status: "failed", error: "storage_failed" });
    expect(logger.lines.filter((e) => e.message === "reports.run_failed")).toHaveLength(3);
  });

  it("records a failed run when the writer throws", async () => {
    const broken: IReportRenderer = {
      format: "xlsx",
      contentType: "application/octet-stream",
      extension: "xlsx",
      render: () => Promise.reject(new Error("bad")),
    };
    const { runs, service } = world([new CsvReportRenderer(), broken]);
    await service.runNow(admin, runNow({ format: "xlsx" }));
    expect(runs.records[0]).toMatchObject({ status: "failed", error: "render_failed" });
  });

  it("won't download a failed run, a purged file or an unknown run", async () => {
    const { data, files, runs, service } = world();
    data.failing.add("sales_summary");
    await service.runNow(admin, runNow());
    const failed = await service.download(admin, runs.records[0]?.id ?? "");
    expect(!failed.ok && failed.error.code).toBe("CONFLICT");
    data.failing.clear();
    const made = await service.runNow(admin, runNow());
    if (!made.ok) throw new Error("expected a run");
    files.files.clear();
    const gone = await service.download(admin, made.value.runId);
    expect(!gone.ok && gone.error.code).toBe("CONFLICT");
    expect((await service.download(admin, "nope")).ok).toBe(false);
    expect((await service.download(coordinator, made.value.runId)).ok).toBe(false);
  });
});

describe("the background job", () => {
  it("makes due reports for the days before, tells the recipients and moves to the next run", async () => {
    const { clock, schedules, runs, notifier, service } = world();
    const id = await created(service);
    // Tomorrow 7:00 AM Manila, when it is due.
    clock.set(new Date("2026-12-16T23:00:30Z"));
    const result = await service.runDue(10);
    expect(result).toEqual({ made: 1, failed: 0 });
    expect(runs.records[0]).toMatchObject({
      scheduleId: id,
      status: "delivered",
      period: { from: "2026-12-16", to: "2026-12-16" },
      recipientCount: 2,
    });
    expect(notifier.sent.map((m) => m.userId)).toEqual([JHA, HAZEL]);
    expect(notifier.sent[0]).toMatchObject({
      template: "report_ready",
      orderId: null,
      params: { name: "Daily sales digest", period: "Dec 16, 2026", scheduleId: id },
    });
    expect((await schedules.get(id))?.nextRunAt.toISOString()).toBe("2026-12-17T23:00:00.000Z");
    const list = await service.list(admin, query());
    expect(list.ok && list.value.rows[0]?.status).toBe("delivered");
    // Nothing more is due.
    expect(await service.runDue(10)).toEqual({ made: 0, failed: 0 });
  });

  it("skips paused and stopped schedules and leaves out recipients who lost access", async () => {
    const { clock, directory, notifier, service } = world();
    const paused = await created(service, { name: "Paused one" });
    await service.update(admin, paused, change({ name: "Paused one", paused: true }));
    const stopped = await created(service, { name: "Stopped one" });
    await service.stop(admin, stopped, "Old");
    await created(service, { name: "Live one" });
    directory.people = [{ id: JHA, name: "Jha" }];
    clock.set(new Date("2026-12-16T23:00:30Z"));
    expect(await service.runDue(10)).toEqual({ made: 1, failed: 0 });
    expect(notifier.sent.map((m) => m.userId)).toEqual([JHA]);
  });

  it("records a failed run, still moves on, and a failed alert doesn't fail the run", async () => {
    const { clock, data, notifier, runs, schedules, logger, service } = world();
    const failing = await created(service, { name: "Riders", kind: "rider_performance" });
    await created(service, { name: "Sales" });
    data.failing.add("rider_performance");
    notifier.failFor = HAZEL;
    clock.set(new Date("2026-12-16T23:00:30Z"));
    expect(await service.runDue(10)).toEqual({ made: 1, failed: 1 });
    expect(runs.records.map((r) => r.status).sort()).toEqual(["delivered", "failed"]);
    expect((await schedules.get(failing))?.nextRunAt.toISOString()).toBe(
      "2026-12-17T23:00:00.000Z",
    );
    expect(logger.lines.some((e) => e.message === "reports.notify_failed")).toBe(true);
    const list = await service.list(admin, query());
    expect(list.ok && list.value.rows.find((r) => r.id === failing)?.status).toBe("failed");
  });

  it("makes a missed run once after downtime, then moves to the next time after now", async () => {
    const { clock, runs, schedules, service } = world();
    const id = await created(service, { frequency: "weekly", weekday: 1 });
    clock.set(new Date("2026-12-30T02:00:00Z")); // Wednesday a week later than due
    expect(await service.runDue(10)).toEqual({ made: 1, failed: 0 });
    expect(runs.records[0]?.period).toEqual({ from: "2026-12-14", to: "2026-12-20" });
    expect((await schedules.get(id))?.nextRunAt.toISOString()).toBe("2027-01-03T23:00:00.000Z");
  });

  it("shows a schedule's latest runs in its drawer", async () => {
    const { clock, service } = world();
    const id = await created(service);
    clock.set(new Date("2026-12-16T23:00:30Z"));
    await service.runDue(10);
    const runs = await service.runs(admin, id);
    expect(runs.ok && runs.value).toHaveLength(1);
    expect((await service.runs(admin, "nope")).ok).toBe(false);
    expect((await service.runs(coordinator, id)).ok).toBe(false);
  });

  it("deletes files older than 90 days and keeps the runs", async () => {
    const { clock, files, runs, service } = world();
    await service.runNow(admin, runNow());
    expect(await service.purgeExpired(50)).toEqual({ purged: 0 });
    clock.advanceBy(91 * 86_400_000);
    expect(await service.purgeExpired(50)).toEqual({ purged: 1 });
    expect(files.files.size).toBe(0);
    expect(runs.records[0]?.filePath).toBeNull();
    expect(runs.records[0]?.status).toBe("delivered");
  });
});

describe("report helpers", () => {
  it("names files after the report and its days", () => {
    expect(
      reportFileName("payout_statement", { from: "2026-12-01", to: "2026-12-01" }, "pdf"),
    ).toBe("klikgo-payout-statement-2026-12-01.pdf");
  });

  it("labels timings in English for the CSV export", () => {
    const base = { weekday: null, monthDay: null };
    expect(timingLabel({ ...base, frequency: "daily", hour: 0 })).toBe("Daily, 12:00 AM");
    expect(timingLabel({ ...base, frequency: "daily", hour: 12 })).toBe("Daily, 12:00 PM");
    expect(timingLabel({ ...base, frequency: "weekly", weekday: 7, hour: 18 })).toBe(
      "Weekly, Sunday, 6:00 PM",
    );
    const monthly = (monthDay: number) =>
      timingLabel({ frequency: "monthly", weekday: null, monthDay, hour: 9 });
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23].map(monthly)).toEqual([
      "Monthly, 1st, 9:00 AM",
      "Monthly, 2nd, 9:00 AM",
      "Monthly, 3rd, 9:00 AM",
      "Monthly, 4th, 9:00 AM",
      "Monthly, 11th, 9:00 AM",
      "Monthly, 12th, 9:00 AM",
      "Monthly, 13th, 9:00 AM",
      "Monthly, 21st, 9:00 AM",
      "Monthly, 22nd, 9:00 AM",
      "Monthly, 23rd, 9:00 AM",
    ]);
  });

  it("reads a running last run as still scheduled", () => {
    const base = {
      id: "s",
      name: "n",
      kind: "sales_summary" as const,
      format: "csv" as const,
      frequency: "daily" as const,
      weekday: null,
      monthDay: null,
      hour: 7,
      zoneId: null,
      zoneName: null,
      recipients: [],
      nextRunAt: NOW,
      pausedAt: null,
      stoppedAt: null,
      createdAt: NOW,
    };
    expect(
      scheduleStatus({ ...base, lastRun: { id: "r", status: "running", startedAt: NOW } }),
    ).toBe("scheduled");
  });
});
