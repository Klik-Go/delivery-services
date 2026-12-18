"use client";

import {
  formatPeso,
  type ConsoleOrderRow,
  type ConsoleOrderStats,
  type LiveMap,
  type OpsOrderDetail,
  type RecordPage,
} from "@klikgo/core";
import { CONSOLE_ORDER_TABS, PAYMENT_METHODS, type ConsoleOrderTab } from "@klikgo/types";
import { Button } from "@klikgo/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Map as MapIcon, Pencil } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useId, useState, type JSX } from "react";
import { manilaTime, type Wire } from "@/components/admin/wire";
import { fetchData, requestJson } from "@/lib/post-json";
import { ManualOrderDialog } from "./manual-order-dialog";
import {
  ConfirmDialog,
  DetailGrid,
  FormDialog,
  RecordDrawer,
  useToast,
} from "./records/record-dialogs";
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
  SelectInput,
  StageStrip,
  Toolbar,
  useCount,
  useStamp,
  type Column,
} from "./records/record-kit";
import { OrderStatusPill, useMethodLabel } from "./records/labels";
import { recordsUrl, useRecords } from "./records/records-query";
import { useConsoleCan } from "./console-access";

type Page = Wire<RecordPage<ConsoleOrderRow, ConsoleOrderTab, ConsoleOrderStats>>;
type Row = Page["rows"][number];
type Detail = Wire<OpsOrderDetail>;

const ASSIGNABLE = new Set(["accepted", "preparing", "ready"]);
const CANCELLABLE = new Set(["placed", "accepted", "preparing", "ready"]);
/** The average delivery the console aims for (the canvas's "Target is 30 min"). */
const TARGET_MINUTES = 30;

export interface ZoneOption {
  readonly id: string;
  readonly name: string;
}

/**
 * Admin canvas "Orders" (desktop and phone): KPIs, the stage strip, tabs with counts, search,
 * area and payment filters, the table or cards, a details drawer, edit (reassign the rider and
 * leave a note), cancel with a reason (the canvas's delete) and a manual phone order.
 */
export function OrdersRecords({ zones }: { readonly zones: readonly ZoneOption[] }): JSX.Element {
  const t = useTranslations("ConsoleOrders");
  const tRecords = useTranslations("Records");
  const count = useCount();
  const stamp = useStamp();
  const method = useMethodLabel();
  const locale = useLocale();
  const can = useConsoleCan();
  const queryClient = useQueryClient();
  const { toast, show } = useToast();

  const [tab, setTab] = useState<ConsoleOrderTab>("all");
  const [q, setQ] = useState("");
  const [zoneId, setZoneId] = useState("");
  const [payment, setPayment] = useState("");
  const [page, setPage] = useState(1);
  const params = { tab, q, zoneId, method: payment, page };
  const list = useRecords<Page>("orders", params, tRecords("failed"));

  const [viewing, setViewing] = useState<Row | null>(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const [cancelling, setCancelling] = useState<Row | null>(null);
  const [creating, setCreating] = useState(false);

  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["console-records", "orders"] });
  }, [queryClient]);
  const filter = (apply: () => void) => {
    apply();
    setPage(1);
  };

  const data = list.data;
  const stats = data?.stats;
  const columns: Column<Row>[] = [
    {
      key: "order",
      header: t("columns.order"),
      cell: (row) => <OrderCode row={row} />,
    },
    {
      key: "customer",
      header: t("columns.customer"),
      card: true,
      cell: (row) => (
        <span className="flex flex-col">
          <span className="font-semibold">{row.customerName ?? t("unknownCustomer")}</span>
          <span className="text-label text-ink-muted">
            {row.scheduledFor
              ? t("scheduledFor", { time: stamp(row.scheduledFor) })
              : t("placedAt", { time: manilaTime(row.placedAt, locale) })}
          </span>
        </span>
      ),
    },
    {
      key: "merchant",
      header: t("columns.merchant"),
      card: true,
      cell: (row) => (
        <span className="flex flex-col">
          <span className="font-semibold">{row.merchantName}</span>
          <span className="text-label text-ink-muted">{row.zoneName}</span>
        </span>
      ),
    },
    {
      key: "rider",
      header: t("columns.rider"),
      card: true,
      cell: (row) => row.riderName ?? <span className="text-ink-muted">{t("noRider")}</span>,
    },
    {
      key: "total",
      header: t("columns.total"),
      numeric: true,
      card: true,
      cell: (row) => (
        <span className="font-mono whitespace-nowrap">{formatPeso(row.totalCentavos)}</span>
      ),
    },
    {
      key: "status",
      header: t("columns.status"),
      cell: (row) => <OrderStatusPill status={row.status} hasRider={row.riderName !== null} />,
    },
  ];
  return (
    <div className="flex flex-col gap-4 lg:gap-6" data-testid="console-orders">
      {toast}
      <RecordHeader
        title={t("title")}
        lead={t("lead")}
        exportHref={recordsUrl("/api/admin/console/orders/export", params)}
        createLabel={can("orders.create") ? t("create") : undefined}
        onCreate={can("orders.create") ? () => setCreating(true) : undefined}
        extra={
          <Link
            href="/admin/orders/live"
            className="rounded-control border-rule bg-sheet text-ink hover:border-rule-strong h-tap min-h-tap lg:h-control lg:min-h-control text-body max-lg:w-tap inline-flex items-center justify-center gap-2 border px-4 font-semibold max-lg:px-0"
          >
            <MapIcon aria-hidden className="size-[18px]" />
            <span className="max-lg:sr-only">{t("liveBoard")}</span>
          </Link>
        }
      />
      {stats ? (
        <>
          <KpiGrid
            label={t("kpis")}
            items={[
              {
                label: t("kpi.live"),
                value: count(stats.live),
                note: t("kpi.lastHour", { count: stats.placedLastHour }),
                tone: stats.placedLastHour > 0 ? "good" : "neutral",
              },
              {
                label: t("kpi.delivery"),
                value:
                  stats.avgDeliveryMinutes === null
                    ? "—"
                    : t("minutes", { count: stats.avgDeliveryMinutes }),
                note: t("kpi.target", { count: TARGET_MINUTES }),
                tone:
                  stats.avgDeliveryMinutes === null
                    ? "neutral"
                    : stats.avgDeliveryMinutes > TARGET_MINUTES
                      ? "bad"
                      : "good",
              },
              {
                label: t("kpi.unassigned"),
                value: count(stats.unassigned),
                note:
                  stats.longestUnassignedMinutes === null
                    ? t("kpi.noneWaiting")
                    : t("kpi.longest", { count: stats.longestUnassignedMinutes }),
                tone: stats.unassigned > 0 ? "bad" : "good",
              },
              {
                label: t("kpi.cancelled"),
                value: count(stats.cancelledToday),
                note:
                  stats.ordersToday === 0
                    ? t("kpi.noOrdersToday")
                    : t("kpi.share", {
                        share: new Intl.NumberFormat(locale === "fil" ? "fil-PH" : "en-PH", {
                          style: "percent",
                          maximumFractionDigits: 1,
                        }).format(stats.cancelledToday / stats.ordersToday),
                      }),
                tone: stats.cancelledToday > 0 ? "bad" : "neutral",
              },
            ]}
          />
          <StageStrip
            label={t("stages.label")}
            items={[
              { label: t("stages.placed"), value: stats.stages.placed, dot: "bg-chart-sky" },
              { label: t("stages.preparing"), value: stats.stages.preparing, dot: "bg-aura" },
              {
                label: t("stages.findingRider"),
                value: stats.stages.findingRider,
                dot: "bg-awaiting",
              },
              { label: t("stages.ready"), value: stats.stages.ready, dot: "bg-chart-purple" },
              { label: t("stages.onTheWay"), value: stats.stages.onTheWay, dot: "bg-action" },
              {
                label: t("stages.delivered"),
                value: stats.stages.deliveredToday,
                dot: "bg-certified",
              },
            ]}
          />
        </>
      ) : null}
      <RecordPanel busy={list.isFetching && !list.isPending}>
        <RecordTabs
          label={t("tabsLabel")}
          current={tab}
          onSelect={(id) => filter(() => setTab(id))}
          tabs={CONSOLE_ORDER_TABS.map((id) => ({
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
            label={t("payment")}
            value={payment}
            onChange={(value) => filter(() => setPayment(value))}
            options={[
              { value: "", label: t("anyPayment") },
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
              rowKey={(row) => row.id}
              title={(row) => <OrderCode row={row} />}
              status={(row) => (
                <OrderStatusPill status={row.status} hasRider={row.riderName !== null} />
              )}
              empty={q || zoneId || payment ? t("emptyFiltered") : t(`empty.${tab}`)}
              actions={{
                name: (row) => row.code,
                onView: setViewing,
                onEdit: can("orders.edit") ? setEditing : undefined,
                onDelete: can("orders.delete") ? setCancelling : undefined,
                deleteLabel: t("cancel"),
                can: (action, row) =>
                  action === "delete"
                    ? CANCELLABLE.has(row.status)
                    : ASSIGNABLE.has(row.status) || CANCELLABLE.has(row.status),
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

      <OrderDrawer
        row={viewing}
        onClose={() => setViewing(null)}
        onEdit={(row) => {
          setViewing(null);
          setEditing(row);
        }}
      />
      <EditOrderDialog
        row={editing}
        onClose={() => setEditing(null)}
        onSaved={(row) => {
          setEditing(null);
          refresh();
          show(t("saved", { code: row.code }));
        }}
      />
      <CancelOrderDialog
        row={cancelling}
        onClose={() => setCancelling(null)}
        onDone={(row) => {
          setCancelling(null);
          refresh();
          show(t("cancelled", { code: row.code }));
        }}
      />
      <ManualOrderDialog
        open={creating}
        onClose={() => setCreating(false)}
        onPlaced={(code) => {
          setCreating(false);
          refresh();
          show(t("placed", { code }));
        }}
      />
    </div>
  );
}

function OrderCode({ row }: { readonly row: Row }): JSX.Element {
  return (
    <span className="text-aura-strong font-mono font-semibold whitespace-nowrap">{row.code}</span>
  );
}

function OrderDrawer({
  row,
  onClose,
  onEdit,
}: {
  readonly row: Row | null;
  readonly onClose: () => void;
  readonly onEdit: (row: Row) => void;
}): JSX.Element {
  const t = useTranslations("ConsoleOrders");
  const tRecords = useTranslations("Records");
  const tStatus = useTranslations("Overview.status");
  const tPay = useTranslations("Customer.order.paymentStatus");
  const method = useMethodLabel();
  const locale = useLocale();
  const detail = useQuery({
    queryKey: ["ops-order", row?.id],
    queryFn: () => fetchData<Detail>(`/api/admin/orders/${row?.id ?? ""}`, tRecords("failed")),
    enabled: row !== null,
  });
  const editable = row !== null && (ASSIGNABLE.has(row.status) || CANCELLABLE.has(row.status));
  return (
    <RecordDrawer
      open={row !== null}
      onClose={onClose}
      eyebrow={t("details")}
      title={row?.code ?? ""}
      footer={
        row ? (
          <>
            <Button variant="secondary" className="lg:h-control lg:min-h-control" onClick={onClose}>
              {tRecords("close")}
            </Button>
            {editable ? (
              <Button className="lg:h-control lg:min-h-control" onClick={() => onEdit(row)}>
                <Pencil aria-hidden className="size-4" />
                {t("edit")}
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
              { label: t("columns.customer"), value: row.customerName ?? t("unknownCustomer") },
              { label: t("columns.merchant"), value: row.merchantName },
              { label: t("columns.rider"), value: row.riderName ?? t("noRider") },
              {
                label: t("columns.status"),
                value: <OrderStatusPill status={row.status} hasRider={row.riderName !== null} />,
              },
              { label: t("columns.total"), value: formatPeso(row.totalCentavos) },
              {
                label: t("payment"),
                value: `${method(row.paymentMethod)} · ${tPay(row.paymentStatus)}`,
              },
              { label: t("area"), value: row.zoneName },
              { label: t("address"), value: row.address ?? "—", wide: true },
            ]}
          />
          <section aria-labelledby="order-activity" className="flex flex-col gap-3">
            <h3 id="order-activity" className="font-heading text-body text-ink font-bold">
              {t("activity")}
            </h3>
            {detail.isPending ? (
              <p role="status" className="text-record text-ink-muted">
                {tRecords("loading")}
              </p>
            ) : detail.isError ? (
              <p role="alert" className="text-record text-seal">
                {detail.error.message}
              </p>
            ) : (
              <ol className="flex flex-col gap-3">
                {detail.data.history.map((entry) => (
                  <li key={`${entry.at}-${entry.to}`} className="flex gap-3">
                    <span aria-hidden className="bg-aura mt-1.5 size-2 shrink-0 rounded-full" />
                    <span className="flex flex-col">
                      <span className="text-record text-ink">{tStatus(entry.to)}</span>
                      <span className="text-label text-ink-muted">
                        {manilaTime(entry.at, locale)}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
            )}
            {detail.data && detail.data.notes.length > 0 ? (
              <ul className="flex flex-col gap-2">
                {detail.data.notes.map((note) => (
                  <li key={note.id} className="rounded-control bg-sheet-alt text-record p-3">
                    <p className="text-ink">{note.body}</p>
                    <p className="text-label text-ink-muted">
                      {note.authorName ?? note.authorRole} · {manilaTime(note.at, locale)}
                    </p>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
          <Link
            href={`/admin/orders/${row.id}`}
            className="text-body text-link inline-flex items-center gap-1 self-start font-semibold hover:underline"
          >
            {t("openFull")}
            <ExternalLink aria-hidden className="size-4" />
          </Link>
        </div>
      ) : null}
    </RecordDrawer>
  );
}

/**
 * The canvas's "Edit order". Prices, items and the address are fixed when the order is placed,
 * so the console edits what operations can change: the rider (with a reason) and a note.
 */
function EditOrderDialog({
  row,
  onClose,
  onSaved,
}: {
  readonly row: Row | null;
  readonly onClose: () => void;
  readonly onSaved: (row: Row) => void;
}): JSX.Element {
  const t = useTranslations("ConsoleOrders");
  const tRecords = useTranslations("Records");
  const riderId = useId();
  const reasonId = useId();
  const noteId = useId();
  const [rider, setRider] = useState("");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canAssign = row !== null && ASSIGNABLE.has(row.status);
  const riders = useQuery({
    queryKey: ["ops-live", "riders"],
    queryFn: () => fetchData<Wire<LiveMap>>("/api/admin/live", tRecords("failed")),
    enabled: canAssign,
  });
  const choices = (riders.data?.riders ?? []).filter(
    (r) => r.zoneId === row?.zoneId && r.status === "active",
  );
  const close = () => {
    setRider("");
    setReason("");
    setNote("");
    setError(null);
    onClose();
  };
  const save = async () => {
    if (!row) return;
    if (!rider && !note.trim()) {
      setError(t("nothingToSave"));
      return;
    }
    setBusy(true);
    setError(null);
    if (rider) {
      const assigned = await requestJson<unknown>(
        "POST",
        `/api/admin/orders/${row.id}/assign`,
        { riderId: rider, reason },
        tRecords("failed"),
      );
      if (!assigned.ok) {
        setBusy(false);
        setError(assigned.message);
        return;
      }
    }
    if (note.trim()) {
      const noted = await requestJson<unknown>(
        "POST",
        `/api/admin/orders/${row.id}/notes`,
        { body: note.trim() },
        tRecords("failed"),
      );
      if (!noted.ok) {
        setBusy(false);
        setError(noted.message);
        return;
      }
    }
    setBusy(false);
    const saved = row;
    close();
    onSaved(saved);
  };
  return (
    <FormDialog
      open={row !== null}
      onClose={close}
      title={row ? t("editTitle", { code: row.code }) : ""}
      submitLabel={t("save")}
      busyLabel={tRecords("saving")}
      busy={busy}
      error={error}
      onSubmit={() => void save()}
    >
      <p className="text-record text-ink-muted">{t("editHint")}</p>
      {canAssign ? (
        <>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={riderId} className="text-record text-ink font-medium">
              {t("columns.rider")}
            </label>
            <SelectInput id={riderId} value={rider} onChange={(e) => setRider(e.target.value)}>
              <option value="">{row?.riderName ?? t("noRider")}</option>
              {choices.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name ?? r.id.slice(0, 8)} ·{" "}
                  {r.activeOrderId
                    ? t("riderBusy")
                    : r.isOnline
                      ? t("riderOnline")
                      : t("riderOffline")}
                </option>
              ))}
            </SelectInput>
          </div>
          {rider ? (
            <div className="flex flex-col gap-1.5">
              <label htmlFor={reasonId} className="text-record text-ink font-medium">
                {t("reassignReason")}
              </label>
              <input
                id={reasonId}
                value={reason}
                maxLength={300}
                onChange={(e) => setReason(e.target.value)}
                className="rounded-control border-rule-strong bg-sheet text-body text-ink h-tap lg:h-control w-full border px-3"
              />
            </div>
          ) : null}
        </>
      ) : null}
      <div className="flex flex-col gap-1.5">
        <label htmlFor={noteId} className="text-record text-ink font-medium">
          {t("note")}
        </label>
        <textarea
          id={noteId}
          value={note}
          maxLength={1000}
          rows={3}
          onChange={(e) => setNote(e.target.value)}
          className="rounded-control border-rule-strong bg-sheet text-body text-ink w-full border px-3 py-2"
        />
      </div>
    </FormDialog>
  );
}

function CancelOrderDialog({
  row,
  onClose,
  onDone,
}: {
  readonly row: Row | null;
  readonly onClose: () => void;
  readonly onDone: (row: Row) => void;
}): JSX.Element {
  const t = useTranslations("ConsoleOrders");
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
      title={row ? t("cancelTitle", { code: row.code }) : ""}
      body={t("cancelBody")}
      confirmLabel={t("cancelConfirm")}
      busyLabel={tRecords("saving")}
      busy={busy}
      error={error}
      reason={{ label: t("cancelReason") }}
      onConfirm={(reason) => {
        if (!row) return;
        setBusy(true);
        setError(null);
        void requestJson<unknown>(
          "POST",
          `/api/admin/orders/${row.id}/cancel`,
          { reason },
          tRecords("failed"),
        ).then((result) => {
          setBusy(false);
          if (result.ok) onDone(row);
          else setError(result.message);
        });
      }}
    />
  );
}
