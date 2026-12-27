"use client";

import { formatPeso, type KpiDashboard, type KpiPeriod } from "@klikgo/core";
import { cn } from "@klikgo/ui";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import type { JSX } from "react";
import type { Wire } from "@/components/admin/wire";
import { fetchData } from "@/lib/post-json";
import { StatusPill } from "./records/labels";
import {
  KpiGrid,
  PANEL,
  RecordHeader,
  RecordList,
  RecordState,
  useCount,
  type Column,
} from "./records/record-kit";

type Dashboard = Wire<KpiDashboard>;
type Period = Wire<KpiPeriod>;
type Day = Dashboard["days"][number];
type PeriodLabel = Period["label"];

interface Measure {
  readonly key: string;
  readonly label: string;
  readonly value: (p: Period) => string;
  readonly target?: string;
  /** True when the value meets the plan's target; null when there is no figure yet. */
  readonly ok?: (p: Period) => boolean | null;
}

/**
 * Console "Pilot KPIs" (Phase 14.2f restyle of the Phase 12 page): today, 7 and 30 days side by
 * side with the business plan's targets, and the last 14 days. Admins only.
 */
export function KpisRecords(): JSX.Element {
  const t = useTranslations("ConsoleTools.kpis");
  const tKpi = useTranslations("Pilot.kpis");
  const count = useCount();
  const kpis = useQuery({
    queryKey: ["kpis"],
    queryFn: () => fetchData<Dashboard>("/api/admin/kpis", tKpi("failed")),
    refetchInterval: 60_000,
  });
  const header = <RecordHeader title={tKpi("title")} lead={tKpi("lead")} />;
  if (!kpis.data) {
    return (
      <div className="flex flex-col gap-4 lg:gap-6" data-testid="console-kpis">
        {header}
        <RecordState
          pending={kpis.isPending}
          error={kpis.isError ? kpis.error : null}
          onRetry={() => void kpis.refetch()}
        />
      </div>
    );
  }

  const { periods, days, targets } = kpis.data;
  const none = tKpi("none");
  const pct = (bps: number | null): string => (bps === null ? none : `${(bps / 100).toFixed(1)}%`);
  const peso = (centavos: number | null): string =>
    centavos === null ? none : formatPeso(centavos);
  const seconds = (value: number | null): string =>
    value === null ? none : tKpi("seconds", { value });
  const minutes = (value: number | null): string =>
    value === null ? none : tKpi("minutes", { value });
  const period = (label: PeriodLabel): Period | undefined => periods.find((p) => p.label === label);

  const measures: Measure[] = [
    { key: "orders", label: tKpi("orders"), value: (p) => count(p.figures.placed) },
    { key: "delivered", label: tKpi("delivered"), value: (p) => count(p.figures.delivered) },
    { key: "gmv", label: tKpi("gmv"), value: (p) => peso(p.figures.gmvCentavos) },
    {
      key: "aov",
      label: tKpi("aov"),
      value: (p) => peso(p.aovCentavos),
      target: formatPeso(targets.aovCentavos),
      ok: (p) => (p.aovCentavos === null ? null : p.aovCentavos >= targets.aovCentavos),
    },
    {
      key: "takeRate",
      label: tKpi("takeRate"),
      value: (p) => pct(p.takeRateBps),
      target: `≥ ${pct(targets.takeRateBps)}`,
      ok: (p) => (p.takeRateBps === null ? null : p.takeRateBps >= targets.takeRateBps),
    },
    {
      key: "contribution",
      label: tKpi("contribution"),
      value: (p) => peso(p.contributionPerOrderCentavos),
      target: `> ${formatPeso(0)}`,
      ok: (p) =>
        p.contributionPerOrderCentavos === null ? null : p.contributionPerOrderCentavos > 0,
    },
    {
      key: "completion",
      label: tKpi("completion"),
      value: (p) => pct(p.completionBps),
      target: `> ${pct(targets.completionBps)}`,
      ok: (p) => (p.completionBps === null ? null : p.completionBps >= targets.completionBps),
    },
    {
      key: "platformCancel",
      label: tKpi("platformCancel"),
      value: (p) => pct(p.platformCancelBps),
      target: `< ${pct(targets.platformCancelBps)}`,
      ok: (p) =>
        p.platformCancelBps === null ? null : p.platformCancelBps < targets.platformCancelBps,
    },
    { key: "codShare", label: tKpi("codShare"), value: (p) => pct(p.codShareBps) },
    { key: "customers", label: tKpi("customers"), value: (p) => count(p.figures.customers) },
    {
      key: "repeat",
      label: tKpi("repeat"),
      value: (p) => pct(p.repeatBps),
      target: pct(targets.retentionBps),
      ok: (p) => (p.repeatBps === null ? null : p.repeatBps >= targets.retentionBps),
    },
    {
      key: "merchants",
      label: tKpi("merchants"),
      value: (p) => count(p.figures.activeMerchants),
    },
    { key: "riders", label: tKpi("riders"), value: (p) => count(p.figures.activeRiders) },
    {
      key: "confirm",
      label: tKpi("confirm"),
      value: (p) => seconds(p.confirmSeconds),
      target: `< ${tKpi("seconds", { value: targets.confirmSeconds })}`,
      ok: (p) => (p.confirmSeconds === null ? null : p.confirmSeconds < targets.confirmSeconds),
    },
    {
      key: "delivery",
      label: tKpi("delivery"),
      value: (p) => minutes(p.deliveryMinutes),
      target: `< ${tKpi("minutes", { value: targets.deliveryMinutes })}`,
      ok: (p) => (p.deliveryMinutes === null ? null : p.deliveryMinutes < targets.deliveryMinutes),
    },
    {
      key: "utilisation",
      label: tKpi("utilisation"),
      value: (p) => pct(p.utilisationBps),
      target: `> ${pct(targets.utilisationBps)}`,
      ok: (p) => (p.utilisationBps === null ? null : p.utilisationBps > targets.utilisationBps),
    },
    {
      key: "earningsPerHour",
      label: tKpi("earningsPerHour"),
      value: (p) => peso(p.riderEarningsPerHourCentavos),
    },
  ];

  // The verdict reads the 30-day figure: one day is too few orders to judge a target.
  const judged = period("30d") ?? periods.at(-1);
  const verdict = (measure: Measure): JSX.Element | null => {
    if (!measure.ok || !judged) return null;
    const ok = measure.ok(judged);
    if (ok === null) return <StatusPill tone="muted" label={t("verdict.none")} />;
    return ok ? (
      <StatusPill tone="certified" label={t("verdict.met")} />
    ) : (
      <StatusPill tone="awaiting" label={t("verdict.missed")} />
    );
  };
  const onTarget = measures.filter((m) => m.ok && judged && m.ok(judged) === true).length;
  const withTarget = measures.filter((m) => m.ok).length;

  const today = period("today");
  const week = period("7d");
  const measureColumns: Column<Measure>[] = [
    {
      key: "metric",
      header: tKpi("metric"),
      cell: (m) => (
        <span className="font-semibold" data-kpi={m.key}>
          {m.label}
        </span>
      ),
    },
    ...periods.map((p): Column<Measure> => ({
      key: p.label,
      header: tKpi(`period.${p.label}`),
      numeric: true,
      card: true,
      cell: (m) => {
        const ok = m.ok?.(p);
        return (
          <span className={cn(ok === false && "text-awaiting font-semibold")}>{m.value(p)}</span>
        );
      },
    })),
    {
      key: "target",
      header: tKpi("target"),
      numeric: true,
      card: true,
      cell: (m) => <span className="text-ink-muted">{m.target ?? "—"}</span>,
    },
    { key: "verdict", header: t("verdict.header"), cell: (m) => verdict(m) },
  ];
  const dayColumns: Column<Day>[] = [
    {
      key: "day",
      header: tKpi("day"),
      cell: (d) => <span className="font-mono whitespace-nowrap">{d.day}</span>,
    },
    {
      key: "orders",
      header: tKpi("orders"),
      numeric: true,
      card: true,
      cell: (d) => count(d.placed),
    },
    {
      key: "delivered",
      header: tKpi("delivered"),
      numeric: true,
      card: true,
      cell: (d) => count(d.delivered),
    },
    {
      key: "gmv",
      header: tKpi("gmv"),
      numeric: true,
      card: true,
      cell: (d) => formatPeso(d.gmvCentavos),
    },
    {
      key: "confirm",
      header: tKpi("confirm"),
      numeric: true,
      card: true,
      cell: (d) => seconds(d.avgConfirmSeconds),
    },
  ];

  return (
    <div className="flex flex-col gap-4 lg:gap-6" data-testid="console-kpis">
      {header}
      <KpiGrid
        label={t("kpis")}
        items={[
          {
            label: t("kpi.ordersToday"),
            value: today ? count(today.figures.placed) : none,
            note: today ? t("kpi.delivered", { count: today.figures.delivered }) : undefined,
          },
          {
            label: t("kpi.gmvWeek"),
            value: week ? peso(week.figures.gmvCentavos) : none,
            note: week ? t("kpi.aov", { value: peso(week.aovCentavos) }) : undefined,
          },
          {
            label: t("kpi.delivery"),
            value: week ? minutes(week.deliveryMinutes) : none,
            note: t("kpi.target", { value: tKpi("minutes", { value: targets.deliveryMinutes }) }),
            tone:
              !week || week.deliveryMinutes === null
                ? "neutral"
                : week.deliveryMinutes < targets.deliveryMinutes
                  ? "good"
                  : "bad",
          },
          {
            label: t("kpi.onTarget"),
            value: t("kpi.onTargetValue", { met: onTarget, total: withTarget }),
            note: t("kpi.onTargetNote"),
            tone: onTarget === withTarget ? "good" : "bad",
          },
        ]}
      />

      <section
        aria-labelledby="kpi-measures"
        className={cn(PANEL, "flex flex-col gap-3 p-3 lg:p-4")}
        data-testid="kpi-table"
      >
        <div className="flex flex-col gap-0.5 px-1">
          <h2 id="kpi-measures" className="font-heading text-title text-ink font-bold">
            {t("measuresTitle")}
          </h2>
          <p className="text-record text-ink-muted">{t("measuresLead")}</p>
        </div>
        <RecordList
          caption={t("measuresTitle")}
          columns={measureColumns}
          rows={measures}
          rowKey={(m) => m.key}
          title={(m) => <span data-kpi-card={m.key}>{m.label}</span>}
          status={verdict}
          empty={tKpi("none")}
        />
      </section>

      <section aria-labelledby="kpi-trend" className={cn(PANEL, "flex flex-col gap-3 p-3 lg:p-4")}>
        <h2 id="kpi-trend" className="font-heading text-title text-ink px-1 font-bold">
          {tKpi("trend")}
        </h2>
        <RecordList
          caption={tKpi("trend")}
          columns={dayColumns}
          rows={[...days].reverse()}
          rowKey={(d) => d.day}
          title={(d) => <span className="font-mono">{d.day}</span>}
          empty={t("noDays")}
        />
      </section>
      <p className="text-record text-ink-muted">{tKpi("external")}</p>
    </div>
  );
}
