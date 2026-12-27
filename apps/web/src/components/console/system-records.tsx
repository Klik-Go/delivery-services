"use client";

import type { SystemStatus } from "@klikgo/core";
import { Button, cn } from "@klikgo/ui";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import type { JSX, ReactNode } from "react";
import type { Wire } from "@/components/admin/wire";
import { fetchData } from "@/lib/post-json";
import { StatusPill } from "./records/labels";
import {
  DESK,
  KpiGrid,
  PANEL,
  RecordHeader,
  RecordList,
  RecordState,
  localeTag,
  useCount,
  type Column,
} from "./records/record-kit";
import { cronOutcome } from "./tool-lists";

type Status = Wire<SystemStatus>;
type JobRun = Status["jobs"]["recent"][number];
type Cron = Status["cron"][number];
type Hook = Status["webhookFailures"][number];
type Breach = Status["slaBreaches"][number];

const REFRESH_MS = 30_000;

/** A titled panel around one of the status lists. */
function Section({
  id,
  title,
  lead,
  testId,
  children,
}: {
  readonly id: string;
  readonly title: string;
  readonly lead?: string | undefined;
  readonly testId?: string | undefined;
  readonly children: ReactNode;
}): JSX.Element {
  return (
    <section
      aria-labelledby={id}
      data-testid={testId}
      className={cn(PANEL, "flex flex-col gap-3 p-3 lg:p-4")}
    >
      <div className="flex flex-col gap-0.5 px-1">
        <h2 id={id} className="font-heading text-title text-ink font-bold">
          {title}
        </h2>
        {lead ? <p className="text-record text-ink-muted">{lead}</p> : null}
      </div>
      {children}
    </section>
  );
}

/**
 * Console "System status" (Phase 14.2f restyle of the Phase 11 page): the background job's lag,
 * the database schedules, payment webhooks with problems and missed deadlines from the last
 * 24 hours. Read-only; refreshed every 30 seconds. Admins only.
 */
export function SystemRecords(): JSX.Element {
  const t = useTranslations("ConsoleTools.system");
  const tSystem = useTranslations("Hardening.system");
  const locale = useLocale();
  const count = useCount();
  const status = useQuery({
    queryKey: ["system-status"],
    queryFn: () => fetchData<Status>("/api/admin/system", tSystem("failed")),
    refetchInterval: REFRESH_MS,
  });
  const time = new Intl.DateTimeFormat(localeTag(locale), {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
  const at = (value: string | null): string => (value ? time.format(new Date(value)) : "—");

  const header = (
    <RecordHeader
      title={tSystem("title")}
      lead={tSystem("lead")}
      extra={
        <Button
          variant="secondary"
          className={cn(DESK, "max-lg:flex-1")}
          disabled={status.isFetching}
          onClick={() => void status.refetch()}
        >
          <RefreshCw
            aria-hidden
            className={cn("size-[18px]", status.isFetching && "animate-spin")}
          />
          {tSystem("refresh")}
        </Button>
      }
    />
  );
  if (!status.data) {
    return (
      <div className="flex flex-col gap-4 lg:gap-6" data-testid="console-system">
        {header}
        <RecordState
          pending={status.isPending}
          error={status.isError ? status.error : null}
          onRetry={() => void status.refetch()}
        />
      </div>
    );
  }

  const s = status.data;
  const jobs = s.jobs;
  const failingCron = s.cron.filter((job) => cronOutcome(job.lastStatus) === "failed").length;
  const jobsLine =
    jobs.lagSeconds === null
      ? tSystem("jobsNever")
      : tSystem(jobs.healthy ? "jobsHealthy" : "jobsLate", { seconds: jobs.lagSeconds });

  const runPill = (run: JobRun): JSX.Element =>
    run.ok === true ? (
      <StatusPill tone="certified" label={t("outcome.ok")} />
    ) : run.ok === false ? (
      <StatusPill tone="seal" label={t("outcome.failed")} />
    ) : (
      <StatusPill tone="action" label={t("outcome.running")} />
    );
  const cronPill = (job: Cron): JSX.Element => {
    const outcome = cronOutcome(job.lastStatus);
    const tone =
      outcome === "ok"
        ? "certified"
        : outcome === "failed"
          ? "seal"
          : outcome === "running"
            ? "action"
            : "muted";
    return <StatusPill tone={tone} label={t(`outcome.${outcome}`)} />;
  };

  const runColumns: Column<JobRun>[] = [
    {
      key: "started",
      header: t("columns.started"),
      cell: (run) => <span className="whitespace-nowrap">{at(run.startedAt)}</span>,
    },
    {
      key: "job",
      header: t("columns.job"),
      card: true,
      cell: (run) => <span className="font-mono">{run.job}</span>,
    },
    {
      key: "finished",
      header: t("columns.finished"),
      card: true,
      cell: (run) => <span className="whitespace-nowrap">{at(run.finishedAt)}</span>,
    },
    {
      key: "error",
      header: t("columns.error"),
      card: true,
      cell: (run) => run.error ?? "—",
    },
    { key: "outcome", header: t("columns.outcome"), cell: runPill },
  ];
  const cronColumns: Column<Cron>[] = [
    {
      key: "name",
      header: t("columns.name"),
      cell: (job) => <span className="font-mono font-semibold">{job.name}</span>,
    },
    {
      key: "schedule",
      header: t("columns.schedule"),
      card: true,
      cell: (job) => <span className="font-mono">{job.schedule}</span>,
    },
    {
      key: "last",
      header: t("columns.lastRun"),
      card: true,
      cell: (job) =>
        job.lastRunAt ? (
          <span className="whitespace-nowrap">{at(job.lastRunAt)}</span>
        ) : (
          tSystem("cronNever")
        ),
    },
    { key: "outcome", header: t("columns.outcome"), cell: cronPill },
  ];
  const hookColumns: Column<Hook>[] = [
    {
      key: "received",
      header: t("columns.received"),
      cell: (hook) => <span className="whitespace-nowrap">{at(hook.receivedAt)}</span>,
    },
    { key: "gateway", header: t("columns.gateway"), card: true, cell: (hook) => hook.gateway },
    {
      key: "type",
      header: t("columns.type"),
      card: true,
      cell: (hook) => <span className="font-mono">{hook.type}</span>,
    },
    {
      key: "problem",
      header: t("columns.problem"),
      card: true,
      cell: (hook) => hook.error ?? tSystem("webhookStuck"),
    },
  ];
  const breachColumns: Column<Breach>[] = [
    {
      key: "at",
      header: t("columns.when"),
      card: true,
      cell: (breach) => <span className="whitespace-nowrap">{at(breach.at)}</span>,
    },
    {
      key: "order",
      header: t("columns.order"),
      cell: (breach) => (
        <Link
          href={`/admin/orders/${breach.orderId}`}
          className="text-link font-mono font-semibold whitespace-nowrap underline underline-offset-2"
        >
          {breach.code}
        </Link>
      ),
    },
    { key: "store", header: t("columns.store"), card: true, cell: (b) => b.merchantName },
    {
      key: "kind",
      header: t("columns.problem"),
      cell: (breach) => (
        <StatusPill
          tone={breach.kind === "store_late" ? "awaiting" : "seal"}
          label={tSystem(breach.kind === "store_late" ? "storeLate" : "noRider")}
        />
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4 lg:gap-6" data-testid="console-system">
      {header}
      <p className="text-record text-ink-muted" aria-live="polite">
        {tSystem("checkedAt", { time: at(s.checkedAt) })}
      </p>
      <KpiGrid
        label={t("kpis")}
        items={[
          {
            label: t("kpi.jobs"),
            value: jobs.lagSeconds === null ? "—" : t("seconds", { seconds: jobs.lagSeconds }),
            note: jobsLine,
            tone: jobs.healthy ? "good" : "bad",
          },
          {
            label: t("kpi.cron"),
            value: count(s.cron.length),
            note: failingCron > 0 ? t("kpi.cronFailing", { count: failingCron }) : t("kpi.cronOk"),
            tone: failingCron > 0 ? "bad" : "good",
          },
          {
            label: t("kpi.webhooks"),
            value: count(s.webhookFailures.length),
            note: s.webhookFailures.length > 0 ? t("kpi.look") : tSystem("webhooksNone"),
            tone: s.webhookFailures.length > 0 ? "bad" : "good",
          },
          {
            label: t("kpi.sla"),
            value: count(s.slaBreaches.length),
            note: s.slaBreaches.length > 0 ? t("kpi.look") : tSystem("slaNone"),
            tone: s.slaBreaches.length > 0 ? "bad" : "good",
          },
        ]}
      />

      <Section id="sys-jobs" title={tSystem("jobs")} lead={jobsLine} testId="system-jobs">
        {jobs.lastRun ? (
          <p className="text-record text-ink px-1">
            {tSystem("lastRun", {
              time: at(jobs.lastRun.startedAt),
              outcome:
                jobs.lastRun.ok === false
                  ? tSystem("failedRun", { error: jobs.lastRun.error ?? "?" })
                  : tSystem("ok"),
            })}
          </p>
        ) : null}
        <RecordList
          caption={t("recentRuns")}
          columns={runColumns}
          rows={jobs.recent}
          rowKey={(run) => `${run.job}-${run.startedAt}`}
          title={(run) => <span className="font-mono">{run.job}</span>}
          status={runPill}
          empty={tSystem("jobsNever")}
        />
      </Section>

      <Section id="sys-cron" title={tSystem("cron")} lead={t("cronLead")} testId="system-cron">
        <RecordList
          caption={tSystem("cron")}
          columns={cronColumns}
          rows={s.cron}
          rowKey={(job) => job.name}
          title={(job) => <span className="font-mono">{job.name}</span>}
          status={cronPill}
          empty={t("cronNone")}
        />
      </Section>

      <Section id="sys-webhooks" title={tSystem("webhooks")} testId="system-webhooks">
        <RecordList
          caption={tSystem("webhooks")}
          columns={hookColumns}
          rows={s.webhookFailures}
          rowKey={(hook) => `${hook.receivedAt}-${hook.gateway}-${hook.type}`}
          title={(hook) => `${hook.gateway} · ${hook.type}`}
          empty={tSystem("webhooksNone")}
        />
      </Section>

      <Section id="sys-sla" title={tSystem("sla")} testId="system-sla">
        <RecordList
          caption={tSystem("sla")}
          columns={breachColumns}
          rows={s.slaBreaches}
          rowKey={(breach) => `${breach.orderId}-${breach.kind}`}
          title={(breach) => <span className="font-mono">{breach.code}</span>}
          empty={tSystem("slaNone")}
        />
      </Section>
    </div>
  );
}
