"use client";

import {
  formatPeso,
  type AreaOutline,
  type ConsoleAreaRow,
  type ConsoleAreaStats,
  type RecordPage,
} from "@klikgo/core";
import {
  AREA_STATUSES,
  CONSOLE_AREA_TABS,
  ZONE_RADIUS_KM,
  ZONE_TYPES,
  type AreaStatus,
  type ConsoleAreaTab,
  type ZoneType,
} from "@klikgo/types";
import { Button } from "@klikgo/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Map as MapIcon, Pause, Pencil, Play } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useId, useState, type JSX } from "react";
import type { Wire } from "@/components/admin/wire";
import { fetchData, requestJson } from "@/lib/post-json";
import type { Corner } from "./area-maps";
import { activityKey, ActivityList } from "./records/activity-list";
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
  useCount,
  type Column,
} from "./records/record-kit";
import { recordsUrl, useRecords } from "./records/records-query";

// Leaflet touches `window`, so the maps load in the browser only.
const CoverageMap = dynamic(() => import("./area-maps").then((m) => m.CoverageMap), {
  ssr: false,
});
const OutlineInput = dynamic(() => import("./area-maps").then((m) => m.OutlineInput), {
  ssr: false,
});

type Page = Wire<RecordPage<ConsoleAreaRow, ConsoleAreaTab, ConsoleAreaStats>>;
type Row = Page["rows"][number];

const STATUS_TONE = {
  live: "certified",
  paused: "awaiting",
  coming_soon: "action",
} as const satisfies Record<AreaStatus, string>;

const LEGEND_SWATCH: Record<AreaStatus, string> = {
  live: "border-certified bg-certified-wash",
  paused: "border-awaiting bg-awaiting-wash border-dashed",
  coming_soon: "border-aura bg-aura-wash border-dashed",
};

const INPUT =
  "rounded-control border-rule-strong bg-sheet text-body text-ink h-tap lg:h-control w-full border px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action";

const toCentavos = (pesos: string): number => Math.round(Number(pesos) * 100);
const toPesos = (centavos: number): string => String(centavos / 100);

/**
 * Admin canvas "Allowed areas": where KlikGo delivers. The coverage map, then the list with fees,
 * riders online and merchants; admins add an area (drawing its outline), edit its fees and
 * pause or resume it (pause in place of delete). Coordinators see their own areas read-only.
 * Fee rules, the coordinator and outline changes stay on the zone editor (Manage outline & rules).
 */
export function AreasRecords({ isAdmin }: { readonly isAdmin: boolean }): JSX.Element {
  const t = useTranslations("ConsoleAreas");
  const tRecords = useTranslations("Records");
  const count = useCount();
  const locale = useLocale();
  const queryClient = useQueryClient();
  const { toast, show } = useToast();
  const day = new Intl.DateTimeFormat(localeTag(locale), {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const launchDay = (date: string): string => day.format(new Date(`${date}T00:00:00+08:00`));

  const [tab, setTab] = useState<ConsoleAreaTab>("all");
  const [q, setQ] = useState("");
  const [region, setRegion] = useState("");
  const [zoneType, setZoneType] = useState("");
  const [page, setPage] = useState(1);
  const params = { tab, q, region, zoneType, page };
  const list = useRecords<Page>("areas", params, tRecords("failed"));
  const outlines = useQuery({
    queryKey: ["console-records", "areas", "map"],
    queryFn: () =>
      fetchData<Wire<AreaOutline>[]>("/api/admin/console/areas/map", tRecords("failed")),
  });

  const [viewing, setViewing] = useState<Row | null>(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const [creating, setCreating] = useState(false);
  const [switching, setSwitching] = useState<Row | null>(null);
  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["console-records", "areas"] });
    void queryClient.invalidateQueries({ queryKey: ["console-activity", "areas"] });
  }, [queryClient]);
  const filter = (apply: () => void) => {
    apply();
    setPage(1);
  };
  const statusPill = (row: Row): JSX.Element => (
    <StatusPill tone={STATUS_TONE[row.status]} label={t(`status.${row.status}`)} />
  );
  const place = (row: Row): string =>
    [row.city, row.region].filter(Boolean).join(", ") || t("noPlace");

  const data = list.data;
  const stats = data?.stats;
  // An outline on this page opens its record; one on another page narrows the list to it.
  const openFromMap = (id: string): void => {
    const row = data?.rows.find((candidate) => candidate.id === id);
    if (row) setViewing(row);
    else filter(() => setQ(outlines.data?.find((o) => o.id === id)?.name ?? ""));
  };
  const columns: Column<Row>[] = [
    {
      key: "area",
      header: t("columns.area"),
      cell: (row) => <AreaName name={row.name} place={place(row)} />,
    },
    {
      key: "boundary",
      header: t("columns.boundary"),
      card: true,
      cell: (row) =>
        t("boundaryValue", { type: t(`types.${row.zoneType}`), radius: row.maxRadiusKm }),
    },
    {
      key: "fee",
      header: t("columns.fee"),
      numeric: true,
      card: true,
      cell: (row) => (
        <span className="flex flex-col">
          <span>{formatPeso(row.baseFeeCentavos)}</span>
          <span className="text-label text-ink-muted whitespace-nowrap">
            {t("perKmLine", { amount: formatPeso(row.perKmCentavos) })}
          </span>
        </span>
      ),
    },
    {
      key: "riders",
      header: t("columns.riders"),
      numeric: true,
      card: true,
      cell: (row) =>
        t("ridersValue", { online: count(row.ridersOnline), total: count(row.riders) }),
    },
    {
      key: "merchants",
      header: t("columns.merchants"),
      numeric: true,
      card: true,
      cell: (row) => count(row.merchants),
    },
    { key: "status", header: t("columns.status"), cell: statusPill },
  ];

  return (
    <div className="flex flex-col gap-4 lg:gap-6" data-testid="console-areas">
      {toast}
      <RecordHeader
        title={t("title")}
        lead={t("lead")}
        exportHref={recordsUrl("/api/admin/console/areas/export", params)}
        createLabel={isAdmin ? t("create") : undefined}
        onCreate={isAdmin ? () => setCreating(true) : undefined}
      />
      {stats ? (
        <KpiGrid
          label={t("kpis")}
          items={[
            {
              label: t("kpi.live"),
              value: count(stats.live),
              note: t("kpi.regions", { count: stats.regions }),
            },
            {
              label: t("kpi.paused"),
              value: count(stats.paused),
              note: stats.firstPaused ?? t("kpi.nonePaused"),
              tone: stats.paused > 0 ? "bad" : "good",
            },
            {
              label: t("kpi.comingSoon"),
              value: count(stats.comingSoon),
              note: stats.nextLaunch
                ? t("kpi.launching", { date: launchDay(stats.nextLaunch) })
                : t("kpi.noLaunch"),
            },
            {
              label: t("kpi.avgFee"),
              value: stats.avgBaseFeeCentavos === null ? "—" : formatPeso(stats.avgBaseFeeCentavos),
              note:
                stats.minBaseFeeCentavos === null
                  ? t("kpi.noLive")
                  : t("kpi.feeFrom", { amount: formatPeso(stats.minBaseFeeCentavos) }),
            },
          ]}
        />
      ) : null}

      <section aria-labelledby="coverage-map" className={`${PANEL} overflow-hidden`}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4 lg:px-5">
          <h2 id="coverage-map" className="font-heading text-title text-ink mr-auto font-bold">
            {t("map")}
          </h2>
          <ul className="text-label text-ink-muted flex flex-wrap gap-x-4 gap-y-1">
            {AREA_STATUSES.map((status) => (
              <li key={status} className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden
                  className={`size-3 rounded-sm border-2 ${LEGEND_SWATCH[status]}`}
                />
                {t(`legend.${status}`)}
              </li>
            ))}
          </ul>
          {isAdmin ? (
            <Link
              href="/admin/zones/manage"
              className="rounded-control border-rule bg-sheet text-ink hover:border-rule-strong h-tap min-h-tap lg:h-control lg:min-h-control text-body inline-flex items-center gap-2 border px-4 font-semibold"
            >
              <MapIcon aria-hidden className="size-4" />
              {t("manage")}
            </Link>
          ) : null}
        </div>
        {outlines.isError ? (
          <p role="alert" className="text-record text-seal px-4 pb-4 lg:px-5">
            {outlines.error.message}
          </p>
        ) : (
          <CoverageMap outlines={outlines.data ?? []} onOpen={openFromMap} />
        )}
      </section>

      <RecordPanel busy={list.isFetching && !list.isPending}>
        <RecordTabs
          label={t("tabsLabel")}
          current={tab}
          onSelect={(id) => filter(() => setTab(id))}
          tabs={CONSOLE_AREA_TABS.map((id) => ({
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
            label={t("region")}
            value={region}
            onChange={(value) => filter(() => setRegion(value))}
            options={[
              { value: "", label: t("anyRegion") },
              ...(stats?.regionNames ?? []).map((name) => ({ value: name, label: name })),
            ]}
          />
          <FilterSelect
            label={t("columns.boundary")}
            value={zoneType}
            onChange={(value) => filter(() => setZoneType(value))}
            options={[
              { value: "", label: t("anyType") },
              ...ZONE_TYPES.map((value) => ({ value, label: t(`types.${value}`) })),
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
              title={(row) => <AreaName name={row.name} place={place(row)} />}
              status={statusPill}
              empty={q || region || zoneType ? t("emptyFiltered") : t(`empty.${tab}`)}
              actions={{
                name: (row) => row.name,
                onView: setViewing,
                onEdit: isAdmin ? setEditing : undefined,
                onDelete: isAdmin ? setSwitching : undefined,
                deleteLabel: t("pause"),
                deleteIcon: Pause,
                can: (action, row) => action === "edit" || row.status === "live",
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

      <RecordDrawer
        open={viewing !== null}
        onClose={() => setViewing(null)}
        eyebrow={t("details")}
        title={viewing?.name ?? ""}
        footer={
          viewing && isAdmin ? (
            <>
              <Button
                variant="secondary"
                className={DESK}
                onClick={() => {
                  setSwitching(viewing);
                  setViewing(null);
                }}
              >
                {viewing.status === "live" ? (
                  <Pause aria-hidden className="size-4" />
                ) : (
                  <Play aria-hidden className="size-4" />
                )}
                {viewing.status === "live" ? t("pause") : t("resume")}
              </Button>
              <Button
                className={DESK}
                onClick={() => {
                  setEditing(viewing);
                  setViewing(null);
                }}
              >
                <Pencil aria-hidden className="size-4" />
                {t("edit")}
              </Button>
            </>
          ) : viewing ? (
            <Button variant="secondary" className={DESK} onClick={() => setViewing(null)}>
              {tRecords("close")}
            </Button>
          ) : null
        }
      >
        {viewing ? (
          <div className="flex flex-col gap-5">
            <DetailGrid
              items={[
                { label: t("columns.status"), value: statusPill(viewing) },
                { label: t("place"), value: place(viewing) },
                { label: t("columns.boundary"), value: t(`types.${viewing.zoneType}`) },
                { label: t("radius"), value: t("km", { value: viewing.maxRadiusKm }) },
                { label: t("baseFee"), value: formatPeso(viewing.baseFeeCentavos) },
                { label: t("perKm"), value: formatPeso(viewing.perKmCentavos) },
                {
                  label: t("columns.riders"),
                  value: t("ridersValue", {
                    online: count(viewing.ridersOnline),
                    total: count(viewing.riders),
                  }),
                },
                { label: t("columns.merchants"), value: count(viewing.merchants) },
                { label: t("coordinator"), value: viewing.coordinatorName ?? t("noCoordinator") },
                {
                  label: t("launchesOn"),
                  value: viewing.launchesOn ? launchDay(viewing.launchesOn) : "—",
                },
              ]}
            />
            {isAdmin ? (
              <Link
                href={`/admin/zones/manage?zone=${viewing.id}`}
                className="text-link text-record font-semibold underline-offset-2 hover:underline"
              >
                {t("manageThis")}
              </Link>
            ) : null}
            <ActivityList
              url={`/api/admin/console/areas/${viewing.id}/activity`}
              queryKey={["console-activity", "areas", viewing.id]}
              label={(action) =>
                t.has(`activity.${activityKey(action)}`)
                  ? t(`activity.${activityKey(action)}`)
                  : t("activity.other")
              }
            />
          </div>
        ) : null}
      </RecordDrawer>
      {isAdmin ? (
        <>
          <EditAreaDialog
            row={editing}
            onClose={() => setEditing(null)}
            onSaved={(name) => {
              setEditing(null);
              refresh();
              show(t("saved", { name }));
            }}
          />
          <AddAreaDialog
            open={creating}
            onClose={() => setCreating(false)}
            onDone={(name) => {
              setCreating(false);
              refresh();
              show(t("added", { name }));
            }}
          />
          <SwitchDialog
            row={switching}
            onClose={() => setSwitching(null)}
            onDone={(name, paused) => {
              setSwitching(null);
              refresh();
              show(paused ? t("paused", { name }) : t("resumed", { name }));
            }}
          />
        </>
      ) : null}
    </div>
  );
}

function AreaName({ name, place }: { readonly name: string; readonly place: string }): JSX.Element {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="font-semibold">{name}</span>
      <span className="text-label text-ink-muted">{place}</span>
    </span>
  );
}

/** "barangay zones serve 3–5 km" under the radius field. */
function useRadiusHint(): (type: ZoneType) => string {
  const t = useTranslations("ConsoleAreas");
  return (type) => {
    const limits = ZONE_RADIUS_KM[type];
    return t("radiusHint", { type: t(`types.${type}`), min: limits.min, max: limits.max });
  };
}

interface Field {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly inputMode?: "decimal";
  readonly type?: "date";
  readonly hint?: string;
  readonly hintId?: string;
}

function TextField({
  id,
  label,
  value,
  onChange,
  inputMode,
  type,
  hint,
  hintId,
}: Field): JSX.Element {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-record text-ink font-medium">
        {label}
      </label>
      <input
        id={id}
        value={value}
        autoComplete="off"
        inputMode={inputMode}
        type={type ?? "text"}
        aria-describedby={hint ? hintId : undefined}
        onChange={(e) => onChange(e.target.value)}
        className={INPUT}
      />
      {hint ? (
        <p id={hintId} className="text-label text-ink-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

interface AreaDraft {
  name: string;
  city: string;
  region: string;
  zoneType: ZoneType;
  baseFee: string;
  perKm: string;
  radius: string;
  status: AreaStatus;
  launchesOn: string;
}

const EMPTY_AREA: AreaDraft = {
  name: "",
  city: "",
  region: "",
  zoneType: "barangay",
  baseFee: "",
  perKm: "",
  radius: "4",
  status: "paused",
  launchesOn: "",
};

/** Add an area: its place, fees, radius, launch state and a drawn outline. */
function AddAreaDialog({
  open,
  onClose,
  onDone,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onDone: (name: string) => void;
}): JSX.Element {
  const t = useTranslations("ConsoleAreas");
  const tRecords = useTranslations("Records");
  const radiusHint = useRadiusHint();
  const ids = {
    name: useId(),
    city: useId(),
    region: useId(),
    type: useId(),
    baseFee: useId(),
    perKm: useId(),
    radius: useId(),
    radiusHint: useId(),
    status: useId(),
    launch: useId(),
    outline: useId(),
  };
  const [draft, setDraft] = useState<AreaDraft>(EMPTY_AREA);
  const [ring, setRing] = useState<Corner[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (key: keyof AreaDraft) => (value: string) =>
    setDraft((current) => ({ ...current, [key]: value }));
  const close = () => {
    setDraft(EMPTY_AREA);
    setRing([]);
    setError(null);
    onClose();
  };
  return (
    <FormDialog
      open={open}
      onClose={close}
      title={t("addTitle")}
      submitLabel={t("create")}
      busyLabel={tRecords("saving")}
      busy={busy}
      error={error}
      onSubmit={() => {
        if (ring.length < 3) {
          setError(t("drawFirst"));
          return;
        }
        setBusy(true);
        setError(null);
        void requestJson<unknown>(
          "POST",
          "/api/admin/console/areas",
          {
            name: draft.name.trim(),
            city: draft.city.trim(),
            region: draft.region.trim(),
            zoneType: draft.zoneType,
            baseFeeCentavos: toCentavos(draft.baseFee),
            perKmCentavos: toCentavos(draft.perKm),
            maxRadiusKm: Number(draft.radius),
            status: draft.status,
            ...(draft.status === "coming_soon" ? { launchesOn: draft.launchesOn } : {}),
            ring,
          },
          tRecords("failed"),
        ).then((result) => {
          setBusy(false);
          if (result.ok) {
            const name = draft.name.trim();
            close();
            onDone(name);
          } else setError(result.message);
        });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField id={ids.name} label={t("name")} value={draft.name} onChange={set("name")} />
        <TextField id={ids.city} label={t("city")} value={draft.city} onChange={set("city")} />
        <TextField
          id={ids.region}
          label={t("region")}
          value={draft.region}
          onChange={set("region")}
        />
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.type} className="text-record text-ink font-medium">
            {t("columns.boundary")}
          </label>
          <SelectInput
            id={ids.type}
            value={draft.zoneType}
            onChange={(e) => set("zoneType")(e.target.value)}
          >
            {ZONE_TYPES.map((value) => (
              <option key={value} value={value}>
                {t(`types.${value}`)}
              </option>
            ))}
          </SelectInput>
        </div>
        <TextField
          id={ids.baseFee}
          label={t("baseFeePesos")}
          value={draft.baseFee}
          inputMode="decimal"
          onChange={set("baseFee")}
        />
        <TextField
          id={ids.perKm}
          label={t("perKmPesos")}
          value={draft.perKm}
          inputMode="decimal"
          onChange={set("perKm")}
        />
        <TextField
          id={ids.radius}
          label={t("radiusKm")}
          value={draft.radius}
          inputMode="decimal"
          onChange={set("radius")}
          hint={radiusHint(draft.zoneType)}
          hintId={ids.radiusHint}
        />
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.status} className="text-record text-ink font-medium">
            {t("columns.status")}
          </label>
          <SelectInput
            id={ids.status}
            value={draft.status}
            onChange={(e) => set("status")(e.target.value)}
          >
            {AREA_STATUSES.map((value) => (
              <option key={value} value={value}>
                {t(`status.${value}`)}
              </option>
            ))}
          </SelectInput>
        </div>
        {draft.status === "coming_soon" ? (
          <TextField
            id={ids.launch}
            label={t("launchesOn")}
            value={draft.launchesOn}
            type="date"
            onChange={set("launchesOn")}
          />
        ) : null}
      </div>
      <div className="flex flex-col gap-1.5">
        <p className="text-record text-ink font-medium">{t("outline")}</p>
        <p id={ids.outline} className="text-label text-ink-muted">
          {t("outlineHelp")}
        </p>
        {open ? <OutlineInput ring={ring} onChange={setRing} describedBy={ids.outline} /> : null}
      </div>
    </FormDialog>
  );
}

/** Edit an area's place, boundary type, fees, radius and launch day; needs a reason. */
function EditAreaDialog({
  row,
  onClose,
  onSaved,
}: {
  readonly row: Row | null;
  readonly onClose: () => void;
  readonly onSaved: (name: string) => void;
}): JSX.Element {
  const t = useTranslations("ConsoleAreas");
  const tRecords = useTranslations("Records");
  const radiusHint = useRadiusHint();
  const ids = {
    name: useId(),
    city: useId(),
    region: useId(),
    type: useId(),
    baseFee: useId(),
    perKm: useId(),
    radius: useId(),
    radiusHint: useId(),
    launch: useId(),
    launchHint: useId(),
    reason: useId(),
  };
  const [draft, setDraft] = useState<AreaDraft>(EMPTY_AREA);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Start from the area being edited each time the dialog opens for one.
  const [seen, setSeen] = useState<Row | null>(null);
  if (row !== seen) {
    setSeen(row);
    setDraft(
      row
        ? {
            name: row.name,
            city: row.city ?? "",
            region: row.region ?? "",
            zoneType: row.zoneType,
            baseFee: toPesos(row.baseFeeCentavos),
            perKm: toPesos(row.perKmCentavos),
            radius: String(row.maxRadiusKm),
            status: row.status,
            launchesOn: row.launchesOn ?? "",
          }
        : EMPTY_AREA,
    );
    setReason("");
    setError(null);
  }
  const set = (key: keyof AreaDraft) => (value: string) =>
    setDraft((current) => ({ ...current, [key]: value }));
  const save = () => {
    if (!row) return;
    const text = (key: "name" | "city" | "region", current: string | null) => {
      const next = draft[key].trim();
      return next !== (current ?? "") ? { [key]: next } : {};
    };
    const baseFee = toCentavos(draft.baseFee);
    const perKm = toCentavos(draft.perKm);
    const radius = Number(draft.radius);
    const launch = draft.launchesOn === "" ? null : draft.launchesOn;
    const body = {
      ...text("name", row.name),
      ...text("city", row.city),
      ...text("region", row.region),
      ...(draft.zoneType !== row.zoneType ? { zoneType: draft.zoneType } : {}),
      ...(baseFee !== row.baseFeeCentavos ? { baseFeeCentavos: baseFee } : {}),
      ...(perKm !== row.perKmCentavos ? { perKmCentavos: perKm } : {}),
      ...(radius !== row.maxRadiusKm ? { maxRadiusKm: radius } : {}),
      ...(row.status !== "live" && launch !== row.launchesOn ? { launchesOn: launch } : {}),
      reason,
    };
    setBusy(true);
    setError(null);
    void requestJson<unknown>(
      "PATCH",
      `/api/admin/console/areas/${row.id}`,
      body,
      tRecords("failed"),
    ).then((result) => {
      setBusy(false);
      if (result.ok) onSaved(draft.name.trim() || row.name);
      else setError(result.message);
    });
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
      onSubmit={save}
    >
      <p className="text-record text-ink-muted">{t("editHint")}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField id={ids.name} label={t("name")} value={draft.name} onChange={set("name")} />
        <TextField id={ids.city} label={t("city")} value={draft.city} onChange={set("city")} />
        <TextField
          id={ids.region}
          label={t("region")}
          value={draft.region}
          onChange={set("region")}
        />
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.type} className="text-record text-ink font-medium">
            {t("columns.boundary")}
          </label>
          <SelectInput
            id={ids.type}
            value={draft.zoneType}
            onChange={(e) => set("zoneType")(e.target.value)}
          >
            {ZONE_TYPES.map((value) => (
              <option key={value} value={value}>
                {t(`types.${value}`)}
              </option>
            ))}
          </SelectInput>
        </div>
        <TextField
          id={ids.baseFee}
          label={t("baseFeePesos")}
          value={draft.baseFee}
          inputMode="decimal"
          onChange={set("baseFee")}
        />
        <TextField
          id={ids.perKm}
          label={t("perKmPesos")}
          value={draft.perKm}
          inputMode="decimal"
          onChange={set("perKm")}
        />
        <TextField
          id={ids.radius}
          label={t("radiusKm")}
          value={draft.radius}
          inputMode="decimal"
          onChange={set("radius")}
          hint={radiusHint(draft.zoneType)}
          hintId={ids.radiusHint}
        />
        {row && row.status !== "live" ? (
          <TextField
            id={ids.launch}
            label={t("launchesOn")}
            value={draft.launchesOn}
            type="date"
            onChange={set("launchesOn")}
            hint={t("launchHint")}
            hintId={ids.launchHint}
          />
        ) : null}
      </div>
      <TextField id={ids.reason} label={t("reason")} value={reason} onChange={setReason} />
    </FormDialog>
  );
}

function SwitchDialog({
  row,
  onClose,
  onDone,
}: {
  readonly row: Row | null;
  readonly onClose: () => void;
  readonly onDone: (name: string, paused: boolean) => void;
}): JSX.Element {
  const t = useTranslations("ConsoleAreas");
  const tRecords = useTranslations("Records");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = row?.name ?? "";
  const resuming = row !== null && row.status !== "live";
  return (
    <ConfirmDialog
      open={row !== null}
      onClose={() => {
        setError(null);
        onClose();
      }}
      title={resuming ? t("resumeTitle", { name }) : t("pauseTitle", { name })}
      body={resuming ? t("resumeBody") : t("pauseBody")}
      confirmLabel={resuming ? t("resume") : t("pause")}
      tone={resuming ? "safe" : "danger"}
      icon={resuming ? Play : Pause}
      busyLabel={tRecords("saving")}
      busy={busy}
      error={error}
      reason={{ label: t("reason") }}
      onConfirm={(reason) => {
        if (!row) return;
        setBusy(true);
        setError(null);
        void requestJson<unknown>(
          "POST",
          `/api/admin/console/areas/${row.id}/${resuming ? "resume" : "pause"}`,
          { reason },
          tRecords("failed"),
        ).then((result) => {
          setBusy(false);
          if (result.ok) onDone(name, !resuming);
          else setError(result.message);
        });
      }}
    />
  );
}
