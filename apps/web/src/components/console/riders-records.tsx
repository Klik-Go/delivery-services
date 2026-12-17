"use client";

import type { ConsoleRiderRow, ConsoleRiderStats, RecordPage, RiderReview } from "@klikgo/core";
import {
  CONSOLE_RIDER_TABS,
  VEHICLE_TYPES,
  type ConsoleRiderTab,
  type VehicleType,
} from "@klikgo/types";
import { Button } from "@klikgo/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardCheck, Pencil } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useId, useState, type JSX } from "react";
import { RiderCard } from "@/components/admin/rider-review";
import type { Wire } from "@/components/admin/wire";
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
import { useConsoleCan } from "./console-access";

type Page = Wire<RecordPage<ConsoleRiderRow, ConsoleRiderTab, ConsoleRiderStats>>;
type Row = Page["rows"][number];

const DOC_TONE = {
  verified: "certified",
  pending: "awaiting",
  missing: "seal",
  rejected: "seal",
} as const;

const INPUT =
  "rounded-control border-rule-strong bg-sheet text-body text-ink h-tap lg:h-control w-full border px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action";

/**
 * Admin canvas "Riders": who is online, applications waiting, documents to review and ratings;
 * the fleet list with vehicle, area, rating, today's deliveries and documents; a drawer with the
 * KYC checklist (accept, reject, approve, suspend, reactivate); edit vehicle, plate and area;
 * add a rider (someone who signed in to the rider app); and suspend in place of delete.
 */
export function RidersRecords({ zones }: { readonly zones: readonly ZoneOption[] }): JSX.Element {
  const t = useTranslations("ConsoleRiders");
  const tRecords = useTranslations("Records");
  const count = useCount();
  const queryClient = useQueryClient();
  const { toast, show } = useToast();
  const can = useConsoleCan();

  const [tab, setTab] = useState<ConsoleRiderTab>("all");
  const [q, setQ] = useState("");
  const [zoneId, setZoneId] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [page, setPage] = useState(1);
  const params = { tab, q, zoneId, vehicle, page };
  const list = useRecords<Page>("riders", params, tRecords("failed"));

  const [viewing, setViewing] = useState<Row | null>(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const [suspending, setSuspending] = useState<Row | null>(null);
  const [creating, setCreating] = useState(false);
  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["console-records", "riders"] });
  }, [queryClient]);
  const filter = (apply: () => void) => {
    apply();
    setPage(1);
  };
  const statusPill = (row: Row): JSX.Element =>
    row.status === "suspended" ? (
      <StatusPill tone="seal" label={t("status.suspended")} />
    ) : row.status === "pending_kyc" ? (
      <StatusPill tone="awaiting" label={t("status.pending")} />
    ) : row.onDelivery ? (
      <StatusPill tone="action" label={t("status.onDelivery")} />
    ) : row.isOnline ? (
      <StatusPill tone="certified" label={t("status.online")} />
    ) : (
      <StatusPill tone="muted" label={t("status.offline")} />
    );

  const data = list.data;
  const stats = data?.stats;
  const columns: Column<Row>[] = [
    { key: "rider", header: t("columns.rider"), cell: (row) => <RiderName row={row} /> },
    {
      key: "vehicle",
      header: t("columns.vehicle"),
      card: true,
      cell: (row) => (
        <span className="flex flex-col">
          <span>{t(`vehicles.${row.vehicleType}`)}</span>
          <span className="text-label text-ink-muted font-mono whitespace-nowrap">
            {row.plateNo ?? t("noPlate")}
          </span>
        </span>
      ),
    },
    { key: "area", header: t("columns.area"), card: true, cell: (row) => row.zoneName },
    {
      key: "rating",
      header: t("columns.rating"),
      numeric: true,
      card: true,
      cell: (row) => (row.ratingCount > 0 ? row.ratingAvg.toFixed(1) : "—"),
    },
    {
      key: "today",
      header: t("columns.today"),
      numeric: true,
      card: true,
      cell: (row) => count(row.deliveriesToday),
    },
    {
      key: "documents",
      header: t("columns.documents"),
      cell: (row) => (
        <StatusPill tone={DOC_TONE[row.documents]} label={t(`documents.${row.documents}`)} />
      ),
    },
    { key: "status", header: t("columns.status"), cell: statusPill },
  ];

  return (
    <div className="flex flex-col gap-4 lg:gap-6" data-testid="console-riders">
      {toast}
      <RecordHeader
        title={t("title")}
        lead={t("lead")}
        exportHref={recordsUrl("/api/admin/console/riders/export", params)}
        createLabel={can("riders.create") ? t("create") : undefined}
        onCreate={can("riders.create") ? () => setCreating(true) : undefined}
        extra={
          <Link
            href="/admin/riders/review"
            className="rounded-control border-rule bg-sheet text-ink hover:border-rule-strong h-tap min-h-tap lg:h-control lg:min-h-control text-body max-lg:w-tap inline-flex items-center justify-center gap-2 border px-4 font-semibold max-lg:px-0"
          >
            <ClipboardCheck aria-hidden className="size-[18px]" />
            <span className="max-lg:sr-only">{t("reviewQueue")}</span>
          </Link>
        }
      />
      {stats ? (
        <KpiGrid
          label={t("kpis")}
          items={[
            {
              label: t("kpi.online"),
              value: count(stats.online),
              note:
                stats.active > 0
                  ? t("kpi.ofActive", { share: Math.round((stats.online / stats.active) * 100) })
                  : t("kpi.noActive"),
            },
            {
              label: t("kpi.pending"),
              value: count(stats.pending),
              note: t("kpi.overTwoDays", { count: stats.pendingOverTwoDays }),
              tone: stats.pendingOverTwoDays > 0 ? "bad" : "neutral",
            },
            {
              label: t("kpi.documents"),
              value: count(stats.documentsToReview),
              note: t("kpi.documentsNote"),
              tone: stats.documentsToReview > 0 ? "bad" : "good",
            },
            {
              label: t("kpi.rating"),
              value: stats.avgRating === null ? "—" : stats.avgRating.toFixed(1),
              note: t("kpi.ratings", { count: count(stats.ratings) }),
            },
          ]}
        />
      ) : null}
      <RecordPanel busy={list.isFetching && !list.isPending}>
        <RecordTabs
          label={t("tabsLabel")}
          current={tab}
          onSelect={(id) => filter(() => setTab(id))}
          tabs={CONSOLE_RIDER_TABS.map((id) => ({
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
            label={t("columns.vehicle")}
            value={vehicle}
            onChange={(value) => filter(() => setVehicle(value))}
            options={[
              { value: "", label: t("anyVehicle") },
              ...VEHICLE_TYPES.map((value) => ({ value, label: t(`vehicles.${value}`) })),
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
              title={(row) => <RiderName row={row} />}
              status={statusPill}
              empty={q || zoneId || vehicle ? t("emptyFiltered") : t(`empty.${tab}`)}
              actions={{
                name: (row) => row.name ?? t("unnamed"),
                onView: setViewing,
                onEdit: can("riders.edit") ? setEditing : undefined,
                onDelete: can("riders.delete") ? setSuspending : undefined,
                deleteLabel: t("suspend"),
                can: (action, row) => action === "edit" || row.status === "active",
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

      <RiderDrawer
        row={viewing}
        onClose={() => setViewing(null)}
        onEdit={(row) => {
          setViewing(null);
          setEditing(row);
        }}
        onChanged={refresh}
        statusPill={statusPill}
      />
      <EditRiderDialog
        row={editing}
        zones={zones}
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
      <AddRiderDialog
        open={creating}
        zones={zones}
        onClose={() => setCreating(false)}
        onDone={(name) => {
          setCreating(false);
          refresh();
          show(t("added", { name }));
        }}
      />
    </div>
  );
}

function initials(name: string | null): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? [parts[0], parts.at(-1)] : [parts[0]])
    .map((part) => part?.charAt(0) ?? "")
    .join("")
    .toUpperCase();
}

function RiderName({ row }: { readonly row: Row }): JSX.Element {
  const t = useTranslations("ConsoleRiders");
  return (
    <span className="flex items-center gap-3">
      <span
        aria-hidden
        className="bg-aura-wash text-aura-strong text-label inline-flex size-9 shrink-0 items-center justify-center rounded-full font-bold"
      >
        {initials(row.name) || "R"}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="font-semibold">{row.name ?? t("unnamed")}</span>
        <span className="text-label text-ink-muted font-mono">{row.phone ?? ""}</span>
      </span>
    </span>
  );
}

function RiderDrawer({
  row,
  onClose,
  onEdit,
  onChanged,
  statusPill,
}: {
  readonly row: Row | null;
  readonly onClose: () => void;
  readonly onEdit: (row: Row) => void;
  readonly onChanged: () => void;
  readonly statusPill: (row: Row) => JSX.Element;
}): JSX.Element {
  const t = useTranslations("ConsoleRiders");
  const tRecords = useTranslations("Records");
  const stamp = useStamp();
  const queryClient = useQueryClient();
  const review = useQuery({
    queryKey: ["ops-rider", row?.id],
    queryFn: () =>
      fetchData<Wire<RiderReview>>(`/api/admin/riders/${row?.id ?? ""}`, tRecords("failed")),
    enabled: row !== null,
  });
  return (
    <RecordDrawer
      open={row !== null}
      onClose={onClose}
      eyebrow={t("details")}
      title={row?.name ?? t("unnamed")}
      footer={
        row ? (
          <>
            <Button variant="secondary" className={DESK} onClick={onClose}>
              {tRecords("close")}
            </Button>
            <Button className={DESK} onClick={() => onEdit(row)}>
              <Pencil aria-hidden className="size-4" />
              {t("edit")}
            </Button>
          </>
        ) : null
      }
    >
      {row ? (
        <div className="flex flex-col gap-5">
          <DetailGrid
            items={[
              { label: t("mobile"), value: row.phone ?? "—" },
              { label: t("columns.status"), value: statusPill(row) },
              { label: t("columns.vehicle"), value: t(`vehicles.${row.vehicleType}`) },
              { label: t("plate"), value: row.plateNo ?? t("noPlate") },
              { label: t("homeArea"), value: row.zoneName },
              {
                label: t("columns.rating"),
                value:
                  row.ratingCount > 0
                    ? t("ratingValue", { rating: row.ratingAvg.toFixed(1), count: row.ratingCount })
                    : "—",
              },
              { label: t("deliveriesToday"), value: row.deliveriesToday },
              { label: t("applied"), value: stamp(row.appliedAt) },
            ]}
          />
          <section aria-labelledby="rider-kyc" className="flex flex-col gap-3">
            <h3 id="rider-kyc" className="font-heading text-body text-ink font-bold">
              {t("kyc")}
            </h3>
            {review.isPending ? (
              <p role="status" className="text-record text-ink-muted">
                {tRecords("loading")}
              </p>
            ) : review.isError ? (
              <p role="alert" className="text-record text-seal">
                {review.error.message}
              </p>
            ) : (
              <ul>
                <RiderCard
                  rider={review.data}
                  onChanged={() => {
                    void queryClient.invalidateQueries({ queryKey: ["ops-rider", row.id] });
                    onChanged();
                  }}
                />
              </ul>
            )}
          </section>
        </div>
      ) : null}
    </RecordDrawer>
  );
}

function EditRiderDialog({
  row,
  zones,
  onClose,
  onSaved,
}: {
  readonly row: Row | null;
  readonly zones: readonly ZoneOption[];
  readonly onClose: () => void;
  readonly onSaved: (name: string) => void;
}): JSX.Element {
  const t = useTranslations("ConsoleRiders");
  const tRecords = useTranslations("Records");
  const ids = { vehicle: useId(), plate: useId(), zone: useId(), reason: useId() };
  const [vehicleType, setVehicleType] = useState<string>("motorcycle");
  const [plate, setPlate] = useState("");
  const [zoneId, setZoneId] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Start from the rider being edited each time the dialog opens for one.
  const [seen, setSeen] = useState<Row | null>(null);
  if (row !== seen) {
    setSeen(row);
    setVehicleType(row?.vehicleType ?? "motorcycle");
    setPlate(row?.plateNo ?? "");
    setZoneId(row?.zoneId ?? "");
    setReason("");
    setError(null);
  }
  const save = () => {
    if (!row) return;
    const plateNo = plate.trim().toUpperCase();
    const body = {
      ...(vehicleType !== row.vehicleType ? { vehicleType } : {}),
      ...(plateNo !== (row.plateNo ?? "") ? { plateNo: plateNo === "" ? null : plateNo } : {}),
      ...(zoneId && zoneId !== row.zoneId ? { zoneId } : {}),
      reason,
    };
    setBusy(true);
    setError(null);
    void requestJson<unknown>(
      "PATCH",
      `/api/admin/riders/${row.id}`,
      body,
      tRecords("failed"),
    ).then((result) => {
      setBusy(false);
      if (result.ok) onSaved(row.name ?? t("unnamed"));
      else setError(result.message);
    });
  };
  return (
    <FormDialog
      open={row !== null}
      onClose={onClose}
      title={row ? t("editTitle", { name: row.name ?? t("unnamed") }) : ""}
      submitLabel={t("save")}
      busyLabel={tRecords("saving")}
      busy={busy}
      error={error}
      onSubmit={save}
    >
      <p className="text-record text-ink-muted">{t("editHint")}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.vehicle} className="text-record text-ink font-medium">
            {t("columns.vehicle")}
          </label>
          <SelectInput
            id={ids.vehicle}
            value={vehicleType}
            onChange={(e) => setVehicleType(e.target.value)}
          >
            {VEHICLE_TYPES.map((value) => (
              <option key={value} value={value}>
                {t(`vehicles.${value}`)}
              </option>
            ))}
          </SelectInput>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.plate} className="text-record text-ink font-medium">
            {t("plate")}
          </label>
          <input
            id={ids.plate}
            value={plate}
            maxLength={12}
            autoComplete="off"
            onChange={(e) => setPlate(e.target.value)}
            className={`${INPUT} font-mono uppercase`}
          />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.zone} className="text-record text-ink font-medium">
          {t("homeArea")}
        </label>
        <SelectInput id={ids.zone} value={zoneId} onChange={(e) => setZoneId(e.target.value)}>
          {zones.map((zone) => (
            <option key={zone.id} value={zone.id}>
              {zone.name}
            </option>
          ))}
        </SelectInput>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.reason} className="text-record text-ink font-medium">
          {t("reason")}
        </label>
        <input
          id={ids.reason}
          value={reason}
          maxLength={300}
          onChange={(e) => setReason(e.target.value)}
          className={INPUT}
        />
      </div>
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
  const t = useTranslations("ConsoleRiders");
  const tRecords = useTranslations("Records");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = row?.name ?? t("unnamed");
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
          `/api/admin/riders/${row.id}/status`,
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

function AddRiderDialog({
  open,
  zones,
  onClose,
  onDone,
}: {
  readonly open: boolean;
  readonly zones: readonly ZoneOption[];
  readonly onClose: () => void;
  readonly onDone: (name: string) => void;
}): JSX.Element {
  const t = useTranslations("ConsoleRiders");
  const tRecords = useTranslations("Records");
  const ids = {
    name: useId(),
    phone: useId(),
    zone: useId(),
    vehicle: useId(),
    plate: useId(),
    payout: useId(),
  };
  const [form, setForm] = useState({
    fullName: "",
    phone: "",
    zoneId: zones[0]?.id ?? "",
    vehicleType: "motorcycle" as VehicleType,
    plateNo: "",
    payoutAccountName: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (key: keyof typeof form) => (value: string) =>
    setForm((current) => ({ ...current, [key]: value }));
  const close = () => {
    setError(null);
    setForm((current) => ({
      ...current,
      fullName: "",
      phone: "",
      plateNo: "",
      payoutAccountName: "",
    }));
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
        void requestJson<unknown>(
          "POST",
          "/api/admin/riders",
          { ...form, plateNo: form.plateNo.trim().toUpperCase() },
          tRecords("failed"),
        ).then((result) => {
          setBusy(false);
          if (result.ok) {
            const name = form.fullName;
            close();
            onDone(name);
          } else setError(result.message);
        });
      }}
    >
      <p className="text-record text-ink-muted">{t("addHint")}</p>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.name} className="text-record text-ink font-medium">
          {t("fullName")}
        </label>
        <input
          id={ids.name}
          value={form.fullName}
          maxLength={80}
          autoComplete="off"
          onChange={(e) => set("fullName")(e.target.value)}
          className={INPUT}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.phone} className="text-record text-ink font-medium">
          {t("mobile")}
        </label>
        <input
          id={ids.phone}
          type="tel"
          inputMode="tel"
          autoComplete="off"
          placeholder="0917 555 0142"
          value={form.phone}
          onChange={(e) => set("phone")(e.target.value)}
          className={INPUT}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.vehicle} className="text-record text-ink font-medium">
            {t("columns.vehicle")}
          </label>
          <SelectInput
            id={ids.vehicle}
            value={form.vehicleType}
            onChange={(e) => set("vehicleType")(e.target.value)}
          >
            {VEHICLE_TYPES.map((value) => (
              <option key={value} value={value}>
                {t(`vehicles.${value}`)}
              </option>
            ))}
          </SelectInput>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.plate} className="text-record text-ink font-medium">
            {t("plate")}
          </label>
          <input
            id={ids.plate}
            value={form.plateNo}
            maxLength={12}
            autoComplete="off"
            onChange={(e) => set("plateNo")(e.target.value)}
            className={`${INPUT} font-mono uppercase`}
          />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.zone} className="text-record text-ink font-medium">
          {t("homeArea")}
        </label>
        <SelectInput
          id={ids.zone}
          value={form.zoneId}
          onChange={(e) => set("zoneId")(e.target.value)}
        >
          {zones.map((zone) => (
            <option key={zone.id} value={zone.id}>
              {zone.name}
            </option>
          ))}
        </SelectInput>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.payout} className="text-record text-ink font-medium">
          {t("payoutName")}
        </label>
        <input
          id={ids.payout}
          value={form.payoutAccountName}
          maxLength={120}
          autoComplete="off"
          onChange={(e) => set("payoutAccountName")(e.target.value)}
          className={INPUT}
        />
      </div>
    </FormDialog>
  );
}
