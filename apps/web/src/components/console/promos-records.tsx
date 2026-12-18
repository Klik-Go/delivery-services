"use client";

import {
  formatPeso,
  type ConsolePromoRow,
  type ConsolePromoStats,
  type RecordPage,
} from "@klikgo/core";
import {
  CONSOLE_PROMO_TABS,
  PROMO_TYPES,
  type ConsolePromoTab,
  type PromoType,
} from "@klikgo/types";
import { Button } from "@klikgo/ui";
import { useQueryClient } from "@tanstack/react-query";
import { Pause, Pencil, Play } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useId, useState, type JSX } from "react";
import type { Wire } from "@/components/admin/wire";
import { requestJson } from "@/lib/post-json";
import type { ZoneOption } from "./orders-records";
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
import { useConsoleCan } from "./console-access";

type Page = Wire<RecordPage<ConsolePromoRow, ConsolePromoTab, ConsolePromoStats>>;
type Row = Page["rows"][number];
type Status = Row["status"];

const STATUS_TONE = {
  active: "certified",
  scheduled: "action",
  paused: "awaiting",
  expired: "muted",
} as const satisfies Record<Status, string>;

const INPUT =
  "rounded-control border-rule-strong bg-sheet text-body text-ink h-tap lg:h-control w-full border px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action disabled:bg-sheet-alt disabled:text-ink-muted";

/** Pesos typed by a person → integer centavos (empty → undefined). */
const toCentavos = (pesos: string): number | undefined =>
  pesos.trim() === "" ? undefined : Math.round(Number(pesos) * 100);
const toWhole = (value: string): number | undefined =>
  value.trim() === "" ? undefined : Math.round(Number(value));
const toPesos = (centavos: number | null): string =>
  centavos === null ? "" : String(centavos / 100);

/** The Manila calendar day of an instant, as a date input wants it (2026-12-17). */
const MANILA_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" });
const manilaDay = (iso: string): string => MANILA_DAY.format(new Date(iso));

/**
 * Admin canvas "Promo codes": KlikGo-funded codes with their usage, validity and area; create,
 * edit amounts, limits and dates, and pause or resume (pause in place of delete, so redeemed
 * orders keep their code). Merchant-funded codes stay on the merchant's own screen.
 */
export function PromosRecords({ zones }: { readonly zones: readonly ZoneOption[] }): JSX.Element {
  const t = useTranslations("ConsolePromos");
  const tRecords = useTranslations("Records");
  const count = useCount();
  const locale = useLocale();
  const queryClient = useQueryClient();
  const { toast, show } = useToast();
  const can = useConsoleCan();
  const day = new Intl.DateTimeFormat(localeTag(locale), {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
  });

  const [tab, setTab] = useState<ConsolePromoTab>("all");
  const [q, setQ] = useState("");
  const [zoneId, setZoneId] = useState("");
  const [discount, setDiscount] = useState("");
  const [page, setPage] = useState(1);
  const params = { tab, q, zoneId, discount, page };
  const list = useRecords<Page>("promos", params, tRecords("failed"));

  const [viewing, setViewing] = useState<Row | null>(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const [creating, setCreating] = useState(false);
  const [switching, setSwitching] = useState<Row | null>(null);
  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["console-records", "promos"] });
    void queryClient.invalidateQueries({ queryKey: ["console-activity", "promos"] });
  }, [queryClient]);
  const filter = (apply: () => void) => {
    apply();
    setPage(1);
  };
  const statusPill = (row: Row): JSX.Element => (
    <StatusPill tone={STATUS_TONE[row.status]} label={t(`status.${row.status}`)} />
  );
  const discountText = (row: Row): string => {
    const cap = row.maxDiscountCentavos === null ? null : formatPeso(row.maxDiscountCentavos);
    if (row.type === "fixed_off")
      return t("off", { amount: formatPeso(row.discountCentavos ?? 0) });
    if (row.type === "percent_off") {
      const percent = String((row.discountBps ?? 0) / 100);
      return cap ? t("percentUpTo", { percent, cap }) : t("percentOff", { percent });
    }
    return cap ? t("freeDeliveryUpTo", { cap }) : t("types.free_delivery");
  };
  const usageText = (row: Row): string =>
    row.maxRedemptions === null
      ? t("usedNoCap", { used: count(row.redemptions) })
      : t("usedOf", { used: count(row.redemptions), max: count(row.maxRedemptions) });
  const validText = (row: Row): string =>
    `${day.format(new Date(row.startsAt))} – ${day.format(new Date(row.endsAt))}`;
  const scopeText = (row: Row): string =>
    [row.zoneName ?? t("allAreas"), row.merchantName].filter(Boolean).join(" · ");

  const data = list.data;
  const stats = data?.stats;
  const lift =
    stats !== undefined &&
    stats.promoAvgOrderCentavos !== null &&
    stats.otherAvgOrderCentavos !== null
      ? stats.promoAvgOrderCentavos - stats.otherAvgOrderCentavos
      : null;
  const columns: Column<Row>[] = [
    { key: "code", header: t("columns.code"), cell: (row) => <PromoCode row={row} /> },
    { key: "discount", header: t("columns.discount"), card: true, cell: discountText },
    {
      key: "usage",
      header: t("columns.usage"),
      card: true,
      cell: (row) => <span className="whitespace-nowrap">{usageText(row)}</span>,
    },
    {
      key: "valid",
      header: t("columns.valid"),
      card: true,
      cell: (row) => <span className="whitespace-nowrap">{validText(row)}</span>,
    },
    { key: "scope", header: t("columns.scope"), card: true, cell: scopeText },
    { key: "status", header: t("columns.status"), cell: statusPill },
  ];

  return (
    <div className="flex flex-col gap-4 lg:gap-6" data-testid="console-promos">
      {toast}
      <RecordHeader
        title={t("title")}
        lead={t("lead")}
        exportHref={recordsUrl("/api/admin/console/promos/export", params)}
        createLabel={can("promos.create") ? t("create") : undefined}
        onCreate={can("promos.create") ? () => setCreating(true) : undefined}
      />
      {stats ? (
        <KpiGrid
          label={t("kpis")}
          items={[
            {
              label: t("kpi.active"),
              value: count(stats.active),
              note: t("kpi.endingThisWeek", { count: stats.endingThisWeek }),
              tone: stats.endingThisWeek > 0 ? "bad" : "neutral",
            },
            {
              label: t("kpi.redemptions"),
              value: count(stats.redemptionsToday),
              note:
                stats.ordersToday > 0
                  ? t("kpi.ofOrders", {
                      share: Math.round((stats.redemptionsToday / stats.ordersToday) * 100),
                    })
                  : t("kpi.noOrders"),
            },
            {
              label: t("kpi.discount"),
              value: formatPeso(stats.discountTodayCentavos),
              note: t("kpi.funded"),
            },
            {
              label: t("kpi.orderValue"),
              value:
                stats.promoAvgOrderCentavos === null
                  ? "—"
                  : formatPeso(stats.promoAvgOrderCentavos),
              note:
                lift === null
                  ? t("kpi.noCompare")
                  : t(lift >= 0 ? "kpi.liftUp" : "kpi.liftDown", {
                      amount: formatPeso(Math.abs(lift)),
                    }),
              tone: lift === null ? "neutral" : lift >= 0 ? "good" : "bad",
            },
          ]}
        />
      ) : null}
      <RecordPanel busy={list.isFetching && !list.isPending}>
        <RecordTabs
          label={t("tabsLabel")}
          current={tab}
          onSelect={(id) => filter(() => setTab(id))}
          tabs={CONSOLE_PROMO_TABS.map((id) => ({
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
            label={t("area")}
            value={zoneId}
            onChange={(value) => filter(() => setZoneId(value))}
            options={[
              { value: "", label: t("anyArea") },
              ...zones.map((zone) => ({ value: zone.id, label: zone.name })),
            ]}
          />
          <FilterSelect
            label={t("columns.discount")}
            value={discount}
            onChange={(value) => filter(() => setDiscount(value))}
            options={[
              { value: "", label: t("anyDiscount") },
              ...PROMO_TYPES.map((value) => ({ value, label: t(`types.${value}`) })),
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
              title={(row) => <PromoCode row={row} />}
              status={statusPill}
              empty={q || zoneId || discount ? t("emptyFiltered") : t(`empty.${tab}`)}
              actions={{
                name: (row) => row.code,
                onView: setViewing,
                onEdit: can("promos.edit") ? setEditing : undefined,
                onDelete: can("promos.delete") ? setSwitching : undefined,
                deleteLabel: t("pause"),
                deleteIcon: Pause,
                can: (action, row) =>
                  action === "edit" || row.status === "active" || row.status === "scheduled",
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
        title={viewing?.code ?? ""}
        footer={
          viewing ? (
            <>
              {viewing.status === "expired" ? null : (
                <Button
                  variant="secondary"
                  className={DESK}
                  onClick={() => {
                    setSwitching(viewing);
                    setViewing(null);
                  }}
                >
                  {viewing.status === "paused" ? (
                    <Play aria-hidden className="size-4" />
                  ) : (
                    <Pause aria-hidden className="size-4" />
                  )}
                  {viewing.status === "paused" ? t("resume") : t("pause")}
                </Button>
              )}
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
          ) : null
        }
      >
        {viewing ? (
          <div className="flex flex-col gap-5">
            <DetailGrid
              items={[
                { label: t("columns.status"), value: statusPill(viewing) },
                { label: t("columns.discount"), value: discountText(viewing) },
                { label: t("minSpendShort"), value: formatPeso(viewing.minSubtotalCentavos) },
                { label: t("columns.usage"), value: usageText(viewing) },
                { label: t("perCustomer"), value: count(viewing.perUserLimit) },
                {
                  label: t("budgetShort"),
                  value:
                    viewing.budgetCentavos === null
                      ? t("noBudget")
                      : t("spentOf", {
                          spent: formatPeso(viewing.discountGivenCentavos),
                          budget: formatPeso(viewing.budgetCentavos),
                        }),
                },
                { label: t("columns.valid"), value: validText(viewing) },
                { label: t("columns.scope"), value: scopeText(viewing) },
                {
                  label: t("eligibility"),
                  value:
                    viewing.firstOrders === null
                      ? t("anyOrder")
                      : t("firstOrdersValue", { count: viewing.firstOrders }),
                },
                { label: t("description"), value: viewing.description ?? "—" },
              ]}
            />
            <ActivityList
              url={`/api/admin/console/promos/${viewing.id}/activity`}
              queryKey={["console-activity", "promos", viewing.id]}
              label={(action) =>
                t.has(`activity.${activityKey(action)}`)
                  ? t(`activity.${activityKey(action)}`)
                  : t("activity.other")
              }
            />
          </div>
        ) : null}
      </RecordDrawer>
      <PromoFormDialog
        open={creating || editing !== null}
        row={editing}
        zones={zones}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
        onSaved={(code, added) => {
          setCreating(false);
          setEditing(null);
          refresh();
          show(added ? t("added", { code }) : t("saved", { code }));
        }}
      />
      <SwitchDialog
        row={switching}
        onClose={() => setSwitching(null)}
        onDone={(code, paused) => {
          setSwitching(null);
          refresh();
          show(paused ? t("paused", { code }) : t("resumed", { code }));
        }}
      />
    </div>
  );
}

function PromoCode({ row }: { readonly row: Row }): JSX.Element {
  const t = useTranslations("ConsolePromos");
  return (
    <span className="flex min-w-0 flex-col">
      <span className="font-mono font-semibold tracking-wide">{row.code}</span>
      <span className="text-label text-ink-muted">
        {row.minSubtotalCentavos > 0
          ? t("minSpendLine", { amount: formatPeso(row.minSubtotalCentavos) })
          : t("noMinSpend")}
      </span>
    </span>
  );
}

interface PromoDraft {
  code: string;
  type: PromoType;
  amount: string;
  percent: string;
  cap: string;
  min: string;
  maxUses: string;
  perCustomer: string;
  budget: string;
  firstOrders: string;
  starts: string;
  ends: string;
  zoneId: string;
  description: string;
  reason: string;
}

const EMPTY_PROMO: PromoDraft = {
  code: "",
  type: "fixed_off",
  amount: "",
  percent: "",
  cap: "",
  min: "",
  maxUses: "",
  perCustomer: "1",
  budget: "",
  firstOrders: "",
  starts: "",
  ends: "",
  zoneId: "",
  description: "",
  reason: "",
};

function draftOf(row: Row | null): PromoDraft {
  if (!row) return EMPTY_PROMO;
  return {
    code: row.code,
    type: row.type,
    amount: toPesos(row.discountCentavos),
    percent: row.discountBps === null ? "" : String(row.discountBps / 100),
    cap: toPesos(row.maxDiscountCentavos),
    min: row.minSubtotalCentavos > 0 ? toPesos(row.minSubtotalCentavos) : "",
    maxUses: row.maxRedemptions === null ? "" : String(row.maxRedemptions),
    perCustomer: String(row.perUserLimit),
    budget: toPesos(row.budgetCentavos),
    firstOrders: row.firstOrders === null ? "" : String(row.firstOrders),
    starts: manilaDay(row.startsAt),
    ends: manilaDay(row.endsAt),
    zoneId: row.zoneId ?? "",
    description: row.description ?? "",
    reason: "",
  };
}

/** The changed fields of an edit; null clears a limit. */
function patchOf(row: Row, draft: PromoDraft): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  const maybe = (key: string, next: unknown, current: unknown) => {
    if (next !== current) patch[key] = next;
  };
  if (row.type === "fixed_off")
    maybe("discountCentavos", toCentavos(draft.amount), row.discountCentavos);
  if (row.type === "percent_off") {
    const percent = Number(draft.percent);
    maybe("discountBps", Math.round(percent * 100), row.discountBps);
  }
  if (row.type !== "fixed_off") {
    maybe("maxDiscountCentavos", toCentavos(draft.cap) ?? null, row.maxDiscountCentavos);
  }
  maybe("minSubtotalCentavos", toCentavos(draft.min) ?? 0, row.minSubtotalCentavos);
  maybe("maxRedemptions", toWhole(draft.maxUses) ?? null, row.maxRedemptions);
  maybe("perUserLimit", toWhole(draft.perCustomer) ?? 1, row.perUserLimit);
  maybe("budgetCentavos", toCentavos(draft.budget) ?? null, row.budgetCentavos);
  maybe("zoneId", draft.zoneId === "" ? null : draft.zoneId, row.zoneId);
  maybe(
    "description",
    draft.description.trim() === "" ? null : draft.description.trim(),
    row.description,
  );
  if (draft.starts !== manilaDay(row.startsAt)) patch.startsAt = `${draft.starts}T00:00:00+08:00`;
  if (draft.ends !== manilaDay(row.endsAt)) patch.endsAt = `${draft.ends}T23:59:59+08:00`;
  return patch;
}

function createBody(draft: PromoDraft): Record<string, unknown> {
  return {
    code: draft.code.trim().toUpperCase(),
    type: draft.type,
    ...(draft.description.trim() ? { description: draft.description.trim() } : {}),
    ...(draft.type === "fixed_off" ? { discountCentavos: toCentavos(draft.amount) } : {}),
    ...(draft.type === "percent_off"
      ? { discountBps: Math.round(Number(draft.percent) * 100) }
      : {}),
    ...(draft.type !== "fixed_off" && draft.cap
      ? { maxDiscountCentavos: toCentavos(draft.cap) }
      : {}),
    minSubtotalCentavos: toCentavos(draft.min) ?? 0,
    // Whole days in Manila time.
    startsAt: `${draft.starts}T00:00:00+08:00`,
    endsAt: `${draft.ends}T23:59:59+08:00`,
    ...(draft.maxUses ? { maxRedemptions: toWhole(draft.maxUses) } : {}),
    perUserLimit: toWhole(draft.perCustomer) ?? 1,
    ...(draft.budget ? { budgetCentavos: toCentavos(draft.budget) } : {}),
    ...(draft.firstOrders ? { firstOrders: toWhole(draft.firstOrders) } : {}),
    ...(draft.zoneId ? { zoneId: draft.zoneId } : {}),
  };
}

/**
 * Create a code (row null) or edit one. The code, its discount type and first-order rule stay as
 * created (customers may have saved the code); an edit needs a reason for the activity log.
 */
function PromoFormDialog({
  open,
  row,
  zones,
  onClose,
  onSaved,
}: {
  readonly open: boolean;
  readonly row: Row | null;
  readonly zones: readonly ZoneOption[];
  readonly onClose: () => void;
  readonly onSaved: (code: string, added: boolean) => void;
}): JSX.Element {
  const t = useTranslations("ConsolePromos");
  const tRecords = useTranslations("Records");
  const ids = {
    code: useId(),
    type: useId(),
    amount: useId(),
    percent: useId(),
    cap: useId(),
    min: useId(),
    maxUses: useId(),
    perCustomer: useId(),
    budget: useId(),
    firstOrders: useId(),
    starts: useId(),
    ends: useId(),
    zone: useId(),
    description: useId(),
    reason: useId(),
  };
  const [draft, setDraft] = useState<PromoDraft>(EMPTY_PROMO);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Start from the code being edited (or a blank form) each time the dialog opens.
  const [seen, setSeen] = useState<{ open: boolean; row: Row | null }>({ open: false, row: null });
  if (seen.open !== open || seen.row !== row) {
    setSeen({ open, row });
    setDraft(draftOf(row));
    setError(null);
  }
  const set = (key: keyof PromoDraft) => (value: string) =>
    setDraft((current) => ({ ...current, [key]: value }));
  const editing = row !== null;

  const save = () => {
    if (!draft.starts || !draft.ends) {
      setError(t("pickDates"));
      return;
    }
    setBusy(true);
    setError(null);
    const request = row
      ? requestJson<unknown>(
          "PATCH",
          `/api/admin/console/promos/${row.id}`,
          { ...patchOf(row, draft), reason: draft.reason },
          tRecords("failed"),
        )
      : requestJson<unknown>("POST", "/api/admin/promos", createBody(draft), tRecords("failed"));
    void request.then((result) => {
      setBusy(false);
      if (result.ok) onSaved(row?.code ?? draft.code.trim().toUpperCase(), !editing);
      else setError(result.message);
    });
  };

  const field = (
    key: keyof PromoDraft,
    id: string,
    label: string,
    props: {
      readonly inputMode?: "decimal" | "numeric";
      readonly type?: "date";
      readonly maxLength?: number;
      readonly disabled?: boolean;
      readonly placeholder?: string;
      readonly className?: string;
    } = {},
  ): JSX.Element => (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-record text-ink font-medium">
        {label}
      </label>
      <input
        id={id}
        value={draft[key]}
        autoComplete="off"
        onChange={(e) => set(key)(e.target.value)}
        inputMode={props.inputMode}
        type={props.type ?? "text"}
        maxLength={props.maxLength}
        disabled={props.disabled}
        placeholder={props.placeholder}
        className={`${INPUT} ${props.className ?? ""}`}
      />
    </div>
  );

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={row ? t("editTitle", { code: row.code }) : t("addTitle")}
      submitLabel={row ? t("save") : t("create")}
      busyLabel={tRecords("saving")}
      busy={busy}
      error={error}
      onSubmit={save}
    >
      {editing ? <p className="text-record text-ink-muted">{t("editHint")}</p> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        {field("code", ids.code, t("columns.code"), {
          maxLength: 20,
          disabled: editing,
          className: "font-mono uppercase",
        })}
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.type} className="text-record text-ink font-medium">
            {t("discountType")}
          </label>
          <SelectInput
            id={ids.type}
            value={draft.type}
            disabled={editing}
            onChange={(e) => set("type")(e.target.value)}
          >
            {PROMO_TYPES.map((value) => (
              <option key={value} value={value}>
                {t(`types.${value}`)}
              </option>
            ))}
          </SelectInput>
        </div>
        {draft.type === "fixed_off"
          ? field("amount", ids.amount, t("amount"), { inputMode: "decimal" })
          : null}
        {draft.type === "percent_off"
          ? field("percent", ids.percent, t("percent"), { inputMode: "decimal" })
          : null}
        {draft.type !== "fixed_off"
          ? field("cap", ids.cap, t("cap"), { inputMode: "decimal", placeholder: t("noLimit") })
          : null}
        {field("min", ids.min, t("minSpend"), { inputMode: "decimal", placeholder: "0" })}
        {field("maxUses", ids.maxUses, t("maxUses"), {
          inputMode: "numeric",
          placeholder: t("noLimit"),
        })}
        {field("perCustomer", ids.perCustomer, t("perCustomer"), { inputMode: "numeric" })}
        {field("budget", ids.budget, t("budget"), {
          inputMode: "decimal",
          placeholder: t("noLimit"),
        })}
        {field("firstOrders", ids.firstOrders, t("firstOrders"), {
          inputMode: "numeric",
          disabled: editing,
          placeholder: t("anyOrder"),
        })}
        {field("starts", ids.starts, t("starts"), { type: "date" })}
        {field("ends", ids.ends, t("ends"), { type: "date" })}
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.zone} className="text-record text-ink font-medium">
            {t("area")}
          </label>
          <SelectInput
            id={ids.zone}
            value={draft.zoneId}
            onChange={(e) => set("zoneId")(e.target.value)}
          >
            <option value="">{t("allAreas")}</option>
            {zones.map((zone) => (
              <option key={zone.id} value={zone.id}>
                {zone.name}
              </option>
            ))}
          </SelectInput>
        </div>
        {field("description", ids.description, t("description"), { maxLength: 120 })}
      </div>
      {editing ? (
        field("reason", ids.reason, t("reason"), { maxLength: 300 })
      ) : (
        <p className="text-record text-ink-muted">{t("abuseNote")}</p>
      )}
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
  readonly onDone: (code: string, paused: boolean) => void;
}): JSX.Element {
  const t = useTranslations("ConsolePromos");
  const tRecords = useTranslations("Records");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const code = row?.code ?? "";
  const resuming = row?.status === "paused";
  return (
    <ConfirmDialog
      open={row !== null}
      onClose={() => {
        setError(null);
        onClose();
      }}
      title={resuming ? t("resumeTitle", { code }) : t("pauseTitle", { code })}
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
          `/api/admin/console/promos/${row.id}/${resuming ? "resume" : "pause"}`,
          { reason },
          tRecords("failed"),
        ).then((result) => {
          setBusy(false);
          if (result.ok) onDone(code, !resuming);
          else setError(result.message);
        });
      }}
    />
  );
}
