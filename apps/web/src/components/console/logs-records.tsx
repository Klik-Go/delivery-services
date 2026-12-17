"use client";

import type { ConsoleLogsPage } from "@klikgo/core";
import { CONSOLE_LOG_RANGES, CONSOLE_LOG_TABS, type ConsoleLogTab } from "@klikgo/types";
import { useTranslations } from "next-intl";
import { useId, useState, type JSX } from "react";
import type { Wire } from "@/components/admin/wire";
import { activityKey } from "./records/activity-list";
import { StatusPill } from "./records/labels";
import { DetailGrid, RecordDrawer } from "./records/record-dialogs";
import {
  FilterSelect,
  KpiGrid,
  Pagination,
  RecordHeader,
  RecordList,
  RecordPanel,
  RecordState,
  RecordTabs,
  SearchBox,
  Toolbar,
  useCount,
  useStamp,
  type Column,
} from "./records/record-kit";
import { recordsUrl, useRecords } from "./records/records-query";

type Page = Wire<ConsoleLogsPage>;
type Row = Page["rows"][number];

const DATE_INPUT =
  "rounded-control border-rule-strong bg-sheet text-body text-ink h-tap lg:h-control border px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action";

/**
 * Admin canvas "Activity logs": every audited change, sign-in and download, newest first, by
 * Manila date range, person and level. Read-only: the log is append-only, and exporting it is
 * itself logged.
 */
export function LogsRecords(): JSX.Element {
  const t = useTranslations("ConsoleLogs");
  const tAccess = useTranslations("ConsoleAccess");
  const tRecords = useTranslations("Records");
  const count = useCount();
  const stamp = useStamp();
  const ids = { from: useId(), to: useId() };

  const [tab, setTab] = useState<ConsoleLogTab>("all");
  const [q, setQ] = useState("");
  const [actor, setActor] = useState("");
  const [range, setRange] = useState<(typeof CONSOLE_LOG_RANGES)[number]>("today");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  // A custom range waits for at least one day before it is sent (the API needs one).
  const custom = range === "custom";
  const ready = !custom || from !== "" || to !== "";
  const params = {
    tab,
    q,
    actor,
    range: ready ? range : "today",
    ...(custom && ready ? { from, to } : {}),
    page,
  };
  const list = useRecords<Page>("logs", params, tRecords("failed"));
  const [viewing, setViewing] = useState<Row | null>(null);
  const filter = (apply: () => void) => {
    apply();
    setPage(1);
  };

  const actionLabel = (action: string): string =>
    t.has(`actions.${activityKey(action)}`) ? t(`actions.${activityKey(action)}`) : action;
  const entityLabel = (type: string): string =>
    t.has(`entities.${type}`) ? t(`entities.${type}`) : type;
  const levelPill = (row: Row): JSX.Element =>
    row.level === "critical" ? (
      <StatusPill tone="seal" label={t("levels.critical")} />
    ) : row.level === "warning" ? (
      <StatusPill tone="awaiting" label={t("levels.warning")} />
    ) : (
      <StatusPill tone="muted" label={t("levels.info")} />
    );
  const person = (row: Row): JSX.Element => (
    <span className="flex min-w-0 flex-col">
      <span className="font-semibold">
        {row.actorId ? (row.actorName ?? t("unknownPerson")) : t("system")}
      </span>
      {row.actorRole ? (
        <span className="text-label text-ink-muted">{tAccess(`roles.${row.actorRole}`)}</span>
      ) : null}
    </span>
  );
  const record = (row: Row): string =>
    `${entityLabel(row.entityType)}${row.entityLabel ? ` · ${row.entityLabel}` : ""}`;

  const data = list.data;
  const stats = data?.stats;
  const columns: Column<Row>[] = [
    {
      key: "time",
      header: t("columns.time"),
      card: true,
      cell: (row) => <span className="whitespace-nowrap">{stamp(row.at)}</span>,
    },
    { key: "person", header: t("columns.person"), cell: person },
    { key: "action", header: t("columns.action"), cell: (row) => actionLabel(row.action) },
    { key: "record", header: t("columns.record"), card: true, cell: record },
    {
      key: "ip",
      header: t("columns.ip"),
      card: true,
      cell: (row) => <span className="font-mono">{row.ip ?? "—"}</span>,
    },
    { key: "level", header: t("columns.level"), cell: levelPill },
  ];
  const changes = viewing ? Object.entries(viewing.meta).filter(([key]) => key !== "reason") : [];

  return (
    <div className="flex flex-col gap-4 lg:gap-6" data-testid="console-logs">
      <RecordHeader
        title={t("title")}
        lead={t("lead")}
        exportHref={recordsUrl("/api/admin/console/logs/export", params)}
      />
      {stats ? (
        <KpiGrid
          label={t("kpis")}
          items={[
            {
              label: t("kpi.events"),
              value: count(stats.events),
              note: t("kpi.people", { people: stats.people, system: stats.systemEvents }),
            },
            {
              label: t("kpi.changes"),
              value: count(stats.changes),
              note: t("kpi.changesNote"),
            },
            {
              label: t("kpi.warnings"),
              value: count(stats.warnings),
              note: t("kpi.warningsNote"),
              tone: stats.warnings > 0 ? "bad" : "neutral",
            },
            {
              label: t("kpi.critical"),
              value: count(stats.critical),
              note: stats.critical > 0 ? t("kpi.criticalNote") : t("kpi.allClear"),
              tone: stats.critical > 0 ? "bad" : "good",
            },
          ]}
        />
      ) : null}
      <RecordPanel busy={list.isFetching && !list.isPending}>
        <RecordTabs
          label={t("tabsLabel")}
          current={tab}
          onSelect={(id) => filter(() => setTab(id))}
          tabs={CONSOLE_LOG_TABS.map((id) => ({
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
            label={t("columns.person")}
            value={actor}
            onChange={(value) => filter(() => setActor(value))}
            options={[
              { value: "", label: t("anyone") },
              { value: "system", label: t("system") },
              ...(data?.actors ?? []).map((option) => ({ value: option.id, label: option.name })),
            ]}
          />
          <FilterSelect
            label={t("date")}
            value={range}
            onChange={(value) =>
              filter(() => {
                const next = CONSOLE_LOG_RANGES.find((option) => option === value);
                if (next) setRange(next);
              })
            }
            options={CONSOLE_LOG_RANGES.map((value) => ({ value, label: t(`ranges.${value}`) }))}
          />
          {custom ? (
            <div className="flex flex-wrap items-end gap-2">
              <label htmlFor={ids.from} className="text-label text-ink flex flex-col gap-1">
                {t("from")}
                <input
                  id={ids.from}
                  type="date"
                  value={from}
                  max={to || undefined}
                  onChange={(e) => filter(() => setFrom(e.target.value))}
                  className={DATE_INPUT}
                />
              </label>
              <label htmlFor={ids.to} className="text-label text-ink flex flex-col gap-1">
                {t("to")}
                <input
                  id={ids.to}
                  type="date"
                  value={to}
                  min={from || undefined}
                  onChange={(e) => filter(() => setTo(e.target.value))}
                  className={DATE_INPUT}
                />
              </label>
            </div>
          ) : null}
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
              title={(row) => actionLabel(row.action)}
              status={levelPill}
              empty={q || actor ? t("emptyFiltered") : t(`empty.${tab}`)}
              actions={{ name: (row) => actionLabel(row.action), onView: setViewing }}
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
        title={viewing ? actionLabel(viewing.action) : ""}
      >
        {viewing ? (
          <div className="flex flex-col gap-5">
            <DetailGrid
              items={[
                { label: t("columns.time"), value: stamp(viewing.at) },
                { label: t("columns.person"), value: person(viewing) },
                { label: t("columns.record"), value: record(viewing) },
                { label: t("columns.level"), value: levelPill(viewing) },
                {
                  label: t("columns.ip"),
                  value: <span className="font-mono">{viewing.ip ?? "—"}</span>,
                },
                {
                  label: t("code"),
                  value: <span className="font-mono">{viewing.action}</span>,
                },
                {
                  label: t("reason"),
                  value:
                    typeof viewing.meta["reason"] === "string"
                      ? viewing.meta["reason"]
                      : t("noReason"),
                  wide: true,
                },
              ]}
            />
            <section aria-labelledby="log-changes-heading" className="flex flex-col gap-2">
              <h3 id="log-changes-heading" className="text-record text-ink font-semibold">
                {t("whatChanged")}
              </h3>
              {changes.length === 0 ? (
                <p className="text-record text-ink-muted">{t("noDetails")}</p>
              ) : (
                <dl
                  className="rounded-control border-rule grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-x-3 gap-y-1.5 border p-3"
                  data-testid="log-changes"
                >
                  {changes.map(([key, value]) => (
                    <div key={key} className="contents">
                      <dt className="text-label text-ink-muted font-mono break-all">{key}</dt>
                      <dd className="text-record text-ink break-all">
                        {value === null ? "—" : String(value)}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </section>
          </div>
        ) : null}
      </RecordDrawer>
    </div>
  );
}
