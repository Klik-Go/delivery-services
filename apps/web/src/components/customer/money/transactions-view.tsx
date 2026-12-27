"use client";

import {
  formatPeso,
  type MonthSpending,
  type TransactionHistory,
  type TransactionRecord,
} from "@klikgo/core";
import type { TransactionFilter } from "@klikgo/types";
import { TRANSACTION_FILTERS } from "@klikgo/types";
import { Button, CountUp, Skeleton, cn } from "@klikgo/ui";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart3,
  CloudAlert,
  Download,
  Gift,
  HandCoins,
  ReceiptText,
  RotateCcw,
  Table2,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useState, type JSX } from "react";
import type { Wire } from "@/components/admin/wire";
import { BottomSheet } from "@/components/customer/bottom-sheet";
import { StatePanel } from "@/components/customer/states";
import { fetchData } from "@/lib/post-json";

type History = Wire<TransactionHistory>;
type Row = Wire<TransactionRecord>;

const KIND_ICON = { payment: Wallet, refund: RotateCcw, reward: Gift } as const;

/** Chart geometry (SVG user units; the SVG scales to the card width). */
const CHART = { width: 320, height: 150, top: 18, bottom: 24, gap: 14 } as const;

function monthLabel(month: string, locale: string): string {
  const [year, index] = month.split("-").map(Number);
  return new Intl.DateTimeFormat(locale === "fil" ? "fil-PH" : "en-PH", {
    month: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year ?? 2026, (index ?? 1) - 1, 1)));
}

function when(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale === "fil" ? "fil-PH" : "en-PH", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

/**
 * Transactions (Phase 14.3): this month's totals, six months of spending as a bar chart or a
 * table (same numbers, switch at will), filter chips and the list; a row opens its details.
 * Money in from refunds and savings is marked with a plus and a word, never colour alone.
 */
export function TransactionsView(): JSX.Element {
  const t = useTranslations("CustomerApp.money");
  const locale = useLocale();
  const [filter, setFilter] = useState<TransactionFilter>("all");
  const [view, setView] = useState<"chart" | "table">("chart");
  const [open, setOpen] = useState<Row | null>(null);

  const history = useQuery({
    queryKey: ["transactions", filter],
    queryFn: () => fetchData<History>(`/api/transactions?filter=${filter}`, t("failed")),
  });

  if (history.isPending) {
    return (
      <div aria-busy role="status" className="flex flex-col gap-3">
        <span className="sr-only">{t("loading")}</span>
        <Skeleton className="h-28 w-full" rounded="panel" />
        <Skeleton className="h-44 w-full" rounded="panel" />
        {[0, 1, 2].map((row) => (
          <Skeleton key={row} className="h-16 w-full" rounded="panel" />
        ))}
      </div>
    );
  }
  if (history.isError) {
    return (
      <StatePanel
        icon={<CloudAlert />}
        tone="seal"
        title={t("failed")}
        lead={t("failedLead")}
        testId="transactions-error"
        action={<Button onClick={() => void history.refetch()}>{t("retry")}</Button>}
      />
    );
  }

  const { months, items } = history.data;
  const thisMonth = months.at(-1);
  const nothingYet = months.every((m) => m.orders === 0 && m.refundedCentavos === 0);

  if (nothingYet && filter === "all" && items.length === 0) {
    return (
      <StatePanel
        icon={<ReceiptText />}
        title={t("emptyTitle")}
        lead={t("emptyLead")}
        testId="transactions-empty"
        action={
          <Button asChild>
            <Link href="/">{t("browse")}</Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {thisMonth ? <MonthSummary month={thisMonth} locale={locale} /> : null}

      <section
        aria-labelledby="spending-heading"
        className="rounded-panel border-rule bg-sheet shadow-panel flex flex-col gap-3 border p-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 id="spending-heading" className="text-title text-ink">
            {t("spending")}
          </h2>
          <div role="group" aria-label={t("viewAs")} className="flex gap-1">
            {(["chart", "table"] as const).map((key) => {
              const Icon = key === "chart" ? BarChart3 : Table2;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={view === key}
                  onClick={() => setView(key)}
                  className={cn(
                    "rounded-control text-record min-h-tap inline-flex items-center gap-1 px-2 font-semibold",
                    view === key
                      ? "bg-aura-wash text-aura-strong"
                      : "text-ink-muted hover:text-ink",
                  )}
                >
                  <Icon aria-hidden className="size-4" />
                  {t(`views.${key}`)}
                </button>
              );
            })}
          </div>
        </div>
        {view === "chart" ? (
          <SpendingChart months={months} locale={locale} />
        ) : (
          <SpendingTable months={months} locale={locale} />
        )}
      </section>

      <Statements months={months} locale={locale} />

      <div role="group" aria-label={t("filter")} className="-mx-4 flex gap-2 overflow-x-auto px-4">
        {TRANSACTION_FILTERS.map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
            className={cn(
              "text-record min-h-tap shrink-0 rounded-full border px-3 font-semibold transition-colors",
              filter === key
                ? "border-aura-ring/40 bg-aura-wash text-aura-strong"
                : "border-rule bg-sheet text-ink-muted hover:text-ink",
            )}
          >
            {t(`filters.${key}`)}
          </button>
        ))}
      </div>

      {items.length === 0 ? (
        <StatePanel
          icon={<ReceiptText />}
          headingLevel={3}
          title={t("noneForFilter")}
          testId="transactions-none"
        />
      ) : (
        <ul className="flex flex-col gap-2" aria-label={t("list")}>
          {items.map((item) => {
            const Icon = KIND_ICON[item.kind];
            const incoming = item.kind !== "payment";
            const amount = filter === "tips" ? item.tipCentavos : item.amountCentavos;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => setOpen(item)}
                  className="lift rounded-panel border-rule bg-sheet shadow-panel flex w-full items-center gap-3 border p-3 text-left"
                  data-testid="transaction"
                >
                  <span
                    aria-hidden
                    className="bg-sheet-alt text-aura rounded-control grid size-10 shrink-0 place-items-center"
                  >
                    <Icon className="size-5" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-body text-ink truncate font-semibold">
                      {item.storeName ?? t("pabili")}
                    </span>
                    <span className="text-label text-ink-muted">
                      {t(`kinds.${item.kind}`)} · {when(item.at, locale)}
                      {item.state === "done" ? "" : ` · ${t(`states.${item.state}`)}`}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "text-body font-mono font-semibold tabular-nums",
                      incoming ? "text-certified" : "text-ink",
                    )}
                  >
                    {incoming ? "+" : ""}
                    {formatPeso(amount)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {open ? <TransactionSheet item={open} locale={locale} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

function MonthSummary({
  month,
  locale,
}: {
  readonly month: MonthSpending;
  readonly locale: string;
}): JSX.Element {
  const t = useTranslations("CustomerApp.money");
  const facts = [
    { key: "saved", value: month.savedCentavos, Icon: Gift },
    { key: "refunded", value: month.refundedCentavos, Icon: RotateCcw },
    { key: "tips", value: month.tipsCentavos, Icon: HandCoins },
  ] as const;
  return (
    <section
      aria-labelledby="month-heading"
      className="spotlight rounded-panel border-rule bg-sheet shadow-aura flex flex-col gap-3 border p-4"
      data-testid="month-summary"
    >
      <h2 id="month-heading" className="text-mark text-aura font-semibold tracking-wider uppercase">
        {t("thisMonth", { month: monthLabel(month.month, locale) })}
      </h2>
      <p className="flex items-baseline gap-2">
        <CountUp
          value={month.spentCentavos}
          format={(value) => formatPeso(Math.round(value))}
          className="text-issue text-ink font-mono font-semibold tabular-nums"
        />
        <span className="text-record text-ink-muted">{t("spentOn", { count: month.orders })}</span>
      </p>
      <dl className="grid grid-cols-3 gap-2">
        {facts.map(({ key, value, Icon }) => (
          <div key={key} className="bg-sheet-alt rounded-control flex flex-col gap-0.5 p-2">
            <dt className="text-label text-ink-muted flex items-center gap-1">
              <Icon aria-hidden className="size-3.5" />
              {t(`facts.${key}`)}
            </dt>
            <dd className="text-body text-ink font-mono font-semibold tabular-nums">
              {formatPeso(value)}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Six bars of spending (purple) with the refunds beside them (sky); a tip on hover or focus. */
function SpendingChart({
  months,
  locale,
}: {
  readonly months: readonly MonthSpending[];
  readonly locale: string;
}): JSX.Element {
  const t = useTranslations("CustomerApp.money");
  const max = Math.max(1, ...months.map((m) => Math.max(m.spentCentavos, m.refundedCentavos)));
  const slot = CHART.width / months.length;
  const bar = (slot - CHART.gap) / 2;
  const plot = CHART.height - CHART.top - CHART.bottom;
  const heightOf = (value: number): number => (value / max) * plot;
  return (
    <figure className="flex flex-col gap-2">
      <svg
        viewBox={`0 0 ${String(CHART.width)} ${String(CHART.height)}`}
        className="h-auto w-full"
        role="img"
        aria-label={t("chartLabel")}
        data-testid="spending-chart"
      >
        <line
          x1={0}
          x2={CHART.width}
          y1={CHART.height - CHART.bottom}
          y2={CHART.height - CHART.bottom}
          className="stroke-rule"
        />
        {months.map((m, index) => {
          const x = index * slot + CHART.gap / 2;
          const spent = heightOf(m.spentCentavos);
          const refunded = heightOf(m.refundedCentavos);
          const base = CHART.height - CHART.bottom;
          const tip = t("barTip", {
            month: monthLabel(m.month, locale),
            spent: formatPeso(m.spentCentavos),
            refunded: formatPeso(m.refundedCentavos),
          });
          return (
            <g key={m.month} tabIndex={0} className="group focus:outline-none" aria-label={tip}>
              <title>{tip}</title>
              <rect
                x={x}
                y={base - spent}
                width={bar}
                height={Math.max(spent, m.spentCentavos > 0 ? 2 : 0)}
                rx={3}
                className="fill-chart-purple transition-opacity group-hover:opacity-80"
              />
              <rect
                x={x + bar}
                y={base - refunded}
                width={bar}
                height={Math.max(refunded, m.refundedCentavos > 0 ? 2 : 0)}
                rx={3}
                className="fill-chart-sky"
              />
              <text
                x={x + bar}
                y={Math.max(base - spent - 4, 10)}
                textAnchor="middle"
                className="fill-ink text-label opacity-0 transition-opacity group-hover:opacity-100 group-focus:opacity-100"
              >
                {formatPeso(m.spentCentavos)}
              </text>
              <text
                x={x + bar}
                y={CHART.height - 8}
                textAnchor="middle"
                className="fill-ink-muted text-label"
              >
                {monthLabel(m.month, locale)}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption className="text-label text-ink-muted flex gap-4">
        <span className="flex items-center gap-1">
          <span aria-hidden className="bg-chart-purple size-2.5 rounded-sm" />
          {t("legendSpent")}
        </span>
        <span className="flex items-center gap-1">
          <span aria-hidden className="bg-chart-sky size-2.5 rounded-sm" />
          {t("legendRefunded")}
        </span>
      </figcaption>
    </figure>
  );
}

function SpendingTable({
  months,
  locale,
}: {
  readonly months: readonly MonthSpending[];
  readonly locale: string;
}): JSX.Element {
  const t = useTranslations("CustomerApp.money");
  return (
    <div className="overflow-x-auto">
      <table className="text-record w-full" data-testid="spending-table">
        <caption className="sr-only">{t("chartLabel")}</caption>
        <thead>
          <tr className="text-ink-muted border-rule border-b text-left">
            <th scope="col" className="py-2 pr-2 font-semibold">
              {t("table.month")}
            </th>
            <th scope="col" className="py-2 pr-2 text-right font-semibold">
              {t("table.spent")}
            </th>
            <th scope="col" className="py-2 pr-2 text-right font-semibold">
              {t("table.refunded")}
            </th>
            <th scope="col" className="py-2 text-right font-semibold">
              {t("table.saved")}
            </th>
          </tr>
        </thead>
        <tbody>
          {[...months].reverse().map((m) => (
            <tr key={m.month} className="border-rule border-b last:border-0">
              <th scope="row" className="text-ink py-2 pr-2 text-left font-semibold">
                {monthLabel(m.month, locale)}
              </th>
              <td className="text-ink py-2 pr-2 text-right font-mono tabular-nums">
                {formatPeso(m.spentCentavos)}
              </td>
              <td className="text-ink py-2 pr-2 text-right font-mono tabular-nums">
                {formatPeso(m.refundedCentavos)}
              </td>
              <td className="text-ink py-2 text-right font-mono tabular-nums">
                {formatPeso(m.savedCentavos)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function monthLong(month: string, locale: string): string {
  const [year, index] = month.split("-").map(Number);
  return new Intl.DateTimeFormat(locale === "fil" ? "fil-PH" : "en-PH", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year ?? 2026, (index ?? 1) - 1, 1)));
}

/**
 * Monthly statements (Phase 14.9): a PDF per Manila month, newest first, built on the server for
 * the signed-in customer. A plain link with `download`, so the browser saves the file itself.
 */
function Statements({
  months,
  locale,
}: {
  readonly months: readonly MonthSpending[];
  readonly locale: string;
}): JSX.Element {
  const t = useTranslations("CustomerApp.money");
  return (
    <section
      aria-labelledby="statements-heading"
      className="rounded-panel border-rule bg-sheet shadow-panel flex flex-col gap-2 border p-4"
      data-testid="statements"
    >
      <h2 id="statements-heading" className="text-title text-ink">
        {t("statements.title")}
      </h2>
      <p className="text-label text-ink-muted">{t("statements.lead")}</p>
      <ul className="flex flex-col">
        {[...months].reverse().map((m) => {
          const label = monthLong(m.month, locale);
          return (
            <li
              key={m.month}
              className="border-rule flex items-center justify-between gap-3 border-b py-1 last:border-0"
            >
              <span className="text-record text-ink font-semibold">{label}</span>
              <a
                href={`/api/transactions/statements/${m.month}`}
                download={`klikgo-statement-${m.month}.pdf`}
                aria-label={t("statements.downloadMonth", { month: label })}
                className="rounded-control text-record text-aura-strong hover:bg-aura-wash min-h-tap inline-flex items-center gap-1 px-2 font-semibold"
              >
                <Download aria-hidden className="size-4" />
                {t("statements.download")}
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** One movement's details in a bottom sheet, with a link to its order. */
function TransactionSheet({
  item,
  locale,
  onClose,
}: {
  readonly item: Row;
  readonly locale: string;
  readonly onClose: () => void;
}): JSX.Element {
  const t = useTranslations("CustomerApp.money");
  const tMethod = useTranslations("Customer.checkout.method");
  const rows: { key: string; value: string }[] = [
    { key: "kind", value: t(`kinds.${item.kind}`) },
    { key: "amount", value: formatPeso(item.amountCentavos) },
    ...(item.tipCentavos > 0 ? [{ key: "tip", value: formatPeso(item.tipCentavos) }] : []),
    ...(item.method ? [{ key: "method", value: tMethod(item.method) }] : []),
    { key: "status", value: t(`states.${item.state}`) },
    { key: "when", value: when(item.at, locale) },
    { key: "order", value: item.orderCode },
  ];
  return (
    <BottomSheet
      open
      onClose={onClose}
      title={item.storeName ?? t("pabili")}
      closeLabel={t("close")}
      footer={
        <Button asChild className="w-full">
          <Link href={`/orders/${item.orderId}`}>{t("openOrder")}</Link>
        </Button>
      }
    >
      <dl className="flex flex-col" data-testid="transaction-detail">
        {rows.map((row) => (
          <div key={row.key} className="border-rule flex justify-between gap-3 border-b py-2">
            <dt className="text-record text-ink-muted">{t(`detail.${row.key}`)}</dt>
            <dd className="text-record text-ink font-mono font-semibold">{row.value}</dd>
          </div>
        ))}
      </dl>
    </BottomSheet>
  );
}
