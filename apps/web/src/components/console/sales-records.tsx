"use client";

import {
  formatPeso,
  pesosToCentavos,
  type AdjustmentPartyOption,
  type ConsoleSalesRow,
  type ConsoleSalesStats,
  type RecordPage,
} from "@klikgo/core";
import {
  CONSOLE_SALES_RANGES,
  CONSOLE_SALES_TABS,
  PAYMENT_METHODS,
  type ConsoleSalesTab,
  type PaymentStatus,
} from "@klikgo/types";
import { Button, cn } from "@klikgo/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useDeferredValue, useId, useState, type JSX } from "react";
import type { Wire } from "@/components/admin/wire";
import { fetchData, requestJson } from "@/lib/post-json";
import { bars } from "./chart-geometry";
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
  localeTag,
  useCount,
  useStamp,
  type Column,
  type KpiTone,
} from "./records/record-kit";
import { StatusPill, useMethodLabel } from "./records/labels";
import { recordsUrl, useRecords } from "./records/records-query";
import type { ZoneOption } from "./orders-records";
import { useConsoleCan } from "./console-access";

type Page = Wire<RecordPage<ConsoleSalesRow, ConsoleSalesTab, ConsoleSalesStats>>;
type Row = Page["rows"][number];
type Sale = Extract<Row, { kind: "order" }>;
type Adjustment = Extract<Row, { kind: "adjustment" }>;
type Stats = Page["stats"];

const PAY_TONE: Record<PaymentStatus, "certified" | "awaiting" | "seal" | "muted"> = {
  pending: "awaiting",
  processing: "awaiting",
  paid: "certified",
  failed: "seal",
  refunded: "seal",
  partially_refunded: "awaiting",
};

/**
 * Admin canvas "Sales": today's figures against the same weekday last week, gross sales by day
 * (or hour) for 1–30 days, and every sale and manual ledger adjustment. Sales are never edited or
 * deleted; "Record adjustment" books a credit or charge to a store or rider (or starts a refund
 * on an order), and deleting an adjustment books its reversal.
 */
export function SalesRecords({ zones }: { readonly zones: readonly ZoneOption[] }): JSX.Element {
  const t = useTranslations("ConsoleSales");
  const tRecords = useTranslations("Records");
  const tPay = useTranslations("Customer.order.paymentStatus");
  const stamp = useStamp();
  const method = useMethodLabel();
  const queryClient = useQueryClient();
  const { toast, show } = useToast();
  const can = useConsoleCan();

  const [tab, setTab] = useState<ConsoleSalesTab>("all");
  const [q, setQ] = useState("");
  const [zoneId, setZoneId] = useState("");
  const [payment, setPayment] = useState("");
  const [days, setDays] = useState<number>(14);
  const [page, setPage] = useState(1);
  const params = { tab, q, zoneId, method: payment, days, page };
  const list = useRecords<Page>("sales", params, tRecords("failed"));

  const [viewing, setViewing] = useState<Row | null>(null);
  const [reversing, setReversing] = useState<Adjustment | null>(null);
  const [creating, setCreating] = useState(false);
  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["console-records", "sales"] });
  }, [queryClient]);
  const filter = (apply: () => void) => {
    apply();
    setPage(1);
  };

  const data = list.data;
  const pill = (row: Row): JSX.Element =>
    row.kind === "order" ? (
      <StatusPill tone={PAY_TONE[row.status]} label={tPay(row.status)} />
    ) : row.reversedByReference ? (
      <StatusPill tone="muted" label={t("reversed")} />
    ) : row.reversesReference ? (
      <StatusPill tone="muted" label={t("reversal")} />
    ) : (
      <StatusPill tone="action" label={row.amountCentavos >= 0 ? t("credit") : t("charge")} />
    );
  const columns: Column<Row>[] = [
    { key: "ref", header: t("columns.reference"), cell: (row) => <Reference row={row} /> },
    {
      key: "merchant",
      header: t("columns.merchant"),
      card: true,
      cell: (row) => (
        <span className="flex flex-col">
          <span className="font-semibold">
            {row.kind === "order" ? row.merchantName : row.partyName}
          </span>
          <span className="text-label text-ink-muted">
            {row.kind === "order"
              ? stamp(row.placedAt)
              : `${row.partyType === "merchant" ? t("store") : t("rider")} · ${stamp(row.createdAt)}`}
          </span>
        </span>
      ),
    },
    {
      key: "order",
      header: t("columns.order"),
      card: true,
      cell: (row) => <span className="font-mono whitespace-nowrap">{row.orderCode ?? "—"}</span>,
    },
    {
      key: "gross",
      header: t("columns.gross"),
      numeric: true,
      card: true,
      cell: (row) => (
        <span className="font-mono whitespace-nowrap">
          {row.kind === "order" ? formatPeso(row.totalCentavos) : signedPeso(row.amountCentavos)}
        </span>
      ),
    },
    {
      key: "commission",
      header: t("columns.commission"),
      numeric: true,
      card: true,
      cell: (row) => (
        <span className="font-mono whitespace-nowrap">
          {row.kind === "order" && row.commissionCentavos !== null
            ? formatPeso(row.commissionCentavos)
            : "—"}
        </span>
      ),
    },
    {
      key: "method",
      header: t("columns.method"),
      cell: (row) => (row.kind === "order" ? method(row.method) : t("ledger")),
    },
    { key: "status", header: t("columns.status"), cell: pill },
  ];

  return (
    <div className="flex flex-col gap-4 lg:gap-6" data-testid="console-sales">
      {toast}
      <RecordHeader
        title={t("title")}
        lead={t("lead")}
        exportHref={recordsUrl("/api/admin/console/sales/export", params)}
        createLabel={can("sales.create") ? t("create") : undefined}
        onCreate={can("sales.create") ? () => setCreating(true) : undefined}
      />
      {data ? <SalesKpis stats={data.stats} /> : null}
      {data ? (
        <SalesChart
          stats={data.stats}
          days={days}
          onDays={(value) => filter(() => setDays(value))}
          allAreas={!zoneId}
        />
      ) : null}
      <RecordPanel busy={list.isFetching && !list.isPending}>
        <RecordTabs
          label={t("tabsLabel")}
          current={tab}
          onSelect={(id) => filter(() => setTab(id))}
          tabs={CONSOLE_SALES_TABS.map((id) => ({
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
          {zones.length > 1 ? (
            <FilterSelect
              label={t("area")}
              value={zoneId}
              onChange={(value) => filter(() => setZoneId(value))}
              options={[
                { value: "", label: t("allAreas") },
                ...zones.map((zone) => ({ value: zone.id, label: zone.name })),
              ]}
            />
          ) : null}
          <FilterSelect
            label={t("method")}
            value={payment}
            onChange={(value) => filter(() => setPayment(value))}
            options={[
              { value: "", label: t("anyMethod") },
              ...PAYMENT_METHODS.map((value) => ({ value, label: method(value) })),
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
              rowKey={(row) => `${row.kind}-${row.id}`}
              title={(row) => <Reference row={row} />}
              status={pill}
              empty={q || zoneId || payment ? t("emptyFiltered") : t(`empty.${tab}`)}
              actions={{
                name: (row) => row.reference,
                onView: setViewing,
                onDelete: can("sales.delete")
                  ? (row) => {
                      if (row.kind === "adjustment") setReversing(row);
                    }
                  : undefined,
                deleteLabel: t("reverse"),
                can: (action, row) =>
                  action === "delete" &&
                  row.kind === "adjustment" &&
                  row.reversedByReference === null &&
                  row.reversesReference === null,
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

      <SaleDrawer row={viewing} onClose={() => setViewing(null)} pill={pill} />
      <ReverseDialog
        row={reversing}
        onClose={() => setReversing(null)}
        onDone={(reference) => {
          setReversing(null);
          refresh();
          show(t("reversedToast", { reference }));
        }}
      />
      <CreateDialog
        open={creating}
        onClose={() => setCreating(false)}
        onDone={(message) => {
          setCreating(false);
          refresh();
          show(message);
        }}
      />
    </div>
  );
}

function signedPeso(centavos: number): string {
  return centavos < 0 ? `−${formatPeso(-centavos)}` : `+${formatPeso(centavos)}`;
}

function Reference({ row }: { readonly row: Row }): JSX.Element {
  return (
    <span className="text-aura-strong font-mono font-semibold whitespace-nowrap">
      {row.reference}
    </span>
  );
}

function SalesKpis({ stats }: { readonly stats: Stats }): JSX.Element {
  const t = useTranslations("ConsoleSales");
  const locale = useLocale();
  const tag = localeTag(locale);
  const count = useCount();
  const { today, sameDayLastWeek: last } = stats;
  // The chart's last bucket is today (Manila), and a week ago was the same weekday.
  const todayStart = stats.chart.buckets.at(-1)?.start;
  const weekday = todayStart
    ? new Intl.DateTimeFormat(tag, { timeZone: "Asia/Manila", weekday: "long" }).format(
        new Date(todayStart),
      )
    : "";
  const percent = (value: number, signed: boolean) =>
    new Intl.NumberFormat(tag, {
      style: "percent",
      maximumFractionDigits: 1,
      ...(signed ? { signDisplay: "exceptZero" as const } : {}),
    }).format(value);
  const change =
    last.grossCentavos > 0 ? (today.grossCentavos - last.grossCentavos) / last.grossCentavos : null;
  const avg = today.orders > 0 ? Math.round(today.grossCentavos / today.orders) : null;
  const avgChange =
    avg !== null && stats.avgOrderLastWeekCentavos !== null
      ? avg - stats.avgOrderLastWeekCentavos
      : null;
  const tone = (value: number | null): KpiTone =>
    value === null || value === 0 ? "neutral" : value > 0 ? "good" : "bad";
  return (
    <KpiGrid
      label={t("kpis")}
      items={[
        {
          label: t("kpi.gross"),
          value: formatPeso(today.grossCentavos),
          note:
            change === null
              ? t("kpi.noBaseline", { weekday })
              : t("kpi.vsLast", { change: percent(change, true), weekday }),
          tone: tone(change),
        },
        {
          label: t("kpi.commission"),
          value: formatPeso(today.commissionCentavos),
          note:
            today.grossCentavos > 0
              ? t("kpi.takeRate", {
                  rate: percent(today.commissionCentavos / today.grossCentavos, false),
                })
              : t("kpi.noSales"),
        },
        {
          label: t("kpi.refunds"),
          value: formatPeso(today.refundsCentavos),
          note: t("kpi.refundCount", { count: today.refunds }),
          tone: today.refunds > 0 ? "bad" : "neutral",
        },
        {
          label: t("kpi.average"),
          value: avg === null ? "—" : formatPeso(avg),
          note:
            avgChange === null
              ? t("kpi.orders", { count: count(today.orders) })
              : t("kpi.vsWeek", {
                  change:
                    avgChange < 0 ? `−${formatPeso(-avgChange)}` : `+${formatPeso(avgChange)}`,
                }),
          tone: tone(avgChange),
        },
      ]}
    />
  );
}

/** Thousands of pesos, as the canvas labels the chart ("₱497k", "₱5.42M"). */
function compactPeso(centavos: number, locale: string): string {
  return `₱${new Intl.NumberFormat(localeTag(locale), {
    notation: "compact",
    maximumFractionDigits: 2,
  }).format(centavos / 100)}`;
}

function SalesChart({
  stats,
  days,
  onDays,
  allAreas,
}: {
  readonly stats: Stats;
  readonly days: number;
  readonly onDays: (days: number) => void;
  readonly allAreas: boolean;
}): JSX.Element {
  const t = useTranslations("ConsoleSales.chart");
  const locale = useLocale();
  const tag = localeTag(locale);
  const { chart } = stats;
  const values = chart.buckets.map((bucket) => bucket.grossCentavos);
  const drawn = bars(values, 640, 180, chart.buckets.length > 20 ? 4 : 8);
  const hourly = chart.bucket === "hour";
  const label = (iso: string) =>
    new Intl.DateTimeFormat(tag, {
      timeZone: "Asia/Manila",
      ...(hourly ? { hour: "numeric" } : { month: "short", day: "numeric" }),
    }).format(new Date(iso));
  const weekend = (iso: string) => {
    const day = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Manila",
      weekday: "short",
    }).format(new Date(iso));
    return day === "Sat" || day === "Sun";
  };
  const ticks = chart.buckets.filter(
    (_, index) => index % Math.max(1, Math.ceil(chart.buckets.length / 7)) === 0,
  );
  const lift = chart.weekendLiftBps;
  return (
    <section aria-labelledby="sales-chart" className={cn(PANEL, "flex flex-col gap-4 p-5")}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 id="sales-chart" className="font-heading text-title text-ink font-bold">
            {hourly ? t("titleToday") : t("title", { days })}
          </h2>
          <p className="text-record text-ink-muted">{allAreas ? t("leadAll") : t("leadArea")}</p>
        </div>
        <div role="group" aria-label={t("range")} className="flex gap-1">
          {CONSOLE_SALES_RANGES.map((range) => (
            <button
              key={range}
              type="button"
              aria-pressed={range === days}
              onClick={() => onDays(range)}
              className={cn(
                "rounded-control text-record h-tap min-h-tap lg:h-control lg:min-h-control border px-3 font-semibold",
                range === days
                  ? "border-aura-ring bg-aura-wash text-aura-strong"
                  : "text-ink-muted hover:text-ink border-transparent",
              )}
            >
              {range === 1 ? t("today") : t("days", { days: range })}
            </button>
          ))}
        </div>
      </div>
      <figure className="flex flex-col gap-1">
        <svg
          role="img"
          aria-label={t("summary", { total: formatPeso(chart.totalCentavos) })}
          viewBox="0 0 640 180"
          preserveAspectRatio="none"
          className="h-44 w-full"
        >
          {[45, 90, 135].map((y) => (
            <line key={y} x1="0" x2="640" y1={y} y2={y} strokeWidth="1" className="stroke-rule" />
          ))}
          {drawn.map((bar, index) => {
            const bucket = chart.buckets[index];
            if (!bucket) return null;
            return (
              <rect
                key={bucket.start}
                x={bar.x}
                y={bar.y}
                width={bar.width}
                height={bar.height}
                rx="3"
                className={
                  bucket.grossCentavos === 0
                    ? "fill-rule-strong"
                    : !hourly && weekend(bucket.start)
                      ? "fill-chart-sky"
                      : "fill-chart-purple"
                }
              >
                <title>{`${label(bucket.start)} · ${formatPeso(bucket.grossCentavos)}`}</title>
              </rect>
            );
          })}
        </svg>
        <div aria-hidden className="text-mark text-ink-muted flex justify-between font-mono">
          {ticks.map((bucket) => (
            <span key={bucket.start}>{label(bucket.start)}</span>
          ))}
        </div>
        <figcaption className="text-label text-ink-muted mt-2 flex flex-wrap gap-x-6 gap-y-1">
          <span>
            {t("best")}{" "}
            <strong className="text-ink">
              {chart.best
                ? `${label(chart.best.start)}, ${compactPeso(chart.best.grossCentavos, locale)}`
                : "—"}
            </strong>
          </span>
          <span>
            {t("total", { days })}{" "}
            <strong className="text-ink">{compactPeso(chart.totalCentavos, locale)}</strong>
          </span>
          {!hourly && lift !== null ? (
            <span className="inline-flex items-center gap-2">
              <span aria-hidden className="bg-chart-sky size-2 rounded-full" />
              {lift >= 0
                ? t("weekendHigher", { lift: Math.round(lift / 100) })
                : t("weekendLower", { lift: Math.round(-lift / 100) })}
            </span>
          ) : null}
        </figcaption>
      </figure>
    </section>
  );
}

function SaleDrawer({
  row,
  onClose,
  pill,
}: {
  readonly row: Row | null;
  readonly onClose: () => void;
  readonly pill: (row: Row) => JSX.Element;
}): JSX.Element {
  const t = useTranslations("ConsoleSales");
  const tRecords = useTranslations("Records");
  const stamp = useStamp();
  const method = useMethodLabel();
  return (
    <RecordDrawer
      open={row !== null}
      onClose={onClose}
      eyebrow={t("details")}
      title={row?.reference ?? ""}
      footer={
        <>
          <Button variant="secondary" className={DESK} onClick={onClose}>
            {tRecords("close")}
          </Button>
          {row?.kind === "order" ? (
            <Button asChild className={DESK}>
              <Link href={`/admin/orders/${row.id}`}>
                {t("refundOrder")}
                <ExternalLink aria-hidden className="size-4" />
              </Link>
            </Button>
          ) : null}
        </>
      }
    >
      {row === null ? null : row.kind === "order" ? (
        <SaleDetails row={row} pill={pill} />
      ) : (
        <DetailGrid
          items={[
            { label: t("columns.reference"), value: row.reference },
            { label: t("type"), value: row.amountCentavos >= 0 ? t("credit") : t("charge") },
            {
              label: row.partyType === "merchant" ? t("store") : t("rider"),
              value: row.partyName,
            },
            { label: t("columns.order"), value: row.orderCode ?? "—" },
            { label: t("amount"), value: signedPeso(row.amountCentavos) },
            { label: t("columns.status"), value: pill(row) },
            { label: t("recordedBy"), value: row.createdByName ?? "—" },
            { label: t("recordedAt"), value: stamp(row.createdAt) },
            ...(row.reversesReference
              ? [{ label: t("reverses"), value: row.reversesReference }]
              : []),
            ...(row.reversedByReference
              ? [{ label: t("reversedBy"), value: row.reversedByReference }]
              : []),
            { label: t("reason"), value: row.reason, wide: true },
          ]}
        />
      )}
      {row?.kind === "order" ? (
        <p className="text-record text-ink-muted mt-4">
          {t("payment", { method: method(row.method) })}
        </p>
      ) : null}
    </RecordDrawer>
  );
}

function SaleDetails({
  row,
  pill,
}: {
  readonly row: Sale;
  readonly pill: (row: Row) => JSX.Element;
}): JSX.Element {
  const t = useTranslations("ConsoleSales");
  const stamp = useStamp();
  const method = useMethodLabel();
  return (
    <DetailGrid
      items={[
        { label: t("columns.reference"), value: row.reference },
        { label: t("type"), value: t("orderPayment") },
        { label: t("columns.order"), value: row.orderCode },
        { label: t("columns.merchant"), value: row.merchantName },
        { label: t("columns.gross"), value: formatPeso(row.totalCentavos) },
        {
          label: t("columns.commission"),
          value:
            row.commissionCentavos === null ? t("notSettled") : formatPeso(row.commissionCentavos),
        },
        { label: t("columns.method"), value: method(row.method) },
        { label: t("columns.status"), value: pill(row) },
        { label: t("refunded"), value: formatPeso(row.refundedCentavos) },
        { label: t("placed"), value: stamp(row.placedAt) },
        { label: t("area"), value: row.zoneName, wide: true },
      ]}
    />
  );
}

function ReverseDialog({
  row,
  onClose,
  onDone,
}: {
  readonly row: Adjustment | null;
  readonly onClose: () => void;
  readonly onDone: (reference: string) => void;
}): JSX.Element {
  const t = useTranslations("ConsoleSales");
  const tRecords = useTranslations("Records");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <ConfirmDialog
      open={row !== null}
      onClose={() => {
        setError(null);
        onClose();
      }}
      title={row ? t("reverseTitle", { reference: row.reference }) : ""}
      body={t("reverseBody")}
      confirmLabel={t("reverseConfirm")}
      busyLabel={tRecords("saving")}
      busy={busy}
      error={error}
      reason={{ label: t("reason") }}
      onConfirm={(reason) => {
        if (!row) return;
        setBusy(true);
        setError(null);
        void requestJson<{ reference: string }>(
          "POST",
          `/api/admin/sales/adjustments/${row.id}/reverse`,
          { reason },
          tRecords("failed"),
        ).then((result) => {
          setBusy(false);
          if (result.ok) onDone(row.reference);
          else setError(result.message);
        });
      }}
    />
  );
}

const INPUT =
  "rounded-control border-rule-strong bg-sheet text-body text-ink h-tap lg:h-control w-full border px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action";

/**
 * "Record adjustment": a credit or charge to a store or rider, booked on the ledger and settled
 * with the next weekly payout; or a refund to a customer, which goes through the order's refund
 * (the payment partner returns the money, and the ledger follows).
 */
function CreateDialog({
  open,
  onClose,
  onDone,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onDone: (message: string) => void;
}): JSX.Element {
  const t = useTranslations("ConsoleSales.adjust");
  const tRecords = useTranslations("Records");
  const ids = {
    kind: useId(),
    party: useId(),
    who: useId(),
    find: useId(),
    direction: useId(),
    amount: useId(),
    order: useId(),
    reason: useId(),
  };
  const [kind, setKind] = useState<"adjustment" | "refund">("adjustment");
  const [partyType, setPartyType] = useState<"merchant" | "rider">("merchant");
  const [term, setTerm] = useState("");
  const [partyId, setPartyId] = useState("");
  const [direction, setDirection] = useState<"credit" | "charge">("credit");
  const [amount, setAmount] = useState("");
  const [orderCode, setOrderCode] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const deferred = useDeferredValue(term.trim());
  const parties = useQuery({
    queryKey: ["adjustment-parties", partyType, deferred],
    queryFn: () =>
      fetchData<AdjustmentPartyOption[]>(
        `/api/admin/sales/parties?type=${partyType}&q=${encodeURIComponent(deferred)}`,
        tRecords("failed"),
      ),
    enabled: open && kind === "adjustment" && deferred.length >= 2,
  });

  const close = () => {
    setKind("adjustment");
    setTerm("");
    setPartyId("");
    setAmount("");
    setOrderCode("");
    setReason("");
    setError(null);
    onClose();
  };

  const centavos = (): number | null => {
    if (!amount.trim()) return null;
    try {
      return pesosToCentavos(amount);
    } catch {
      return Number.NaN;
    }
  };

  const submit = async () => {
    setError(null);
    const value = centavos();
    if (value !== null && Number.isNaN(value)) {
      setError(t("badAmount"));
      return;
    }
    setBusy(true);
    if (kind === "adjustment") {
      if (value === null) {
        setBusy(false);
        setError(t("needAmount"));
        return;
      }
      const result = await requestJson<{ reference: string }>(
        "POST",
        "/api/admin/sales/adjustments",
        { partyType, partyId, direction, amountCentavos: value, orderCode, reason },
        tRecords("failed"),
      );
      setBusy(false);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      const reference = result.data.reference;
      close();
      onDone(t("recorded", { reference }));
      return;
    }
    // A refund: find the order by its code (the sales list searches codes), then refund it.
    const code = orderCode.trim().toUpperCase();
    const found = await requestJson<Page>(
      "GET",
      recordsUrl("/api/admin/console/sales", { tab: "all", q: code, days: 1 }),
      undefined,
      tRecords("failed"),
    );
    const sale = found.ok
      ? found.data.rows.find((row): row is Sale => row.kind === "order" && row.orderCode === code)
      : undefined;
    if (!sale) {
      setBusy(false);
      setError(found.ok ? t("noOrder", { code }) : found.message);
      return;
    }
    const refunded = await requestJson<unknown>(
      "POST",
      `/api/admin/orders/${sale.id}/refunds`,
      { reason, ...(value === null ? {} : { amountCentavos: value }) },
      tRecords("failed"),
    );
    setBusy(false);
    if (!refunded.ok) {
      setError(refunded.message);
      return;
    }
    close();
    onDone(t("refunded", { code }));
  };

  const options = parties.data ?? [];
  return (
    <FormDialog
      open={open}
      onClose={close}
      title={t("title")}
      submitLabel={kind === "adjustment" ? t("save") : t("refund")}
      busyLabel={tRecords("saving")}
      busy={busy}
      error={error}
      onSubmit={() => void submit()}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="text-record text-ink mb-1 font-medium">{t("kind")}</legend>
        {(["adjustment", "refund"] as const).map((value) => (
          <label
            key={value}
            className={cn(
              "rounded-control border-rule text-record flex cursor-pointer items-start gap-3 border p-3",
              kind === value && "border-aura-ring bg-aura-wash",
            )}
          >
            <input
              type="radio"
              name={ids.kind}
              value={value}
              checked={kind === value}
              onChange={() => setKind(value)}
              className="accent-action mt-1"
            />
            <span className="flex flex-col">
              <span className="text-ink font-semibold">{t(`kinds.${value}`)}</span>
              <span className="text-ink-muted">{t(`kindHints.${value}`)}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {kind === "adjustment" ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label htmlFor={ids.party} className="text-record text-ink font-medium">
                {t("partyType")}
              </label>
              <SelectInput
                id={ids.party}
                value={partyType}
                onChange={(event) => {
                  setPartyType(event.target.value === "rider" ? "rider" : "merchant");
                  setPartyId("");
                }}
              >
                <option value="merchant">{t("store")}</option>
                <option value="rider">{t("rider")}</option>
              </SelectInput>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={ids.direction} className="text-record text-ink font-medium">
                {t("direction")}
              </label>
              <SelectInput
                id={ids.direction}
                value={direction}
                onChange={(event) =>
                  setDirection(event.target.value === "charge" ? "charge" : "credit")
                }
              >
                <option value="credit">{t("credit")}</option>
                <option value="charge">{t("charge")}</option>
              </SelectInput>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={ids.find} className="text-record text-ink font-medium">
              {partyType === "merchant" ? t("findStore") : t("findRider")}
            </label>
            <input
              id={ids.find}
              type="search"
              autoComplete="off"
              value={term}
              maxLength={64}
              placeholder={t("findPlaceholder")}
              onChange={(event) => setTerm(event.target.value)}
              className={INPUT}
            />
          </div>
          {deferred.length >= 2 ? (
            <div className="flex flex-col gap-1.5">
              <label htmlFor={ids.who} className="text-record text-ink font-medium">
                {t("who")}
              </label>
              <SelectInput
                id={ids.who}
                value={partyId}
                onChange={(event) => setPartyId(event.target.value)}
              >
                <option value="">
                  {parties.isFetching
                    ? tRecords("loading")
                    : options.length === 0
                      ? t("noMatches")
                      : t("choose")}
                </option>
                {options.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.detail ? `${option.name} · ${option.detail}` : option.name}
                  </option>
                ))}
              </SelectInput>
            </div>
          ) : null}
        </>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.amount} className="text-record text-ink font-medium">
            {kind === "adjustment" ? t("amount") : t("refundAmount")}
          </label>
          <input
            id={ids.amount}
            inputMode="decimal"
            autoComplete="off"
            value={amount}
            placeholder="0.00"
            onChange={(event) => setAmount(event.target.value.replace(/[^0-9.,]/g, ""))}
            className={cn(INPUT, "font-mono")}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.order} className="text-record text-ink font-medium">
            {kind === "adjustment" ? t("orderOptional") : t("order")}
          </label>
          <input
            id={ids.order}
            autoComplete="off"
            value={orderCode}
            maxLength={20}
            placeholder="KG-20418"
            onChange={(event) => setOrderCode(event.target.value)}
            className={cn(INPUT, "font-mono uppercase")}
          />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.reason} className="text-record text-ink font-medium">
          {t("reason")}
        </label>
        <textarea
          id={ids.reason}
          value={reason}
          maxLength={300}
          rows={2}
          onChange={(event) => setReason(event.target.value)}
          className="rounded-control border-rule-strong bg-sheet text-body text-ink w-full border px-3 py-2"
        />
      </div>
    </FormDialog>
  );
}
