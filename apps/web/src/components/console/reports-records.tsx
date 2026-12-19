"use client";

import type {
  RecordPage,
  ReportPerson,
  ReportRunRecord,
  ReportScheduleRow,
  ReportsStats,
} from "@klikgo/core";
import {
  REPORT_FORMATS,
  REPORT_FREQUENCIES,
  REPORT_KINDS,
  REPORT_SCHEDULE_TABS,
  type ReportFormat,
  type ReportFrequency,
  type ReportKind,
  type ReportRunStatus,
  type ReportScheduleStatus,
  type ReportScheduleTab,
} from "@klikgo/types";
import { Button, cn } from "@klikgo/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Download, FileText, Pencil, Play, RotateCcw, Square } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useCallback, useId, useState, type JSX } from "react";
import type { Wire } from "@/components/admin/wire";
import { fetchData, requestJson } from "@/lib/post-json";
import { useConsoleCan } from "./console-access";
import { StatusPill } from "./records/labels";
import {
  ConfirmDialog,
  DetailGrid,
  FormDialog,
  RecordDrawer,
  useToast,
} from "./records/record-dialogs";
import {
  DESK,
  FilterSelect,
  KpiGrid,
  localeTag,
  PANEL,
  Pagination,
  RecordHeader,
  RecordList,
  RecordPanel,
  RecordState,
  RecordTabs,
  SearchBox,
  SelectInput,
  Toolbar,
  useCount,
  useStamp,
  type Column,
} from "./records/record-kit";
import { recordsUrl, useRecords } from "./records/records-query";

type Page = Wire<RecordPage<ReportScheduleRow, ReportScheduleTab, ReportsStats>>;
type Row = Page["rows"][number];
type Run = Wire<ReportRunRecord>;

/** An area a report can be limited to. */
export interface ReportArea {
  readonly id: string;
  readonly name: string;
}

const INPUT =
  "rounded-control border-rule-strong bg-sheet text-body text-ink h-tap lg:h-control w-full border px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action";
const LABEL = "text-record text-ink font-medium";
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7];
const MONTH_DAYS = Array.from({ length: 28 }, (_, i) => i + 1);
const DAY_MS = 86_400_000;

const STATUS_TONE: Record<
  ReportScheduleStatus | ReportRunStatus,
  Parameters<typeof StatusPill>[0]["tone"]
> = {
  scheduled: "action",
  delivered: "certified",
  failed: "seal",
  paused: "muted",
  stopped: "muted",
  running: "awaiting",
};

/** Today's Manila calendar day (YYYY-MM-DD), and days before it. */
function manilaToday(offsetDays = 0): string {
  return new Date(Date.now() + 8 * 3_600_000 - offsetDays * DAY_MS).toISOString().slice(0, 10);
}

/** "7:00 AM", "Monday", "Dec 9 – 15, 2026" in the viewer's language. */
function useCalendar(): {
  readonly time: (hour: number) => string;
  readonly weekday: (isoWeekday: number) => string;
  readonly period: (from: string, to: string) => string;
} {
  const locale = localeTag(useLocale());
  const time = new Intl.DateTimeFormat(locale, {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  });
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" });
  const dates = new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  return {
    time: (hour) => time.format(new Date(Date.UTC(2026, 0, 5, hour))),
    // 5 January 2026 was a Monday.
    weekday: (isoWeekday) => weekday.format(new Date(Date.UTC(2026, 0, 4 + isoWeekday))),
    period: (from, to) =>
      from === to
        ? dates.format(new Date(`${from}T00:00:00Z`))
        : dates.formatRange(new Date(`${from}T00:00:00Z`), new Date(`${to}T00:00:00Z`)),
  };
}

/** "Daily, 7:00 AM", "Weekly, Monday, 6:00 AM", "Monthly, 1st, 9:00 AM". */
function useTimingLabel(): (row: {
  frequency: ReportFrequency;
  weekday: number | null;
  monthDay: number | null;
  hour: number;
}) => string {
  const t = useTranslations("ConsoleReports");
  const calendar = useCalendar();
  return (row) =>
    t(`timing.${row.frequency}`, {
      time: calendar.time(row.hour),
      weekday: calendar.weekday(row.weekday ?? 1),
      day: row.monthDay ?? 1,
    });
}

/**
 * Admin canvas "Reports": the six reports to run now or schedule, the scheduled reports with
 * their last run, and each schedule's recent files to download. A schedule is never deleted:
 * "Delete" stops it (it can be restored) and its files stay until they expire after 90 days.
 * Reports go to console users who can open Reports, as a KlikGo notice (no email yet, Q14).
 */
export function ReportsRecords({ areas }: { readonly areas: readonly ReportArea[] }): JSX.Element {
  const t = useTranslations("ConsoleReports");
  const tRecords = useTranslations("Records");
  const count = useCount();
  const stamp = useStamp();
  const can = useConsoleCan();
  const timing = useTimingLabel();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const { toast, show } = useToast();

  const [tab, setTab] = useState<ReportScheduleTab>("all");
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [format, setFormat] = useState("");
  const [page, setPage] = useState(1);
  const params = { tab, q, kind, format, page };
  const list = useRecords<Page>("reports", params, tRecords("failed"));

  const [viewing, setViewing] = useState<Row | null>(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const [creating, setCreating] = useState<ReportKind | null>(null);
  const [stopping, setStopping] = useState<Row | null>(null);
  const [restoring, setRestoring] = useState<Row | null>(null);
  const [runningKind, setRunningKind] = useState<ReportKind | null>(null);
  const [opened, setOpened] = useState<string | null>(null);

  // A "Report ready" notice links to /admin/reports?schedule=<id>: open that schedule's drawer.
  const wanted = searchParams.get("schedule");
  const data = list.data;
  if (wanted && wanted !== opened && data) {
    setOpened(wanted);
    const row = data.rows.find((r) => r.id === wanted);
    if (row) setViewing(row);
  }

  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["console-records", "reports"] });
    void queryClient.invalidateQueries({ queryKey: ["console-report-runs"] });
  }, [queryClient]);
  const filter = (apply: () => void) => {
    apply();
    setPage(1);
  };
  const statusPill = (row: Row): JSX.Element => (
    <StatusPill tone={STATUS_TONE[row.status]} label={t(`statuses.${row.status}`)} />
  );
  const recipientsOf = (row: Row): string => {
    const names = row.recipients.map((p) => p.name);
    return names.length <= 2
      ? names.join(", ")
      : t("recipientsMore", { names: names.slice(0, 2).join(", "), count: names.length - 2 });
  };

  const stats = data?.stats;
  const columns: Column<Row>[] = [
    {
      key: "name",
      header: t("columns.name"),
      cell: (row) => <ScheduleName name={row.name} kind={t(`kinds.${row.kind}.name`)} />,
    },
    { key: "frequency", header: t("columns.frequency"), card: true, cell: timing },
    { key: "recipients", header: t("columns.recipients"), card: true, cell: recipientsOf },
    {
      key: "lastRun",
      header: t("columns.lastRun"),
      card: true,
      cell: (row) => (
        <span className="whitespace-nowrap">
          {row.lastRun ? stamp(row.lastRun.startedAt) : t("never")}
        </span>
      ),
    },
    {
      key: "format",
      header: t("columns.format"),
      card: true,
      cell: (row) => t(`formats.${row.format}`),
    },
    { key: "status", header: t("columns.status"), cell: statusPill },
  ];

  const monthDiff = stats ? stats.thisMonth - stats.lastMonth : 0;

  return (
    <div className="flex flex-col gap-4 lg:gap-6" data-testid="console-reports">
      {toast}
      <RecordHeader
        title={t("title")}
        lead={t("lead")}
        exportHref={recordsUrl("/api/admin/console/reports/export", params)}
        createLabel={can("reports.create") ? t("create") : undefined}
        onCreate={can("reports.create") ? () => setCreating("sales_summary") : undefined}
        extra={
          <Link
            href="/admin/kpis"
            className="text-body text-link hover:text-ink font-semibold underline-offset-4 hover:underline max-lg:hidden"
          >
            {t("pilotKpis")}
          </Link>
        }
      />
      {stats ? (
        <KpiGrid
          label={t("kpis")}
          items={[
            {
              label: t("kpi.scheduled"),
              value: count(stats.scheduled),
              note: t("kpi.scheduledNote", { count: stats.scheduledToday }),
            },
            {
              label: t("kpi.thisMonth"),
              value: count(stats.thisMonth),
              note: t("kpi.vsLastMonth", {
                diff: Math.abs(monthDiff),
                sign: monthDiff > 0 ? "+" : "−",
              }),
              tone: monthDiff > 0 ? "good" : "neutral",
            },
            {
              label: t("kpi.failed"),
              value: count(stats.failedThisMonth),
              note: stats.lastFailed
                ? t("kpi.lastFailed", {
                    name: (REPORT_KINDS as readonly string[]).includes(stats.lastFailed.name)
                      ? t(`kinds.${stats.lastFailed.name as ReportKind}.name`)
                      : stats.lastFailed.name,
                    date: stamp(stats.lastFailed.at),
                  })
                : t("kpi.noFailures"),
              tone: stats.failedThisMonth > 0 ? "bad" : "good",
            },
            {
              label: t("kpi.mostUsed"),
              value: stats.mostUsed ? t(`kinds.${stats.mostUsed.kind}.name`) : "—",
              note: stats.mostUsed
                ? t("kpi.mostUsedNote", { count: stats.mostUsed.runs })
                : t("kpi.nothingYet"),
            },
          ]}
        />
      ) : null}

      <ReportCatalog
        onRun={setRunningKind}
        onSchedule={can("reports.create") ? setCreating : undefined}
      />

      <RecordPanel busy={list.isFetching && !list.isPending}>
        <RecordTabs
          label={t("tabsLabel")}
          current={tab}
          onSelect={(id) => filter(() => setTab(id))}
          tabs={REPORT_SCHEDULE_TABS.map((id) => ({
            id,
            label: t(`tabs.${id}`),
            count: data?.counts[id],
          }))}
        />
        <Toolbar>
          <SearchBox
            label={t("search")}
            placeholder={t("searchPlaceholder")}
            value={q}
            onChange={(value) => filter(() => setQ(value))}
          />
          <FilterSelect
            label={t("columns.report")}
            value={kind}
            onChange={(value) => filter(() => setKind(value))}
            options={[
              { value: "", label: t("anyReport") },
              ...REPORT_KINDS.map((value) => ({ value, label: t(`kinds.${value}.name`) })),
            ]}
          />
          <FilterSelect
            label={t("columns.format")}
            value={format}
            onChange={(value) => filter(() => setFormat(value))}
            options={[
              { value: "", label: t("anyFormat") },
              ...REPORT_FORMATS.map((value) => ({ value, label: t(`formats.${value}`) })),
            ]}
          />
        </Toolbar>
        <RecordState
          pending={list.isPending}
          error={list.isError ? list.error : null}
          onRetry={() => void list.refetch()}
        />
        {data ? (
          <>
            <RecordList
              caption={t("title")}
              columns={columns}
              rows={data.rows}
              rowKey={(row) => row.id}
              title={(row) => <ScheduleName name={row.name} kind={t(`kinds.${row.kind}.name`)} />}
              status={statusPill}
              empty={q || kind || format ? t("emptyFiltered") : t(`empty.${tab}`)}
              actions={{
                name: (row) => row.name,
                onView: setViewing,
                onEdit: can("reports.edit") ? setEditing : undefined,
                onDelete: can("reports.delete") ? setStopping : undefined,
                deleteLabel: t("stopShort"),
                deleteIcon: Square,
                can: (_action, row) => row.stoppedAt === null,
              }}
            />
            <Pagination
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              noun={t("noun")}
              onPage={setPage}
            />
          </>
        ) : null}
      </RecordPanel>

      <RecordDrawer
        open={viewing !== null}
        onClose={() => setViewing(null)}
        eyebrow={t("details")}
        title={viewing?.name ?? ""}
        footer={
          viewing ? (
            viewing.stoppedAt ? (
              can("reports.delete") ? (
                <Button
                  className={DESK}
                  onClick={() => {
                    setRestoring(viewing);
                    setViewing(null);
                  }}
                >
                  <RotateCcw aria-hidden className="size-4" />
                  {t("restore")}
                </Button>
              ) : null
            ) : (
              <>
                {can("reports.delete") ? (
                  <Button
                    variant="secondary"
                    className={DESK}
                    onClick={() => {
                      setStopping(viewing);
                      setViewing(null);
                    }}
                  >
                    <Square aria-hidden className="size-4" />
                    {t("stopShort")}
                  </Button>
                ) : null}
                {can("reports.edit") ? (
                  <Button
                    className={DESK}
                    onClick={() => {
                      setEditing(viewing);
                      setViewing(null);
                    }}
                  >
                    <Pencil aria-hidden className="size-4" />
                    {t("edit")}
                  </Button>
                ) : null}
              </>
            )
          ) : null
        }
      >
        {viewing ? (
          <div className="flex flex-col gap-5">
            <DetailGrid
              items={[
                { label: t("columns.report"), value: t(`kinds.${viewing.kind}.name`) },
                { label: t("columns.status"), value: statusPill(viewing) },
                { label: t("columns.frequency"), value: timing(viewing), wide: true },
                {
                  label: t("columns.recipients"),
                  value: viewing.recipients.map((p) => p.name).join(", "),
                  wide: true,
                },
                { label: t("columns.area"), value: viewing.zoneName ?? t("allAreas") },
                { label: t("columns.format"), value: t(`formats.${viewing.format}`) },
                {
                  label: t("columns.lastRun"),
                  value: viewing.lastRun ? stamp(viewing.lastRun.startedAt) : t("never"),
                },
                {
                  label: t("nextRun"),
                  value: viewing.stoppedAt || viewing.pausedAt ? "—" : stamp(viewing.nextRunAt),
                },
              ]}
            />
            <p className="text-label text-ink-muted">{t(`periodHint.${viewing.frequency}`)}</p>
            <RecentRuns scheduleId={viewing.id} />
          </div>
        ) : null}
      </RecordDrawer>

      <ScheduleFormDialog
        open={creating !== null || editing !== null}
        row={editing}
        presetKind={creating ?? "sales_summary"}
        areas={areas}
        onClose={() => {
          setCreating(null);
          setEditing(null);
        }}
        onSaved={(name, added) => {
          setCreating(null);
          setEditing(null);
          refresh();
          show(added ? t("added", { name }) : t("saved", { name }));
        }}
      />
      <RunNowDialog
        kind={runningKind}
        areas={areas}
        onClose={() => setRunningKind(null)}
        onMade={refresh}
      />
      <ScheduleStateDialog
        row={stopping}
        action="stop"
        onClose={() => setStopping(null)}
        onDone={(name) => {
          setStopping(null);
          refresh();
          show(t("stopped", { name }));
        }}
      />
      <ScheduleStateDialog
        row={restoring}
        action="restore"
        onClose={() => setRestoring(null)}
        onDone={(name) => {
          setRestoring(null);
          refresh();
          show(t("restored", { name }));
        }}
      />
    </div>
  );
}

function ScheduleName({
  name,
  kind,
}: {
  readonly name: string;
  readonly kind: string;
}): JSX.Element {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="font-semibold">{name}</span>
      <span className="text-label text-ink-muted">{kind}</span>
    </span>
  );
}

/** The six reports, each with Run now and Schedule. */
function ReportCatalog({
  onRun,
  onSchedule,
}: {
  readonly onRun: (kind: ReportKind) => void;
  readonly onSchedule?: ((kind: ReportKind) => void) | undefined;
}): JSX.Element {
  const t = useTranslations("ConsoleReports");
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="font-heading text-title text-ink font-bold">
        {t("catalog")}
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="report-catalog">
        {REPORT_KINDS.map((kind) => (
          <li key={kind} className={cn(PANEL, "flex flex-col gap-3 p-4")}>
            <div className="flex items-start gap-3">
              <span
                aria-hidden
                className="rounded-control bg-action-wash text-link inline-flex size-10 shrink-0 items-center justify-center"
              >
                <FileText className="size-5" />
              </span>
              <div className="min-w-0">
                <h3 className="text-body text-ink font-semibold">{t(`kinds.${kind}.name`)}</h3>
                <p className="text-record text-ink-muted">{t(`kinds.${kind}.summary`)}</p>
              </div>
            </div>
            <div className="mt-auto flex gap-2">
              <Button
                variant="secondary"
                className={cn(DESK, "flex-1")}
                onClick={() => onRun(kind)}
                aria-label={`${t("runNow")}: ${t(`kinds.${kind}.name`)}`}
              >
                <Play aria-hidden className="size-4" />
                {t("runNow")}
              </Button>
              {onSchedule ? (
                <Button
                  variant="secondary"
                  className={cn(DESK, "flex-1")}
                  onClick={() => onSchedule(kind)}
                  aria-label={`${t("schedule")}: ${t(`kinds.${kind}.name`)}`}
                >
                  <CalendarClock aria-hidden className="size-4" />
                  {t("schedule")}
                </Button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A schedule's latest files, newest first, each with its download link while it is kept. */
function RecentRuns({ scheduleId }: { readonly scheduleId: string }): JSX.Element {
  const t = useTranslations("ConsoleReports");
  const stamp = useStamp();
  const calendar = useCalendar();
  const id = useId();
  const runs = useQuery({
    queryKey: ["console-report-runs", scheduleId],
    queryFn: () =>
      fetchData<Run[]>(`/api/admin/console/reports/${scheduleId}/runs`, t("runsFailed")),
  });
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3 id={id} className="text-record text-ink font-semibold">
        {t("recentRuns")}
      </h3>
      {runs.isPending ? (
        <p className="text-record text-ink-muted" aria-busy>
          …
        </p>
      ) : runs.isError ? (
        <p role="alert" className="text-record text-seal">
          {t("runsFailed")}
        </p>
      ) : runs.data.length === 0 ? (
        <p className="text-record text-ink-muted">{t("noRuns")}</p>
      ) : (
        <ul
          className="border-rule divide-rule rounded-control divide-y border"
          data-testid="report-runs"
        >
          {runs.data.map((run) => {
            const period = calendar.period(run.period.from, run.period.to);
            return (
              <li key={run.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-record text-ink font-medium">{stamp(run.startedAt)}</span>
                  <span className="text-label text-ink-muted">
                    {run.status === "delivered"
                      ? t("runSummary", {
                          period,
                          rows: run.rowCount ?? 0,
                          sent: run.recipientCount,
                        })
                      : run.status === "failed"
                        ? t("runFailedNote", { period })
                        : t("runRunning", { period })}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <StatusPill tone={STATUS_TONE[run.status]} label={t(`statuses.${run.status}`)} />
                  {run.status === "delivered" ? (
                    run.filePath ? (
                      <a
                        href={`/api/admin/console/reports/runs/${run.id}/download`}
                        download
                        aria-label={t("downloadName", { period })}
                        className="rounded-control border-rule text-ink hover:border-rule-strong h-tap lg:h-control text-record inline-flex items-center gap-1.5 border px-3 font-semibold"
                      >
                        <Download aria-hidden className="size-4" />
                        {t("download")}
                      </a>
                    ) : (
                      <span className="text-label text-ink-muted">{t("fileGone")}</span>
                    )
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

interface ScheduleDraft {
  name: string;
  kind: ReportKind;
  format: ReportFormat;
  frequency: ReportFrequency;
  weekday: number;
  monthDay: number;
  hour: number;
  zoneId: string;
  recipients: readonly string[];
  paused: boolean;
  reason: string;
}

function draftOf(row: Row | null, kind: ReportKind): ScheduleDraft {
  if (!row) {
    return {
      name: "",
      kind,
      format: "pdf",
      frequency: "daily",
      weekday: 1,
      monthDay: 1,
      hour: 7,
      zoneId: "",
      recipients: [],
      paused: false,
      reason: "",
    };
  }
  return {
    name: row.name,
    kind: row.kind,
    format: row.format,
    frequency: row.frequency,
    weekday: row.weekday ?? 1,
    monthDay: row.monthDay ?? 1,
    hour: row.hour,
    zoneId: row.zoneId ?? "",
    recipients: row.recipients.map((p) => p.id),
    paused: row.pausedAt !== null,
    reason: "",
  };
}

/** Schedule a report (row null) or change one: what, when, which area, who gets it. */
function ScheduleFormDialog({
  open,
  row,
  presetKind,
  areas,
  onClose,
  onSaved,
}: {
  readonly open: boolean;
  readonly row: Row | null;
  readonly presetKind: ReportKind;
  readonly areas: readonly ReportArea[];
  readonly onClose: () => void;
  readonly onSaved: (name: string, added: boolean) => void;
}): JSX.Element {
  const t = useTranslations("ConsoleReports");
  const tRecords = useTranslations("Records");
  const calendar = useCalendar();
  const ids = {
    name: useId(),
    kind: useId(),
    frequency: useId(),
    day: useId(),
    hour: useId(),
    format: useId(),
    area: useId(),
    status: useId(),
    reason: useId(),
    dayHint: useId(),
  };
  const [draft, setDraft] = useState<ScheduleDraft>(draftOf(null, presetKind));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seen, setSeen] = useState<{ open: boolean; row: Row | null; kind: ReportKind }>({
    open: false,
    row: null,
    kind: presetKind,
  });
  if (seen.open !== open || seen.row !== row || seen.kind !== presetKind) {
    setSeen({ open, row, kind: presetKind });
    setDraft(draftOf(row, presetKind));
    setError(null);
  }
  const people = useQuery({
    queryKey: ["console-report-recipients"],
    queryFn: () =>
      fetchData<ReportPerson[]>("/api/admin/console/reports/recipients", t("recipientsFailed")),
    enabled: open,
  });
  // Someone picked earlier who can no longer open Reports stays listed so they can be removed.
  const listed: ReportPerson[] = [
    ...(people.data ?? []),
    ...(row?.recipients ?? []).filter((p) => !(people.data ?? []).some((q) => q.id === p.id)),
  ];
  const set = <K extends keyof ScheduleDraft>(key: K, value: ScheduleDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));
  const toggle = (id: string) =>
    setDraft((current) => ({
      ...current,
      recipients: current.recipients.includes(id)
        ? current.recipients.filter((r) => r !== id)
        : [...current.recipients, id],
    }));

  const save = () => {
    const name = draft.name.trim();
    const body = {
      name,
      kind: draft.kind,
      format: draft.format,
      frequency: draft.frequency,
      weekday: draft.frequency === "weekly" ? draft.weekday : null,
      monthDay: draft.frequency === "monthly" ? draft.monthDay : null,
      hour: draft.hour,
      zoneId: draft.zoneId === "" ? null : draft.zoneId,
      recipients: draft.recipients,
      paused: draft.paused,
    };
    setBusy(true);
    setError(null);
    const request = row
      ? requestJson<unknown>(
          "PATCH",
          `/api/admin/console/reports/${row.id}`,
          { ...body, reason: draft.reason },
          tRecords("failed"),
        )
      : requestJson<unknown>("POST", "/api/admin/console/reports", body, tRecords("failed"));
    void request.then((result) => {
      setBusy(false);
      if (result.ok) onSaved(name, row === null);
      else setError(result.message);
    });
  };

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={row ? t("editTitle", { name: row.name }) : t("addTitle")}
      submitLabel={t("save")}
      busyLabel={tRecords("saving")}
      busy={busy}
      error={error}
      onSubmit={save}
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.name} className={LABEL}>
          {t("name")}
        </label>
        <input
          id={ids.name}
          value={draft.name}
          maxLength={80}
          autoComplete="off"
          onChange={(e) => set("name", e.target.value)}
          className={INPUT}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.kind} className={LABEL}>
            {t("report")}
          </label>
          <SelectInput
            id={ids.kind}
            value={draft.kind}
            onChange={(e) => {
              const value = REPORT_KINDS.find((k) => k === e.target.value);
              if (value) set("kind", value);
            }}
          >
            {REPORT_KINDS.map((value) => (
              <option key={value} value={value}>
                {t(`kinds.${value}.name`)}
              </option>
            ))}
          </SelectInput>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.format} className={LABEL}>
            {t("format")}
          </label>
          <SelectInput
            id={ids.format}
            value={draft.format}
            onChange={(e) => {
              const value = REPORT_FORMATS.find((f) => f === e.target.value);
              if (value) set("format", value);
            }}
          >
            {REPORT_FORMATS.map((value) => (
              <option key={value} value={value}>
                {t(`formats.${value}`)}
              </option>
            ))}
          </SelectInput>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.frequency} className={LABEL}>
            {t("frequency")}
          </label>
          <SelectInput
            id={ids.frequency}
            value={draft.frequency}
            aria-describedby={ids.dayHint}
            onChange={(e) => {
              const value = REPORT_FREQUENCIES.find((f) => f === e.target.value);
              if (value) set("frequency", value);
            }}
          >
            {REPORT_FREQUENCIES.map((value) => (
              <option key={value} value={value}>
                {t(`frequencies.${value}`)}
              </option>
            ))}
          </SelectInput>
        </div>
        {draft.frequency === "daily" ? null : (
          <div className="flex flex-col gap-1.5">
            <label htmlFor={ids.day} className={LABEL}>
              {draft.frequency === "weekly" ? t("weekday") : t("monthDay")}
            </label>
            <SelectInput
              id={ids.day}
              value={draft.frequency === "weekly" ? draft.weekday : draft.monthDay}
              onChange={(e) =>
                set(draft.frequency === "weekly" ? "weekday" : "monthDay", Number(e.target.value))
              }
            >
              {(draft.frequency === "weekly" ? WEEKDAYS : MONTH_DAYS).map((value) => (
                <option key={value} value={value}>
                  {draft.frequency === "weekly" ? calendar.weekday(value) : value}
                </option>
              ))}
            </SelectInput>
          </div>
        )}
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.hour} className={LABEL}>
            {t("hour")}
          </label>
          <SelectInput
            id={ids.hour}
            value={draft.hour}
            onChange={(e) => set("hour", Number(e.target.value))}
          >
            {HOURS.map((hour) => (
              <option key={hour} value={hour}>
                {calendar.time(hour)}
              </option>
            ))}
          </SelectInput>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.area} className={LABEL}>
            {t("area")}
          </label>
          <SelectInput
            id={ids.area}
            value={draft.zoneId}
            onChange={(e) => set("zoneId", e.target.value)}
          >
            <option value="">{t("allAreas")}</option>
            {areas.map((area) => (
              <option key={area.id} value={area.id}>
                {area.name}
              </option>
            ))}
          </SelectInput>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.status} className={LABEL}>
            {t("status")}
          </label>
          <SelectInput
            id={ids.status}
            value={draft.paused ? "paused" : "active"}
            onChange={(e) => set("paused", e.target.value === "paused")}
          >
            <option value="active">{t("active")}</option>
            <option value="paused">{t("paused")}</option>
          </SelectInput>
        </div>
      </div>
      <p id={ids.dayHint} className="text-label text-ink-muted">
        {t(`periodHint.${draft.frequency}`)}
        {draft.frequency === "monthly" ? ` ${t("monthDayHint")}` : ""}
      </p>
      <fieldset className="flex flex-col gap-2">
        <legend className={cn(LABEL, "mb-1")}>{t("recipients")}</legend>
        <p className="text-label text-ink-muted">{t("recipientsHint")}</p>
        {people.isPending ? (
          <p className="text-record text-ink-muted" aria-busy>
            …
          </p>
        ) : people.isError ? (
          <p role="alert" className="text-record text-seal">
            {t("recipientsFailed")}
          </p>
        ) : listed.length === 0 ? (
          <p className="text-record text-ink-muted">{t("noRecipients")}</p>
        ) : (
          <ul className="grid gap-1 sm:grid-cols-2" data-testid="report-recipients">
            {listed.map((person) => (
              <li key={person.id}>
                <label className="text-record text-ink min-h-tap lg:min-h-control flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={draft.recipients.includes(person.id)}
                    onChange={() => toggle(person.id)}
                    className="accent-action size-5"
                  />
                  {person.name}
                </label>
              </li>
            ))}
          </ul>
        )}
      </fieldset>
      {row ? (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.reason} className={LABEL}>
            {t("reason")}
          </label>
          <input
            id={ids.reason}
            value={draft.reason}
            maxLength={300}
            autoComplete="off"
            onChange={(e) => set("reason", e.target.value)}
            className={INPUT}
          />
        </div>
      ) : null}
    </FormDialog>
  );
}

/** Run a report now for chosen days, then download it. */
function RunNowDialog({
  kind,
  areas,
  onClose,
  onMade,
}: {
  readonly kind: ReportKind | null;
  readonly areas: readonly ReportArea[];
  readonly onClose: () => void;
  readonly onMade: () => void;
}): JSX.Element {
  const t = useTranslations("ConsoleReports");
  const tRecords = useTranslations("Records");
  const ids = {
    kind: useId(),
    from: useId(),
    to: useId(),
    format: useId(),
    area: useId(),
    hint: useId(),
  };
  const [draft, setDraft] = useState({
    kind: kind ?? "sales_summary",
    format: "xlsx" as ReportFormat,
    zoneId: "",
    from: manilaToday(7),
    to: manilaToday(1),
  });
  const [seen, setSeen] = useState<ReportKind | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<{ runId: string; rowCount: number } | null>(null);
  if (seen !== kind) {
    setSeen(kind);
    setDraft((current) => ({ ...current, kind: kind ?? current.kind }));
    setError(null);
    setMade(null);
  }
  const today = manilaToday();

  const run = () => {
    setBusy(true);
    setError(null);
    void requestJson<{ runId: string; rowCount: number }>(
      "POST",
      "/api/admin/console/reports/run",
      { ...draft, zoneId: draft.zoneId === "" ? null : draft.zoneId },
      tRecords("failed"),
    ).then((result) => {
      setBusy(false);
      if (result.ok) {
        setMade(result.data);
        onMade();
      } else setError(result.message);
    });
  };

  if (made) {
    return (
      <FormDialog
        open={kind !== null}
        onClose={onClose}
        title={t("ready")}
        submitLabel={t("done")}
        busyLabel={t("done")}
        busy={false}
        error={null}
        onSubmit={onClose}
      >
        <p className="text-body text-ink">{t("readyBody", { rows: made.rowCount })}</p>
        <a
          href={`/api/admin/console/reports/runs/${made.runId}/download`}
          download
          className="rounded-control border-rule-strong bg-sheet text-ink hover:bg-sheet-alt h-tap lg:h-control text-body inline-flex items-center justify-center gap-2 border px-4 font-semibold"
        >
          <Download aria-hidden className="size-[18px]" />
          {t("downloadReport")}
        </a>
      </FormDialog>
    );
  }

  return (
    <FormDialog
      open={kind !== null}
      onClose={onClose}
      title={kind ? t("runTitle", { report: t(`kinds.${draft.kind}.name`) }) : t("runTitleAny")}
      submitLabel={t("run")}
      busyLabel={t("running")}
      busy={busy}
      error={error}
      onSubmit={run}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <label htmlFor={ids.kind} className={LABEL}>
            {t("report")}
          </label>
          <SelectInput
            id={ids.kind}
            value={draft.kind}
            onChange={(e) => {
              const value = REPORT_KINDS.find((k) => k === e.target.value);
              if (value) setDraft((current) => ({ ...current, kind: value }));
            }}
          >
            {REPORT_KINDS.map((value) => (
              <option key={value} value={value}>
                {t(`kinds.${value}.name`)}
              </option>
            ))}
          </SelectInput>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.from} className={LABEL}>
            {t("from")}
          </label>
          <input
            id={ids.from}
            type="date"
            value={draft.from}
            max={draft.to || today}
            aria-describedby={ids.hint}
            onChange={(e) => setDraft((current) => ({ ...current, from: e.target.value }))}
            className={INPUT}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.to} className={LABEL}>
            {t("to")}
          </label>
          <input
            id={ids.to}
            type="date"
            value={draft.to}
            min={draft.from}
            max={today}
            aria-describedby={ids.hint}
            onChange={(e) => setDraft((current) => ({ ...current, to: e.target.value }))}
            className={INPUT}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.format} className={LABEL}>
            {t("format")}
          </label>
          <SelectInput
            id={ids.format}
            value={draft.format}
            onChange={(e) => {
              const value = REPORT_FORMATS.find((f) => f === e.target.value);
              if (value) setDraft((current) => ({ ...current, format: value }));
            }}
          >
            {REPORT_FORMATS.map((value) => (
              <option key={value} value={value}>
                {t(`formats.${value}`)}
              </option>
            ))}
          </SelectInput>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.area} className={LABEL}>
            {t("area")}
          </label>
          <SelectInput
            id={ids.area}
            value={draft.zoneId}
            onChange={(e) => setDraft((current) => ({ ...current, zoneId: e.target.value }))}
          >
            <option value="">{t("allAreas")}</option>
            {areas.map((area) => (
              <option key={area.id} value={area.id}>
                {area.name}
              </option>
            ))}
          </SelectInput>
        </div>
      </div>
      <p id={ids.hint} className="text-label text-ink-muted">
        {t("runHint")}
      </p>
    </FormDialog>
  );
}

function ScheduleStateDialog({
  row,
  action,
  onClose,
  onDone,
}: {
  readonly row: Row | null;
  readonly action: "stop" | "restore";
  readonly onClose: () => void;
  readonly onDone: (name: string) => void;
}): JSX.Element {
  const t = useTranslations("ConsoleReports");
  const tRecords = useTranslations("Records");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = row?.name ?? "";
  return (
    <ConfirmDialog
      open={row !== null}
      onClose={() => {
        setError(null);
        onClose();
      }}
      title={t(`${action}Title`, { name })}
      body={action === "stop" ? t("stopBody") : t("restoreBody")}
      confirmLabel={action === "stop" ? t("stop") : t("restore")}
      tone={action === "restore" ? "safe" : "danger"}
      icon={action === "restore" ? RotateCcw : Square}
      busyLabel={tRecords("saving")}
      busy={busy}
      error={error}
      reason={{ label: t("reason") }}
      onConfirm={(reason) => {
        if (!row) return;
        setBusy(true);
        setError(null);
        void requestJson<unknown>(
          "POST",
          `/api/admin/console/reports/${row.id}/${action}`,
          { reason },
          tRecords("failed"),
        ).then((result) => {
          setBusy(false);
          if (result.ok) onDone(name);
          else setError(result.message);
        });
      }}
    />
  );
}
