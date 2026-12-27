"use client";

import {
  formatPeso,
  type OwnerSales,
  type OwnerSalesFigures,
  type OwnerSalesLost,
} from "@klikgo/core";
import { OWNER_SALES_PERIODS, type OwnerSalesPeriod } from "@klikgo/types";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState, type JSX } from "react";
import { FormError } from "@/components/auth/form-error";
import type { Wire } from "@/components/admin/wire";
import { bars, stack } from "@/components/console/chart-geometry";
import { fetchData } from "@/lib/post-json";
import { cn } from "@klikgo/ui";
import { changeOf, heatLevel, salesSearch, type SalesFilter } from "./owner-sales-model";

type Sales = Wire<OwnerSales>;

const PANEL = "border-rule bg-sheet flex flex-col gap-3 rounded-xl border p-4";
const HEAT = ["fill-rule", "fill-action/25", "fill-action/50", "fill-action/75", "fill-action"];
const MIX = ["bg-action", "bg-chart-sky", "bg-chart-purple", "bg-awaiting", "bg-rule-strong"];
// Literal class names so Tailwind generates them.
const MIX_FILL = [
  "fill-action",
  "fill-chart-sky",
  "fill-chart-purple",
  "fill-awaiting",
  "fill-rule-strong",
];

/**
 * The owner's Klik Go sales (Phase 15.2): headline figures against the period before, the trend,
 * busiest hours, payment mix, best sellers, each store side by side, lost sales and the orders.
 * Money comes from the same ledger as the weekly payout, so the two always agree.
 */
export function OwnerSalesPanel(): JSX.Element {
  const t = useTranslations("Merchant.sales");
  const [filter, setFilter] = useState<SalesFilter>({
    period: "7d",
    from: "",
    to: "",
    store: "",
  });
  const search = salesSearch(filter);
  const sales = useQuery({
    queryKey: ["owner-sales", search],
    queryFn: () => fetchData<Sales>(`/api/merchant/sales?${search}`, t("failed")),
    placeholderData: keepPreviousData,
    // Customers keep ordering while the page is open.
    refetchInterval: 60_000,
  });

  return (
    <div className="flex flex-col gap-5">
      <Filters
        filter={filter}
        onChange={setFilter}
        stores={sales.data?.stores ?? []}
        exportHref={`/api/merchant/sales/export?${search}`}
      />
      {sales.isPending ? <p className="text-ink-muted">{t("loading")}</p> : null}
      {sales.isError ? <FormError message={sales.error.message} /> : null}
      {sales.data ? <Report sales={sales.data} /> : null}
    </div>
  );
}

function Filters({
  filter,
  onChange,
  stores,
  exportHref,
}: {
  readonly filter: SalesFilter;
  readonly onChange: (next: SalesFilter) => void;
  readonly stores: Sales["stores"];
  readonly exportHref: string;
}): JSX.Element {
  const t = useTranslations("Merchant.sales");
  const id = useId();
  const field = "border-rule bg-sheet text-ink min-h-11 rounded-lg border-2 px-3";
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      aria-label={t("filters")}
      onSubmit={(e) => e.preventDefault()}
    >
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-period`} className="text-ink text-sm font-semibold">
          {t("period")}
        </label>
        <select
          id={`${id}-period`}
          className={field}
          value={filter.period}
          onChange={(e) => onChange({ ...filter, period: e.target.value as OwnerSalesPeriod })}
        >
          {OWNER_SALES_PERIODS.map((p) => (
            <option key={p} value={p}>
              {t(`periods.${p}`)}
            </option>
          ))}
        </select>
      </div>
      {filter.period === "custom" ? (
        <>
          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}-from`} className="text-ink text-sm font-semibold">
              {t("from")}
            </label>
            <input
              id={`${id}-from`}
              type="date"
              className={field}
              value={filter.from}
              onChange={(e) => onChange({ ...filter, from: e.target.value })}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}-to`} className="text-ink text-sm font-semibold">
              {t("to")}
            </label>
            <input
              id={`${id}-to`}
              type="date"
              className={field}
              value={filter.to}
              onChange={(e) => onChange({ ...filter, to: e.target.value })}
            />
          </div>
        </>
      ) : null}
      {stores.length > 1 ? (
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-store`} className="text-ink text-sm font-semibold">
            {t("store")}
          </label>
          <select
            id={`${id}-store`}
            className={field}
            value={filter.store}
            onChange={(e) => onChange({ ...filter, store: e.target.value })}
          >
            <option value="">{t("allStores", { count: stores.length })}</option>
            {stores.map((s) => (
              <option key={s.merchantId} value={s.merchantId}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <a
        href={exportHref}
        download
        className="border-action text-link inline-flex min-h-11 items-center gap-2 rounded-lg border-2 px-3 font-semibold"
      >
        <Download aria-hidden className="size-4" />
        {t("download")}
      </a>
    </form>
  );
}

function Report({ sales }: { readonly sales: Sales }): JSX.Element {
  const t = useTranslations("Merchant.sales");
  const locale = useLocale();
  const day = (iso: string): string =>
    new Intl.DateTimeFormat(locale === "fil" ? "fil-PH" : "en-PH", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${iso}T00:00:00Z`));
  const range =
    sales.period.fromDay === sales.period.toDay
      ? day(sales.period.fromDay)
      : t("range", { from: day(sales.period.fromDay), to: day(sales.period.toDay) });
  const empty = sales.current.outcomes.placed === 0 && sales.current.money.orders === 0;
  return (
    <div className="flex flex-col gap-5" data-testid="owner-sales">
      <p className="text-ink-muted text-sm">
        {range} · {t("compared", { days: sales.period.days })}
      </p>
      <Kpis current={sales.current} previous={sales.previous} />
      {empty ? (
        <p className={cn(PANEL, "text-ink-muted")}>{t("empty")}</p>
      ) : (
        <>
          <Trend sales={sales} />
          <div className="grid gap-5 lg:grid-cols-2">
            <Hours sales={sales} />
            <Payments sales={sales} />
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <Items sales={sales} />
            <Lost lost={sales.lost} total={sales.current.outcomes.lostCentavos} />
          </div>
          {sales.byStore.length > 0 ? <Stores sales={sales} /> : null}
          <Orders sales={sales} />
        </>
      )}
      <p className="text-ink-muted text-sm">
        {t("ledgerNote")}
        {sales.current.money.refunds > 0
          ? ` ${t("refundNote", {
              count: sales.current.money.refunds,
              amount: formatPeso(sales.current.money.refundsCentavos),
            })}`
          : null}
      </p>
    </div>
  );
}

function Kpis({
  current,
  previous,
}: {
  readonly current: Wire<OwnerSalesFigures>;
  readonly previous: Wire<OwnerSalesFigures>;
}): JSX.Element {
  const t = useTranslations("Merchant.sales");
  const pct = (bps: number | null): string =>
    bps === null ? "—" : `${String(Math.round(bps / 100))}%`;
  const cards: {
    key: string;
    value: string;
    now: number | null;
    before: number | null;
    lead?: string;
    lowerIsBetter?: boolean;
  }[] = [
    {
      key: "gross",
      value: formatPeso(current.money.grossCentavos),
      now: current.money.grossCentavos,
      before: previous.money.grossCentavos,
    },
    {
      key: "net",
      value: formatPeso(current.netCentavos),
      now: current.netCentavos,
      before: previous.netCentavos,
      lead: t("netLead", { commission: formatPeso(current.money.commissionCentavos) }),
    },
    {
      key: "orders",
      value: String(current.money.orders),
      now: current.money.orders,
      before: previous.money.orders,
    },
    {
      key: "average",
      value: current.averageOrderCentavos === null ? "—" : formatPeso(current.averageOrderCentavos),
      now: current.averageOrderCentavos,
      before: previous.averageOrderCentavos,
    },
    {
      key: "acceptance",
      value: pct(current.acceptanceBps),
      now: current.acceptanceBps,
      before: previous.acceptanceBps,
      lead: t("acceptanceLead", {
        missed: current.outcomes.missed,
        rejected: current.outcomes.rejected,
      }),
    },
    {
      key: "prep",
      value:
        current.outcomes.prepMedianMinutes === null
          ? "—"
          : t("minutes", { count: current.outcomes.prepMedianMinutes }),
      now: current.outcomes.prepMedianMinutes,
      before: previous.outcomes.prepMedianMinutes,
      lowerIsBetter: true,
    },
    {
      key: "rating",
      value:
        current.outcomes.ratingAverage === null ? "—" : current.outcomes.ratingAverage.toFixed(1),
      now: current.outcomes.ratingAverage,
      before: previous.outcomes.ratingAverage,
      lead: t("ratings", { count: current.outcomes.ratings }),
    },
  ];
  return (
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label={t("kpis")}>
      {cards.map((card) => {
        const change = changeOf(card.now, card.before);
        const better =
          change === null || change === 0 ? null : card.lowerIsBetter ? change < 0 : change > 0;
        return (
          <li key={card.key} className={PANEL} data-testid={`kpi-${card.key}`}>
            <span className="text-ink-muted text-sm font-semibold">{t(`kpi.${card.key}`)}</span>
            <span className="text-ink text-2xl font-bold">{card.value}</span>
            {change === null ? (
              <span className="text-ink-muted text-xs">{t("noChange")}</span>
            ) : (
              <span
                className={cn(
                  "text-xs font-semibold",
                  better === null && "text-ink-muted",
                  better === true && "text-certified",
                  better === false && "text-seal",
                )}
              >
                {t("change", {
                  sign: change > 0 ? "+" : change < 0 ? "−" : "",
                  pct: Math.abs(change),
                })}
              </span>
            )}
            {card.lead ? <span className="text-ink-muted text-xs">{card.lead}</span> : null}
          </li>
        );
      })}
    </ul>
  );
}

function Trend({ sales }: { readonly sales: Sales }): JSX.Element {
  const t = useTranslations("Merchant.sales");
  const locale = useLocale();
  const tag = locale === "fil" ? "fil-PH" : "en-PH";
  const label = (iso: string): string =>
    new Intl.DateTimeFormat(tag, {
      timeZone: "Asia/Manila",
      ...(sales.period.bucket === "hour"
        ? { hour: "numeric" }
        : { month: "short", day: "numeric" }),
    }).format(new Date(iso));
  const drawn = bars(
    sales.series.map((b) => b.grossCentavos),
    480,
    160,
    sales.series.length > 40 ? 1 : 4,
  );
  const best = sales.series.reduce<(typeof sales.series)[number] | null>(
    (top, b) => (b.grossCentavos > (top?.grossCentavos ?? 0) ? b : top),
    null,
  );
  const first = sales.series[0];
  const last = sales.series[sales.series.length - 1];
  return (
    <section className={PANEL} aria-labelledby="sales-trend">
      <h2 id="sales-trend" className="text-ink text-lg font-bold">
        {sales.period.bucket === "hour" ? t("trendHour") : t("trendDay")}
      </h2>
      <figure className="flex flex-col gap-1">
        <svg
          role="img"
          aria-label={
            best
              ? t("trendSummary", {
                  when: label(best.start),
                  amount: formatPeso(best.grossCentavos),
                })
              : t("noneDelivered")
          }
          viewBox="0 0 480 160"
          preserveAspectRatio="none"
          className="h-40 w-full"
        >
          {[40, 80, 120].map((y) => (
            <line key={y} x1="0" x2="480" y1={y} y2={y} strokeWidth="1" className="stroke-rule" />
          ))}
          {drawn.map((bar, i) => (
            <rect
              key={sales.series[i]?.start ?? i}
              x={bar.x}
              y={bar.y}
              width={bar.width}
              height={bar.height}
              rx="2"
              className="fill-action"
            >
              <title>
                {`${label(sales.series[i]?.start ?? "")}: ${formatPeso(sales.series[i]?.grossCentavos ?? 0)}`}
              </title>
            </rect>
          ))}
        </svg>
        {first && last ? (
          <figcaption className="text-ink-muted flex justify-between text-xs">
            <span>{label(first.start)}</span>
            <span>{label(last.start)}</span>
          </figcaption>
        ) : null}
      </figure>
    </section>
  );
}

function Hours({ sales }: { readonly sales: Sales }): JSX.Element {
  const t = useTranslations("Merchant.sales");
  const max = Math.max(0, ...sales.hours.map((h) => h.orders));
  const cell = new Map(
    sales.hours.map((h) => [`${String(h.weekday)}-${String(h.hour)}`, h.orders]),
  );
  const peak = sales.hours.reduce<(typeof sales.hours)[number] | null>(
    (top, h) => (h.orders > (top?.orders ?? 0) ? h : top),
    null,
  );
  const weekdays = [0, 1, 2, 3, 4, 5, 6];
  return (
    <section className={PANEL} aria-labelledby="sales-hours">
      <h2 id="sales-hours" className="text-ink text-lg font-bold">
        {t("hours")}
      </h2>
      <p className="text-ink-muted text-sm">
        {peak
          ? t("hoursPeak", {
              day: t(`weekday.${String(peak.weekday)}`),
              hour: hourLabel(peak.hour),
              count: peak.orders,
            })
          : t("hoursNone")}
      </p>
      <svg role="img" aria-label={t("hoursLead")} viewBox="0 0 264 96" className="w-full">
        {weekdays.map((weekday) =>
          Array.from({ length: 24 }, (_, hour) => {
            const orders = cell.get(`${String(weekday)}-${String(hour)}`) ?? 0;
            return (
              <rect
                key={`${String(weekday)}-${String(hour)}`}
                x={24 + hour * 10}
                y={weekday * 12}
                width="9"
                height="11"
                rx="1.5"
                className={HEAT[heatLevel(orders, max)]}
              >
                <title>{`${t(`weekday.${String(weekday)}`)} ${hourLabel(hour)}: ${String(orders)}`}</title>
              </rect>
            );
          }),
        )}
        {weekdays.map((weekday) => (
          <text key={weekday} x="0" y={weekday * 12 + 9} fontSize="7" className="fill-ink-muted">
            {t(`weekdayShort.${String(weekday)}`)}
          </text>
        ))}
        {[0, 6, 12, 18].map((hour) => (
          <text key={hour} x={24 + hour * 10} y="94" fontSize="7" className="fill-ink-muted">
            {hourLabel(hour)}
          </text>
        ))}
      </svg>
    </section>
  );
}

function hourLabel(hour: number): string {
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${String(h)} ${hour < 12 ? "AM" : "PM"}`;
}

function Payments({ sales }: { readonly sales: Sales }): JSX.Element {
  const t = useTranslations("Merchant.sales");
  const total = sales.payments.reduce((sum, p) => sum + p.grossCentavos, 0);
  const widths = stack(
    sales.payments.map((p) => p.grossCentavos),
    100,
  );
  return (
    <section className={PANEL} aria-labelledby="sales-payments">
      <h2 id="sales-payments" className="text-ink text-lg font-bold">
        {t("payments")}
      </h2>
      {sales.payments.length === 0 ? (
        <p className="text-ink-muted text-sm">{t("noneDelivered")}</p>
      ) : (
        <>
          <svg
            role="presentation"
            viewBox="0 0 100 6"
            preserveAspectRatio="none"
            className="h-3 w-full"
          >
            {widths.map((w, i) => {
              const x = widths.slice(0, i).reduce((a, b) => a + b, 0);
              return (
                <rect
                  key={sales.payments[i]?.method ?? i}
                  x={x}
                  y="0"
                  width={w}
                  height="6"
                  className={MIX_FILL[i % MIX_FILL.length]}
                />
              );
            })}
          </svg>
          <ul className="flex flex-col gap-2">
            {sales.payments.map((p, i) => (
              <li key={p.method} className="flex items-center gap-2 text-sm">
                <span aria-hidden className={cn("size-3 rounded-sm", MIX[i % MIX.length])} />
                <span className="text-ink flex-1">{t(`method.${p.method}`)}</span>
                <span className="text-ink-muted">{t("ordersCount", { count: p.orders })}</span>
                <span className="text-ink w-24 text-right font-semibold">
                  {formatPeso(p.grossCentavos)}
                </span>
                <span className="text-ink-muted w-10 text-right">
                  {total > 0 ? `${String(Math.round((p.grossCentavos / total) * 100))}%` : "—"}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function Items({ sales }: { readonly sales: Sales }): JSX.Element {
  const t = useTranslations("Merchant.sales");
  // Best sellers are ranked by quantity, so the bars compare quantities.
  const top = sales.items[0]?.quantity ?? 0;
  return (
    <section className={PANEL} aria-labelledby="sales-items">
      <h2 id="sales-items" className="text-ink text-lg font-bold">
        {t("items")}
      </h2>
      {sales.items.length === 0 ? (
        <p className="text-ink-muted text-sm">{t("noneDelivered")}</p>
      ) : (
        <ol className="flex flex-col gap-2" data-testid="top-items">
          {sales.items.map((item) => (
            <li key={item.name} className="flex flex-col gap-1 text-sm">
              <span className="flex gap-2">
                <span className="text-ink flex-1 font-semibold">{item.name}</span>
                <span className="text-ink-muted">{t("sold", { count: item.quantity })}</span>
                <span className="text-ink w-24 text-right">{formatPeso(item.salesCentavos)}</span>
              </span>
              <svg
                role="presentation"
                viewBox="0 0 100 4"
                preserveAspectRatio="none"
                className="h-1.5 w-full"
              >
                <rect x="0" y="0" width="100" height="4" className="fill-rule" />
                <rect
                  x="0"
                  y="0"
                  width={top > 0 ? Math.max(1, (item.quantity / top) * 100) : 0}
                  height="4"
                  className="fill-action"
                />
              </svg>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function Lost({
  lost,
  total,
}: {
  readonly lost: readonly Wire<OwnerSalesLost>[];
  readonly total: number;
}): JSX.Element {
  const t = useTranslations("Merchant.sales");
  return (
    <section className={PANEL} aria-labelledby="sales-lost">
      <h2 id="sales-lost" className="text-ink text-lg font-bold">
        {t("lost")}
      </h2>
      {lost.length === 0 ? (
        <p className="text-ink-muted text-sm">{t("lostNone")}</p>
      ) : (
        <>
          <p className="text-ink text-sm">{t("lostLead", { amount: formatPeso(total) })}</p>
          <ul className="flex flex-col gap-2" data-testid="lost-sales">
            {lost.map((row) => (
              <li
                key={`${row.reason}-${row.detail ?? ""}`}
                className="flex items-start gap-2 text-sm"
              >
                <span className="flex flex-1 flex-col">
                  <span className="text-ink font-semibold">{t(`lostReason.${row.reason}`)}</span>
                  {row.detail && row.reason !== "missed" ? (
                    <span className="text-ink-muted">{row.detail}</span>
                  ) : null}
                </span>
                <span className="text-ink-muted">{t("ordersCount", { count: row.orders })}</span>
                <span className="text-ink w-24 text-right">{formatPeso(row.subtotalCentavos)}</span>
              </li>
            ))}
          </ul>
          {lost.some((row) => row.reason === "missed") ? (
            <p className="text-ink-muted text-xs">{t("missedTip")}</p>
          ) : null}
        </>
      )}
    </section>
  );
}

function Stores({ sales }: { readonly sales: Sales }): JSX.Element {
  const t = useTranslations("Merchant.sales");
  return (
    <section className={PANEL} aria-labelledby="sales-stores">
      <h2 id="sales-stores" className="text-ink text-lg font-bold">
        {t("stores")}
      </h2>
      {/* Focusable so a keyboard can scroll a wide table on a phone. */}
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t("stores")}>
        <table className="w-full text-left text-sm" data-testid="store-comparison">
          <thead className="text-ink-muted">
            <tr>
              <th className="py-2 pr-3 font-semibold">{t("store")}</th>
              <th className="py-2 pr-3 text-right font-semibold">{t("kpi.gross")}</th>
              <th className="py-2 pr-3 text-right font-semibold">{t("kpi.net")}</th>
              <th className="py-2 pr-3 text-right font-semibold">{t("kpi.orders")}</th>
              <th className="py-2 text-right font-semibold">{t("missedCol")}</th>
            </tr>
          </thead>
          <tbody>
            {sales.byStore.map((row) => (
              <tr key={row.merchantId} className="border-rule border-t">
                <td className="text-ink py-2 pr-3 font-semibold">{row.name}</td>
                <td className="text-ink py-2 pr-3 text-right">
                  {formatPeso(row.money.grossCentavos)}
                </td>
                <td className="text-ink py-2 pr-3 text-right">
                  {formatPeso(row.money.earnedCentavos + row.money.adjustmentsCentavos)}
                </td>
                <td className="text-ink py-2 pr-3 text-right">{row.money.orders}</td>
                <td className="text-ink py-2 text-right">{row.outcomes.missed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Orders({ sales }: { readonly sales: Sales }): JSX.Element {
  const t = useTranslations("Merchant.sales");
  const locale = useLocale();
  const when = (iso: string): string =>
    new Intl.DateTimeFormat(locale === "fil" ? "fil-PH" : "en-PH", {
      timeZone: "Asia/Manila",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  const many = sales.stores.length > 1 && sales.storeId === null;
  return (
    <section className={PANEL} aria-labelledby="sales-orders">
      <h2 id="sales-orders" className="text-ink text-lg font-bold">
        {t("orders")}
      </h2>
      {sales.orders.length === 0 ? (
        <p className="text-ink-muted text-sm">{t("noOrders")}</p>
      ) : (
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t("orders")}>
          <table className="w-full text-left text-sm" data-testid="sales-orders">
            <thead className="text-ink-muted">
              <tr>
                <th className="py-2 pr-3 font-semibold">{t("order")}</th>
                {many ? <th className="py-2 pr-3 font-semibold">{t("store")}</th> : null}
                <th className="py-2 pr-3 font-semibold">{t("placed")}</th>
                <th className="py-2 pr-3 font-semibold">{t("status")}</th>
                <th className="py-2 pr-3 text-right font-semibold">{t("subtotal")}</th>
                <th className="py-2 text-right font-semibold">{t("earned")}</th>
              </tr>
            </thead>
            <tbody>
              {sales.orders.map((row) => (
                <tr key={row.orderId} className="border-rule border-t">
                  <td className="text-ink py-2 pr-3 font-semibold">{row.code}</td>
                  {many ? <td className="text-ink py-2 pr-3">{row.storeName}</td> : null}
                  <td className="text-ink-muted py-2 pr-3 whitespace-nowrap">
                    {when(row.placedAt)}
                  </td>
                  <td className="text-ink py-2 pr-3">{t(`orderStatus.${row.status}`)}</td>
                  <td className="text-ink py-2 pr-3 text-right">
                    {formatPeso(row.subtotalCentavos)}
                  </td>
                  <td className="text-ink py-2 text-right">
                    {row.earnedCentavos === null ? "—" : formatPeso(row.earnedCentavos)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {sales.ordersTruncated ? (
        <p className="text-ink-muted text-xs">{t("truncated", { count: sales.orders.length })}</p>
      ) : null}
    </section>
  );
}
