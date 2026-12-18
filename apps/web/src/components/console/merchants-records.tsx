"use client";

import type {
  ConsoleMerchantRow,
  ConsoleMerchantStatsView,
  OpsMerchant,
  RecordPage,
} from "@klikgo/core";
import {
  CONSOLE_MERCHANT_TABS,
  MERCHANT_CATEGORIES,
  type ConsoleMerchantTab,
  type MerchantCategory,
} from "@klikgo/types";
import { Button } from "@klikgo/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Pencil, RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useId, useState, type JSX, type ReactNode } from "react";
import { ApplicationReview } from "@/components/admin/application-review";
import type { Wire } from "@/components/admin/wire";
import { PinMap } from "@/components/map/pin-map";
import { fetchData, requestJson } from "@/lib/post-json";
import type { ZoneOption } from "./orders-records";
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

type Page = Wire<RecordPage<ConsoleMerchantRow, ConsoleMerchantTab, ConsoleMerchantStatsView>>;
type Row = Page["rows"][number];

/** Where the Add merchant map starts: Ayala Avenue, Makati, the first launch zone. */
const PILOT_CENTRE = { lat: 14.5547, lng: 121.0244 };

const INPUT =
  "rounded-control border-rule-strong bg-sheet text-body text-ink h-tap lg:h-control w-full border px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action";

const percent = (bps: number): string => `${String(Math.round(bps) / 100)}%`;

/** Today in Manila as YYYY-MM-DD: a commission change with no start date starts today. */
function manilaToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
}

/**
 * Admin canvas "Merchants": active stores, applications waiting, commission and prep time; the
 * store list with owner, area, commission, rating and 30-day orders; a drawer with the listing,
 * the commission schedule and (for applications) approve or reject; edit the listing and the
 * commission; add a merchant (entered as a partner application, so review still happens); and
 * suspend in place of delete.
 */
export function MerchantsRecords({
  zones,
  isAdmin,
  initialTab,
}: {
  readonly zones: readonly ZoneOption[];
  readonly isAdmin: boolean;
  readonly initialTab: ConsoleMerchantTab;
}): JSX.Element {
  const t = useTranslations("ConsoleMerchants");
  const tRecords = useTranslations("Records");
  const count = useCount();
  const queryClient = useQueryClient();
  const { toast, show } = useToast();

  const [tab, setTab] = useState<ConsoleMerchantTab>(initialTab);
  const [q, setQ] = useState("");
  const [zoneId, setZoneId] = useState("");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(1);
  const params = { tab, q, zoneId, category, page };
  const list = useRecords<Page>("merchants", params, tRecords("failed"));

  const [viewing, setViewing] = useState<Row | null>(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const [suspending, setSuspending] = useState<Row | null>(null);
  const [creating, setCreating] = useState(false);
  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["console-records", "merchants"] });
    void queryClient.invalidateQueries({ queryKey: ["ops-stores"] });
  }, [queryClient]);
  const filter = (apply: () => void) => {
    apply();
    setPage(1);
  };
  const statusPill = (row: Row): JSX.Element =>
    row.status === "pending" ? (
      <StatusPill tone="awaiting" label={t("status.pending")} />
    ) : row.status === "suspended" ? (
      <StatusPill tone="seal" label={t("status.suspended")} />
    ) : row.isOpen ? (
      <StatusPill tone="certified" label={t("status.active")} />
    ) : (
      <StatusPill tone="muted" label={t("status.closed")} />
    );

  const data = list.data;
  const stats = data?.stats;
  const prepDelta =
    stats && stats.avgPrepMinutes !== null && stats.avgPrepMinutesBefore !== null
      ? Math.round(stats.avgPrepMinutes - stats.avgPrepMinutesBefore)
      : null;
  const columns: Column<Row>[] = [
    { key: "store", header: t("columns.store"), cell: (row) => <StoreName row={row} /> },
    { key: "owner", header: t("columns.owner"), card: true, cell: (row) => row.ownerName ?? "—" },
    {
      key: "area",
      header: t("columns.area"),
      card: true,
      cell: (row) => row.zoneName ?? t("outsideAreas"),
    },
    {
      key: "commission",
      header: t("columns.commission"),
      numeric: true,
      card: true,
      cell: (row) => (row.commissionBps === null ? "—" : percent(row.commissionBps)),
    },
    {
      key: "rating",
      header: t("columns.rating"),
      numeric: true,
      card: true,
      cell: (row) => (row.ratingAvg === null ? "—" : row.ratingAvg.toFixed(1)),
    },
    {
      key: "orders",
      header: t("columns.orders"),
      numeric: true,
      card: true,
      cell: (row) => count(row.orders30d),
    },
    { key: "status", header: t("columns.status"), cell: statusPill },
  ];

  return (
    <div className="flex flex-col gap-4 lg:gap-6" data-testid="console-merchants">
      {toast}
      <RecordHeader
        title={t("title")}
        lead={t("lead")}
        exportHref={recordsUrl("/api/admin/console/merchants/export", params)}
        {...(isAdmin ? { createLabel: t("create"), onCreate: () => setCreating(true) } : {})}
      />
      {stats ? (
        <KpiGrid
          label={t("kpis")}
          items={[
            {
              label: t("kpi.active"),
              value: count(stats.active),
              note: t("kpi.newThisMonth", { count: stats.newThisMonth }),
              tone: stats.newThisMonth > 0 ? "good" : "neutral",
            },
            {
              label: t("kpi.waiting"),
              value: count(stats.pendingApplications),
              note: stats.oldestApplicationAt
                ? t("kpi.oldest", {
                    days: ageInDays(stats.oldestApplicationAt, list.dataUpdatedAt),
                  })
                : t("kpi.noneWaiting"),
              tone: stats.pendingApplications > 0 ? "bad" : "neutral",
            },
            {
              label: t("kpi.commission"),
              value: stats.avgCommissionBps === null ? "—" : percent(stats.avgCommissionBps),
              note:
                stats.minCommissionBps === null || stats.maxCommissionBps === null
                  ? t("kpi.noStores")
                  : t("kpi.range", {
                      low: percent(stats.minCommissionBps),
                      high: percent(stats.maxCommissionBps),
                    }),
            },
            {
              label: t("kpi.prep"),
              value:
                stats.avgPrepMinutes === null
                  ? "—"
                  : t("kpi.minutes", { minutes: Math.round(stats.avgPrepMinutes) }),
              note:
                prepDelta === null
                  ? t("kpi.noPrep")
                  : t("kpi.prepDelta", {
                      delta: prepDelta > 0 ? `+${String(prepDelta)}` : prepDelta,
                    }),
              tone:
                prepDelta === null || prepDelta === 0 ? "neutral" : prepDelta < 0 ? "good" : "bad",
            },
          ]}
        />
      ) : null}
      <RecordPanel busy={list.isFetching && !list.isPending}>
        <RecordTabs
          label={t("tabsLabel")}
          current={tab}
          onSelect={(id) => filter(() => setTab(id))}
          tabs={CONSOLE_MERCHANT_TABS.map((id) => ({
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
              label={t("columns.area")}
              value={zoneId}
              onChange={(value) => filter(() => setZoneId(value))}
              options={[
                { value: "", label: t("allAreas") },
                ...zones.map((zone) => ({ value: zone.id, label: zone.name })),
              ]}
            />
          ) : null}
          <FilterSelect
            label={t("category")}
            value={category}
            onChange={(value) => filter(() => setCategory(value))}
            options={[
              { value: "", label: t("allCategories") },
              ...MERCHANT_CATEGORIES.map((value) => ({
                value,
                label: t(`categories.${value}`),
              })),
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
              title={(row) => <StoreName row={row} />}
              status={statusPill}
              empty={q || zoneId || category ? t("emptyFiltered") : t(`empty.${tab}`)}
              actions={{
                name: (row) => row.name,
                onView: setViewing,
                onEdit: setEditing,
                onDelete: setSuspending,
                deleteLabel: t("suspend"),
                can: (action, row) =>
                  isAdmin && row.kind === "store" && (action === "edit" || row.status === "active"),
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

      <MerchantDrawer
        row={viewing}
        strikeRule={stats ? { count: stats.strikeAlertCount, days: stats.strikeWindowDays } : null}
        isAdmin={isAdmin}
        onClose={() => setViewing(null)}
        onEdit={(row) => {
          setViewing(null);
          setEditing(row);
        }}
        onChanged={refresh}
        statusPill={statusPill}
        onReactivated={(name) => {
          setViewing(null);
          refresh();
          show(t("reactivated", { name }));
        }}
      />
      <EditMerchantDialog
        row={editing}
        onClose={() => setEditing(null)}
        onSaved={(name) => {
          setEditing(null);
          refresh();
          show(t("saved", { name }));
        }}
      />
      <SuspendDialog
        row={suspending}
        onClose={() => setSuspending(null)}
        onDone={(name) => {
          setSuspending(null);
          refresh();
          show(t("suspended", { name }));
        }}
      />
      <AddMerchantDialog
        open={creating}
        onClose={() => setCreating(false)}
        onDone={(name, inArea) => {
          setCreating(false);
          refresh();
          setTab("pending");
          setPage(1);
          show(inArea ? t("added", { name }) : t("addedOutside", { name }));
        }}
      />
    </div>
  );
}

/** Whole days between an ISO time and the moment the list was fetched (never negative). */
function ageInDays(iso: string, fetchedAt: number): number {
  return Math.max(0, Math.floor((fetchedAt - new Date(iso).getTime()) / 86_400_000));
}

function StoreName({ row }: { readonly row: Row }): JSX.Element {
  const t = useTranslations("ConsoleMerchants");
  return (
    <span className="flex min-w-0 flex-col">
      <span className="font-semibold">{row.name}</span>
      <span className="text-label text-ink-muted">
        {t(`categories.${row.category}`)}
        {row.kind === "application" ? ` · ${t("application")}` : ""}
      </span>
    </span>
  );
}

function MerchantDrawer({
  row,
  strikeRule,
  isAdmin,
  onClose,
  onEdit,
  onChanged,
  onReactivated,
  statusPill,
}: {
  readonly row: Row | null;
  /** From Settings: alert at `count` missed orders within `days`. */
  readonly strikeRule: { readonly count: number; readonly days: number } | null;
  readonly isAdmin: boolean;
  readonly onClose: () => void;
  readonly onEdit: (row: Row) => void;
  readonly onChanged: () => void;
  readonly onReactivated: (name: string) => void;
  readonly statusPill: (row: Row) => JSX.Element;
}): JSX.Element {
  const t = useTranslations("ConsoleMerchants");
  const tRecords = useTranslations("Records");
  const stamp = useStamp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isStore = row?.kind === "store";
  // The commission schedule and the suspension reason live on the stores list.
  const stores = useQuery({
    queryKey: ["ops-stores"],
    queryFn: () => fetchData<Wire<OpsMerchant>[]>("/api/admin/stores", tRecords("failed")),
    enabled: isStore,
  });
  const store = isStore ? stores.data?.find((s) => s.id === row.id) : undefined;

  const reactivate = (target: Row) => {
    setBusy(true);
    setError(null);
    void requestJson<unknown>(
      "POST",
      `/api/admin/stores/${target.id}/status`,
      { status: "active" },
      tRecords("failed"),
    ).then((result) => {
      setBusy(false);
      if (result.ok) onReactivated(target.name);
      else setError(result.message);
    });
  };

  let footer: ReactNode = null;
  if (row) {
    footer = (
      <>
        <Button variant="secondary" className={DESK} onClick={onClose}>
          {tRecords("close")}
        </Button>
        {isAdmin && row.kind === "store" && row.status === "suspended" ? (
          <Button
            variant="secondary"
            className={DESK}
            disabled={busy}
            onClick={() => reactivate(row)}
          >
            <RotateCcw aria-hidden className="size-4" />
            {busy ? tRecords("saving") : t("reactivate")}
          </Button>
        ) : null}
        {isAdmin && row.kind === "store" ? (
          <Button className={DESK} onClick={() => onEdit(row)}>
            <Pencil aria-hidden className="size-4" />
            {t("edit")}
          </Button>
        ) : null}
      </>
    );
  }

  return (
    <RecordDrawer
      open={row !== null}
      onClose={() => {
        setError(null);
        onClose();
      }}
      eyebrow={row?.kind === "application" ? t("applicationDetails") : t("details")}
      title={row?.name ?? ""}
      footer={footer}
    >
      {row ? (
        <div className="flex flex-col gap-5">
          <DetailGrid
            items={[
              { label: t("columns.owner"), value: row.ownerName ?? "—" },
              { label: t("columns.status"), value: statusPill(row) },
              { label: t("category"), value: t(`categories.${row.category}`) },
              { label: t("phone"), value: row.phone ?? "—" },
              ...(row.email ? [{ label: t("email"), value: row.email }] : []),
              { label: t("address"), value: row.address ?? "—" },
              { label: t("columns.area"), value: row.zoneName ?? t("outsideAreas") },
              ...(row.kind === "store"
                ? [
                    {
                      label: t("columns.commission"),
                      value: row.commissionBps === null ? "—" : percent(row.commissionBps),
                    },
                    { label: t("columns.orders"), value: row.orders30d },
                    ...(strikeRule
                      ? [
                          {
                            label: t("strikes", { days: strikeRule.days }),
                            value: (
                              <span
                                className={
                                  row.strikes >= strikeRule.count
                                    ? "text-seal font-semibold"
                                    : "text-ink"
                                }
                              >
                                {row.strikes >= strikeRule.count
                                  ? t("strikesOver", { count: row.strikes })
                                  : row.strikes}
                              </span>
                            ),
                          },
                        ]
                      : []),
                    {
                      label: t("columns.rating"),
                      value:
                        row.ratingAvg === null
                          ? "—"
                          : t("ratingValue", {
                              rating: row.ratingAvg.toFixed(1),
                              count: row.ratingCount,
                            }),
                    },
                  ]
                : []),
              {
                label: row.kind === "store" ? t("joined") : t("received"),
                value: stamp(row.createdAt),
              },
            ]}
          />
          {store ? <StoreSchedule store={store} /> : null}
          {row.kind === "store" && row.slug ? (
            <a
              href={`/s/${row.slug}`}
              target="_blank"
              rel="noreferrer"
              className="text-link text-record inline-flex items-center gap-1.5 self-start font-semibold underline-offset-4 hover:underline"
            >
              {t("storePage")}
              <ExternalLink aria-hidden className="size-4" />
            </a>
          ) : null}
          {row.kind === "application" && isAdmin ? (
            <section aria-labelledby="merchant-review" className="flex flex-col gap-3">
              <h3 id="merchant-review" className="font-heading text-body text-ink font-bold">
                {t("review")}
              </h3>
              {row.zoneId === null ? (
                <p className="text-record text-ink-muted">{t("outsideHint")}</p>
              ) : null}
              <ApplicationReview
                key={row.id}
                compact
                onDecided={onChanged}
                application={{
                  id: row.id,
                  businessName: row.name,
                  ownerName: row.ownerName ?? "",
                  phone: row.phone ?? "",
                  email: row.email ?? "",
                  barangay: "",
                  city: "",
                  zoneName: row.zoneName,
                  receivedAt: stamp(row.createdAt),
                }}
              />
            </section>
          ) : null}
          {error ? (
            <p role="alert" className="text-record text-seal">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
    </RecordDrawer>
  );
}

function StoreSchedule({ store }: { readonly store: Wire<OpsMerchant> }): JSX.Element | null {
  const t = useTranslations("ConsoleMerchants");
  const stamp = useStamp();
  const lines = [
    store.nextCommissionBps !== null && store.nextCommissionFrom
      ? t("nextCommission", {
          rate: percent(store.nextCommissionBps),
          date: stamp(store.nextCommissionFrom),
        })
      : null,
    store.foundingCommissionUntil
      ? t("foundingUntil", { date: stamp(store.foundingCommissionUntil) })
      : null,
    store.statusReason ? t("statusReason", { reason: store.statusReason }) : null,
  ].filter((line): line is string => line !== null);
  if (lines.length === 0) return null;
  return (
    <ul className="bg-sheet-alt rounded-card text-record text-ink flex flex-col gap-1.5 p-3">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}

/** A labelled text input for the merchant dialogs. */
function TextRow({
  label,
  value,
  onChange,
  ...input
}: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly type?: string;
  readonly inputMode?: "text" | "tel" | "email" | "decimal";
  readonly maxLength?: number;
  readonly placeholder?: string;
  readonly className?: string;
}): JSX.Element {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-record text-ink font-medium">
        {label}
      </label>
      <input
        id={id}
        value={value}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value)}
        {...input}
        className={`${INPUT} ${input.className ?? ""}`}
      />
    </div>
  );
}

function CategorySelect({
  value,
  onChange,
}: {
  readonly value: MerchantCategory;
  readonly onChange: (value: MerchantCategory) => void;
}): JSX.Element {
  const t = useTranslations("ConsoleMerchants");
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-record text-ink font-medium">
        {t("category")}
      </label>
      <SelectInput
        id={id}
        value={value}
        onChange={(e) => {
          const next = MERCHANT_CATEGORIES.find((c) => c === e.target.value);
          if (next) onChange(next);
        }}
      >
        {MERCHANT_CATEGORIES.map((c) => (
          <option key={c} value={c}>
            {t(`categories.${c}`)}
          </option>
        ))}
      </SelectInput>
    </div>
  );
}

function EditMerchantDialog({
  row,
  onClose,
  onSaved,
}: {
  readonly row: Row | null;
  readonly onClose: () => void;
  readonly onSaved: (name: string) => void;
}): JSX.Element {
  const t = useTranslations("ConsoleMerchants");
  const tRecords = useTranslations("Records");
  const [name, setName] = useState("");
  const [category, setCategory] = useState<MerchantCategory>("food");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [rate, setRate] = useState("");
  const [from, setFrom] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Start from the store being edited each time the dialog opens for one.
  const [seen, setSeen] = useState<Row | null>(null);
  if (row !== seen) {
    setSeen(row);
    setName(row?.name ?? "");
    setCategory(row?.category ?? "food");
    setPhone(row?.phone ?? "");
    setAddress(row?.address ?? "");
    setRate(
      row?.commissionBps === null || row?.commissionBps === undefined
        ? ""
        : String(row.commissionBps / 100),
    );
    setFrom("");
    setReason("");
    setError(null);
  }

  const save = async (target: Row): Promise<void> => {
    const profile = {
      ...(name.trim() !== target.name ? { name: name.trim() } : {}),
      ...(category !== target.category ? { category } : {}),
      ...(phone.trim() !== (target.phone ?? "") && phone.trim() !== ""
        ? { phone: phone.trim() }
        : {}),
      ...(address.trim() !== (target.address ?? "") && address.trim() !== ""
        ? { addressLine: address.trim() }
        : {}),
    };
    const bps = Math.round(Number(rate) * 100);
    const rateChanged = rate.trim() !== "" && bps !== target.commissionBps;
    if (rateChanged && (!Number.isFinite(bps) || bps < 0 || bps > 5000)) {
      setError(t("rateInvalid"));
      return;
    }
    if (Object.keys(profile).length === 0 && !rateChanged) {
      setError(t("nothingChanged"));
      return;
    }
    setBusy(true);
    setError(null);
    if (Object.keys(profile).length > 0) {
      const saved = await requestJson<unknown>(
        "PATCH",
        `/api/admin/stores/${target.id}`,
        { ...profile, reason },
        tRecords("failed"),
      );
      if (!saved.ok) {
        setBusy(false);
        setError(saved.message);
        return;
      }
    }
    if (rateChanged) {
      const scheduled = await requestJson<unknown>(
        "POST",
        `/api/admin/stores/${target.id}/commission`,
        {
          commissionBps: bps,
          effectiveFrom: `${from || manilaToday()}T00:00:00+08:00`,
          reason,
        },
        tRecords("failed"),
      );
      if (!scheduled.ok) {
        setBusy(false);
        setError(scheduled.message);
        return;
      }
    }
    setBusy(false);
    onSaved(name.trim() || target.name);
  };

  return (
    <FormDialog
      open={row !== null}
      onClose={onClose}
      title={row ? t("editTitle", { name: row.name }) : ""}
      submitLabel={t("save")}
      busyLabel={tRecords("saving")}
      busy={busy}
      error={error}
      onSubmit={() => {
        if (row) void save(row);
      }}
    >
      <TextRow label={t("storeName")} value={name} onChange={setName} maxLength={80} />
      <div className="grid gap-3 sm:grid-cols-2">
        <CategorySelect value={category} onChange={setCategory} />
        <TextRow
          label={t("phone")}
          value={phone}
          onChange={setPhone}
          type="tel"
          inputMode="tel"
          placeholder="0917 555 0142"
        />
      </div>
      <TextRow label={t("address")} value={address} onChange={setAddress} maxLength={200} />
      <fieldset className="border-rule rounded-card flex flex-col gap-3 border p-3">
        <legend className="text-record text-ink px-1 font-semibold">{t("commissionLegend")}</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <TextRow
            label={t("rate")}
            value={rate}
            onChange={setRate}
            inputMode="decimal"
            className="font-mono"
          />
          <TextRow label={t("startsOn")} value={from} onChange={setFrom} type="date" />
        </div>
        <p className="text-label text-ink-muted">{t("commissionHint")}</p>
      </fieldset>
      <TextRow label={t("reason")} value={reason} onChange={setReason} maxLength={300} />
    </FormDialog>
  );
}

function SuspendDialog({
  row,
  onClose,
  onDone,
}: {
  readonly row: Row | null;
  readonly onClose: () => void;
  readonly onDone: (name: string) => void;
}): JSX.Element {
  const t = useTranslations("ConsoleMerchants");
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
      title={t("suspendTitle", { name })}
      body={t("suspendBody")}
      confirmLabel={t("suspend")}
      busyLabel={tRecords("saving")}
      busy={busy}
      error={error}
      reason={{ label: t("suspendReason") }}
      onConfirm={(reason) => {
        if (!row) return;
        setBusy(true);
        setError(null);
        void requestJson<unknown>(
          "POST",
          `/api/admin/stores/${row.id}/status`,
          { status: "suspended", reason },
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

const EMPTY_APPLICATION = {
  businessName: "",
  ownerName: "",
  phone: "",
  email: "",
  barangay: "",
  city: "",
  addressLine: "",
};

function AddMerchantDialog({
  open,
  onClose,
  onDone,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onDone: (name: string, inArea: boolean) => void;
}): JSX.Element {
  const t = useTranslations("ConsoleMerchants");
  const tRecords = useTranslations("Records");
  const [form, setForm] = useState(EMPTY_APPLICATION);
  const [category, setCategory] = useState<MerchantCategory>("food");
  const [location, setLocation] = useState(PILOT_CENTRE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (key: keyof typeof EMPTY_APPLICATION) => (value: string) =>
    setForm((current) => ({ ...current, [key]: value }));
  const close = () => {
    setError(null);
    setForm(EMPTY_APPLICATION);
    setLocation(PILOT_CENTRE);
    onClose();
  };
  return (
    <FormDialog
      open={open}
      onClose={close}
      title={t("addTitle")}
      submitLabel={t("add")}
      busyLabel={tRecords("saving")}
      busy={busy}
      error={error}
      onSubmit={() => {
        setBusy(true);
        setError(null);
        const { addressLine, ...rest } = form;
        void requestJson<{ inArea: boolean }>(
          "POST",
          "/api/admin/merchant-applications",
          {
            ...rest,
            ...(addressLine.trim() ? { addressLine: addressLine.trim() } : {}),
            category,
            location,
          },
          tRecords("failed"),
        ).then((result) => {
          setBusy(false);
          if (result.ok) {
            const name = form.businessName;
            close();
            onDone(name, result.data.inArea);
          } else setError(result.message);
        });
      }}
    >
      <p className="text-record text-ink-muted">{t("addHint")}</p>
      <TextRow
        label={t("storeName")}
        value={form.businessName}
        onChange={set("businessName")}
        maxLength={80}
      />
      <CategorySelect value={category} onChange={setCategory} />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextRow
          label={t("columns.owner")}
          value={form.ownerName}
          onChange={set("ownerName")}
          maxLength={80}
        />
        <TextRow
          label={t("phone")}
          value={form.phone}
          onChange={set("phone")}
          type="tel"
          inputMode="tel"
          placeholder="0917 555 0142"
        />
      </div>
      <TextRow
        label={t("ownerEmail")}
        value={form.email}
        onChange={set("email")}
        type="email"
        inputMode="email"
        maxLength={254}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextRow label={t("barangay")} value={form.barangay} onChange={set("barangay")} />
        <TextRow label={t("city")} value={form.city} onChange={set("city")} />
      </div>
      <TextRow
        label={t("street")}
        value={form.addressLine}
        onChange={set("addressLine")}
        maxLength={200}
      />
      <fieldset className="flex flex-col gap-2">
        <legend className="text-record text-ink font-medium">{t("pin")}</legend>
        <p className="text-label text-ink-muted">{t("pinHelp")}</p>
        {open ? <PinMap value={location} onChange={setLocation} label={t("mapLabel")} /> : null}
      </fieldset>
    </FormDialog>
  );
}
