"use client";

import {
  formatPeso,
  type ConsolePayoutRow,
  type ConsolePayoutStats,
  type RecordPage,
} from "@klikgo/core";
import { CONSOLE_PAYOUT_TABS, type ConsolePayoutTab } from "@klikgo/types";
import { Button } from "@klikgo/ui";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarRange, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useId, useState, type JSX } from "react";
import type { Wire } from "@/components/admin/wire";
import { requestJson } from "@/lib/post-json";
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
import { useConsoleCan } from "./console-access";

type Page = Wire<RecordPage<ConsolePayoutRow, ConsolePayoutTab, ConsolePayoutStats>>;
type Row = Page["rows"][number];

const DAY_MS = 86_400_000;

const INPUT =
  "rounded-control border-rule-strong bg-sheet text-body text-ink h-tap lg:h-control w-full border px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action";

/** The ledger's statuses as the canvas names them: draft → Scheduled, failed → On hold. */
const STATUS = {
  draft: { tone: "awaiting", key: "scheduled" },
  approved: { tone: "action", key: "processing" },
  paid: { tone: "certified", key: "paid" },
  failed: { tone: "seal", key: "on_hold" },
} as const;

/** A YYYY-MM-DD date moved by whole days (date-only strings, so no time zone applies). */
function shiftDate(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** "Dec 8" from YYYY-MM-DD. */
function useDay(): (date: string) => string {
  const format = new Intl.DateTimeFormat(localeTag(useLocale()), {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
  });
  return (date) => format.format(new Date(`${date}T00:00:00Z`));
}

/** Only the last four digits of an account number ever reach the screen. */
function maskAccount(number: string): string {
  return `•••• ${number.slice(-4)}`;
}

/**
 * Admin canvas "Payouts": money due this week, released today, on hold and the next batch; every
 * payout across weeks with payee, period, amount, method and status; a drawer with the breakdown;
 * create = settle a finished week, edit = mark paid with the transfer reference, delete = put on
 * hold (the money goes back to the payee's balance for next week). Paid payouts never change.
 */
export function PayoutsRecords(): JSX.Element {
  const t = useTranslations("ConsolePayouts");
  const tRecords = useTranslations("Records");
  const count = useCount();
  const day = useDay();
  const queryClient = useQueryClient();
  const { toast, show } = useToast();
  const can = useConsoleCan();

  const [tab, setTab] = useState<ConsolePayoutTab>("all");
  const [q, setQ] = useState("");
  const [party, setParty] = useState("");
  const [method, setMethod] = useState("");
  const [page, setPage] = useState(1);
  const params = { tab, q, party, method, page };
  const list = useRecords<Page>("payouts", params, tRecords("failed"));

  const [viewing, setViewing] = useState<Row | null>(null);
  const [paying, setPaying] = useState<Row | null>(null);
  const [holding, setHolding] = useState<Row | null>(null);
  const [settling, setSettling] = useState(false);
  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["console-records", "payouts"] });
    void queryClient.invalidateQueries({ queryKey: ["console-records", "sales"] });
  }, [queryClient]);
  const filter = (apply: () => void) => {
    apply();
    setPage(1);
  };
  const statusPill = (row: Row): JSX.Element => {
    const status = STATUS[row.status];
    return <StatusPill tone={status.tone} label={t(`status.${status.key}`)} />;
  };
  const methodLabel = (row: Row): string =>
    row.account ? t(`methods.${row.account.method}`) : t("noAccount");
  const period = (row: Row): string =>
    t("period", { start: day(row.periodStart), end: day(row.periodEnd) });

  const data = list.data;
  const stats = data?.stats;
  const columns: Column<Row>[] = [
    {
      key: "payout",
      header: t("columns.payout"),
      cell: (row) => <span className="font-mono font-semibold whitespace-nowrap">{row.code}</span>,
    },
    { key: "payee", header: t("columns.payee"), cell: (row) => <Payee row={row} /> },
    { key: "period", header: t("columns.period"), card: true, cell: period },
    {
      key: "amount",
      header: t("columns.amount"),
      numeric: true,
      card: true,
      cell: (row) => formatPeso(row.amountCentavos),
    },
    { key: "method", header: t("columns.method"), card: true, cell: methodLabel },
    { key: "status", header: t("columns.status"), cell: statusPill },
  ];

  return (
    <div className="flex flex-col gap-4 lg:gap-6" data-testid="console-payouts">
      {toast}
      <RecordHeader
        title={t("title")}
        lead={t("lead")}
        exportHref={recordsUrl("/api/admin/console/payouts/export", params)}
        createLabel={can("payouts.create") ? t("create") : undefined}
        onCreate={can("payouts.create") ? () => setSettling(true) : undefined}
        extra={
          <Link
            href="/admin/finance/weekly"
            className="rounded-control border-rule bg-sheet text-ink hover:border-rule-strong h-tap min-h-tap lg:h-control lg:min-h-control text-body max-lg:w-tap inline-flex items-center justify-center gap-2 border px-4 font-semibold max-lg:px-0"
          >
            <CalendarRange aria-hidden className="size-[18px]" />
            <span className="max-lg:sr-only">{t("weekly")}</span>
          </Link>
        }
      />
      {stats ? (
        <KpiGrid
          label={t("kpis")}
          items={[
            {
              label: t("kpi.due"),
              value: formatPeso(stats.dueCentavos),
              note: t("kpi.payees", { count: stats.duePayees }),
            },
            {
              label: t("kpi.released"),
              value: formatPeso(stats.releasedTodayCentavos),
              note: t("kpi.payouts", { count: stats.releasedToday }),
              tone: stats.releasedToday > 0 ? "good" : "neutral",
            },
            {
              label: t("kpi.onHold"),
              value: count(stats.onHold),
              note: t("kpi.onHoldNote"),
              tone: stats.onHold > 0 ? "bad" : "neutral",
            },
            {
              label: t("kpi.next"),
              value: day(shiftDate(stats.nextWeek.end, 1)),
              note: t("kpi.nextNote", {
                start: day(stats.nextWeek.start),
                end: day(stats.nextWeek.end),
              }),
            },
          ]}
        />
      ) : null}
      <RecordPanel busy={list.isFetching && !list.isPending}>
        <RecordTabs
          label={t("tabsLabel")}
          current={tab}
          onSelect={(id) => filter(() => setTab(id))}
          tabs={CONSOLE_PAYOUT_TABS.map((id) => ({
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
            label={t("payeeType")}
            value={party}
            onChange={(value) => filter(() => setParty(value))}
            options={[
              { value: "", label: t("anyPayee") },
              { value: "merchant", label: t("parties.merchant") },
              { value: "rider", label: t("parties.rider") },
            ]}
          />
          <FilterSelect
            label={t("columns.method")}
            value={method}
            onChange={(value) => filter(() => setMethod(value))}
            options={[
              { value: "", label: t("anyMethod") },
              { value: "gcash", label: t("methods.gcash") },
              { value: "maya", label: t("methods.maya") },
              { value: "bank", label: t("methods.bank") },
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
              title={(row) => (
                <span className="flex flex-col">
                  <Payee row={row} />
                  <span className="text-label text-ink-muted font-mono">{row.code}</span>
                </span>
              )}
              status={statusPill}
              empty={q || party || method ? t("emptyFiltered") : t(`empty.${tab}`)}
              actions={{
                name: (row) => row.code,
                onView: setViewing,
                onEdit: can("payouts.edit") ? setPaying : undefined,
                onDelete: can("payouts.edit") ? setHolding : undefined,
                deleteLabel: t("hold"),
                can: (_action, row) => row.status === "draft",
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

      <PayoutDrawer
        row={viewing}
        period={period}
        methodLabel={methodLabel}
        statusPill={statusPill}
        onClose={() => setViewing(null)}
        onPay={(row) => {
          setViewing(null);
          setPaying(row);
        }}
      />
      <MarkPaidDialog
        row={paying}
        onClose={() => setPaying(null)}
        onDone={(code) => {
          setPaying(null);
          refresh();
          show(t("paidToast", { code }));
        }}
      />
      <HoldDialog
        row={holding}
        onClose={() => setHolding(null)}
        onDone={(code) => {
          setHolding(null);
          refresh();
          show(t("heldToast", { code }));
        }}
      />
      <SettleDialog
        open={settling}
        lastWeekStart={stats ? shiftDate(stats.nextWeek.start, -7) : ""}
        onClose={() => setSettling(false)}
        onDone={(start) => {
          setSettling(false);
          refresh();
          setTab("scheduled");
          setPage(1);
          show(t("settledToast", { start: day(start), end: day(shiftDate(start, 6)) }));
        }}
      />
    </div>
  );
}

function Payee({ row }: { readonly row: Row }): JSX.Element {
  const t = useTranslations("ConsolePayouts");
  return (
    <span className="flex min-w-0 flex-col">
      <span className="font-semibold">{row.partyName}</span>
      <span className="text-label text-ink-muted">{t(`parties.${row.partyType}`)}</span>
    </span>
  );
}

function PayoutDrawer({
  row,
  period,
  methodLabel,
  statusPill,
  onClose,
  onPay,
}: {
  readonly row: Row | null;
  readonly period: (row: Row) => string;
  readonly methodLabel: (row: Row) => string;
  readonly statusPill: (row: Row) => JSX.Element;
  readonly onClose: () => void;
  readonly onPay: (row: Row) => void;
}): JSX.Element {
  const t = useTranslations("ConsolePayouts");
  const tRecords = useTranslations("Records");
  const stamp = useStamp();
  return (
    <RecordDrawer
      open={row !== null}
      onClose={onClose}
      eyebrow={t("details")}
      title={row?.code ?? ""}
      footer={
        row ? (
          <>
            <Button variant="secondary" className={DESK} onClick={onClose}>
              {tRecords("close")}
            </Button>
            {row.status === "draft" ? (
              <Button className={DESK} onClick={() => onPay(row)}>
                <CheckCircle2 aria-hidden className="size-4" />
                {t("markPaid")}
              </Button>
            ) : null}
          </>
        ) : null
      }
    >
      {row ? (
        <div className="flex flex-col gap-5">
          <DetailGrid
            items={[
              { label: t("columns.payee"), value: row.partyName },
              { label: t("type"), value: t(`parties.${row.partyType}`) },
              { label: t("columns.period"), value: period(row) },
              { label: t("columns.status"), value: statusPill(row) },
              { label: t("earnings"), value: formatPeso(row.earningsCentavos) },
              {
                label: t("cashNetted"),
                value: row.cashNettedCentavos > 0 ? `−${formatPeso(row.cashNettedCentavos)}` : "—",
              },
              { label: t("columns.amount"), value: formatPeso(row.amountCentavos) },
              { label: t("columns.method"), value: methodLabel(row) },
              ...(row.account
                ? [
                    { label: t("accountName"), value: row.account.accountName },
                    {
                      label: t("accountNumber"),
                      value: (
                        <span className="font-mono">{maskAccount(row.account.accountNumber)}</span>
                      ),
                    },
                  ]
                : []),
              ...(row.reference ? [{ label: t("reference"), value: row.reference }] : []),
              ...(row.paidAt ? [{ label: t("paidAt"), value: stamp(row.paidAt) }] : []),
            ]}
          />
          {row.failureReason ? (
            <p className="bg-seal-wash text-seal rounded-card text-record p-3">
              {t("holdReason", { reason: row.failureReason })}
            </p>
          ) : null}
          <Link
            href={`/admin/finance/weekly?week=${row.periodStart}`}
            className="text-link text-record self-start font-semibold underline-offset-4 hover:underline"
          >
            {t("openWeek")}
          </Link>
        </div>
      ) : null}
    </RecordDrawer>
  );
}

function MarkPaidDialog({
  row,
  onClose,
  onDone,
}: {
  readonly row: Row | null;
  readonly onClose: () => void;
  readonly onDone: (code: string) => void;
}): JSX.Element {
  const t = useTranslations("ConsolePayouts");
  const tRecords = useTranslations("Records");
  const id = useId();
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = () => {
    setReference("");
    setError(null);
    onClose();
  };
  return (
    <FormDialog
      open={row !== null}
      onClose={close}
      title={row ? t("payTitle", { code: row.code }) : ""}
      submitLabel={t("markPaid")}
      busyLabel={tRecords("saving")}
      busy={busy}
      error={error}
      onSubmit={() => {
        if (!row) return;
        setBusy(true);
        setError(null);
        void requestJson<unknown>(
          "POST",
          `/api/admin/finance/payouts/${row.id}/paid`,
          { reference: reference.trim() },
          tRecords("failed"),
        ).then((result) => {
          setBusy(false);
          if (result.ok) {
            const code = row.code;
            close();
            onDone(code);
          } else setError(result.message);
        });
      }}
    >
      {row ? (
        <p className="text-record text-ink-muted">
          {t("payHint", { amount: formatPeso(row.amountCentavos), name: row.partyName })}
        </p>
      ) : null}
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className="text-record text-ink font-medium">
          {t("reference")}
        </label>
        <input
          id={id}
          value={reference}
          maxLength={100}
          autoComplete="off"
          onChange={(e) => setReference(e.target.value)}
          className={`${INPUT} font-mono`}
        />
      </div>
    </FormDialog>
  );
}

function HoldDialog({
  row,
  onClose,
  onDone,
}: {
  readonly row: Row | null;
  readonly onClose: () => void;
  readonly onDone: (code: string) => void;
}): JSX.Element {
  const t = useTranslations("ConsolePayouts");
  const tRecords = useTranslations("Records");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const code = row?.code ?? "";
  return (
    <ConfirmDialog
      open={row !== null}
      onClose={() => {
        setError(null);
        onClose();
      }}
      title={t("holdTitle", { code })}
      body={t("holdBody")}
      confirmLabel={t("hold")}
      busyLabel={tRecords("saving")}
      busy={busy}
      error={error}
      reason={{ label: t("holdReasonLabel") }}
      onConfirm={(reason) => {
        if (!row) return;
        setBusy(true);
        setError(null);
        void requestJson<unknown>(
          "POST",
          `/api/admin/finance/payouts/${row.id}/failed`,
          { reason },
          tRecords("failed"),
        ).then((result) => {
          setBusy(false);
          if (result.ok) onDone(code);
          else setError(result.message);
        });
      }}
    />
  );
}

function SettleDialog({
  open,
  lastWeekStart,
  onClose,
  onDone,
}: {
  readonly open: boolean;
  readonly lastWeekStart: string;
  readonly onClose: () => void;
  readonly onDone: (start: string) => void;
}): JSX.Element {
  const t = useTranslations("ConsolePayouts");
  const tRecords = useTranslations("Records");
  const day = useDay();
  const id = useId();
  const [week, setWeek] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const start = week || lastWeekStart;
  const close = () => {
    setWeek("");
    setError(null);
    onClose();
  };
  return (
    <FormDialog
      open={open}
      onClose={close}
      title={t("settleTitle")}
      submitLabel={t("settle")}
      busyLabel={tRecords("saving")}
      busy={busy}
      error={error}
      onSubmit={() => {
        setBusy(true);
        setError(null);
        void requestJson<unknown>(
          "POST",
          "/api/admin/finance/settle",
          { week: start },
          tRecords("failed"),
        ).then((result) => {
          setBusy(false);
          if (result.ok) {
            close();
            onDone(start);
          } else setError(result.message);
        });
      }}
    >
      <p className="text-record text-ink-muted">{t("settleHint")}</p>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className="text-record text-ink font-medium">
          {t("weekStart")}
        </label>
        <input
          id={id}
          type="date"
          step={7}
          value={start}
          onChange={(e) => setWeek(e.target.value)}
          className={INPUT}
        />
        {start ? (
          <p className="text-label text-ink-muted">
            {t("period", { start: day(start), end: day(shiftDate(start, 6)) })}
          </p>
        ) : null}
      </div>
    </FormDialog>
  );
}
