"use client";

import type { ConsoleTagRow, ConsoleTagStats, RecordPage } from "@klikgo/core";
import {
  CONSOLE_TAG_TABS,
  PRODUCT_TAG_COLORS,
  PRODUCT_TAG_TYPES,
  type ConsoleTagTab,
  type ProductTagColor,
  type ProductTagType,
} from "@klikgo/types";
import { Button } from "@klikgo/ui";
import { useQueryClient } from "@tanstack/react-query";
import { Archive, Pencil, RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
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

type Page = Wire<RecordPage<ConsoleTagRow, ConsoleTagTab, ConsoleTagStats>>;
type Row = Page["rows"][number];

/** Tag swatches: whole class names so Tailwind keeps them (tokens in packages/config). */
const SWATCH: Record<ProductTagColor, string> = {
  purple: "bg-tag-purple",
  indigo: "bg-tag-indigo",
  sky: "bg-tag-sky",
  green: "bg-tag-green",
  amber: "bg-tag-amber",
  pink: "bg-tag-pink",
  red: "bg-tag-red",
  brown: "bg-tag-brown",
};

const INPUT =
  "rounded-control border-rule-strong bg-sheet text-body text-ink h-tap lg:h-control w-full border px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action";
const TEXTAREA =
  "rounded-control border-rule-strong bg-sheet text-body text-ink min-h-20 w-full border px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action";

/**
 * Admin canvas "Product tags": the tags that power search, filters and badges in the customer
 * app. Admins add, edit, hide and archive them (archive in place of delete, so menus that use a
 * tag keep their history; restoring brings it back everywhere).
 */
export function TagsRecords(): JSX.Element {
  const t = useTranslations("ConsoleTags");
  const tRecords = useTranslations("Records");
  const count = useCount();
  const stamp = useStamp();
  const queryClient = useQueryClient();
  const { toast, show } = useToast();
  const can = useConsoleCan();

  const [tab, setTab] = useState<ConsoleTagTab>("all");
  const [q, setQ] = useState("");
  const [visibility, setVisibility] = useState("");
  const [page, setPage] = useState(1);
  const params = { tab, q, visibility, page };
  const list = useRecords<Page>("tags", params, tRecords("failed"));

  const [viewing, setViewing] = useState<Row | null>(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const [creating, setCreating] = useState(false);
  const [archiving, setArchiving] = useState<Row | null>(null);
  const [restoring, setRestoring] = useState<Row | null>(null);
  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["console-records", "tags"] });
  }, [queryClient]);
  const filter = (apply: () => void) => {
    apply();
    setPage(1);
  };
  const visibilityPill = (row: Row): JSX.Element =>
    row.archivedAt ? (
      <StatusPill tone="muted" label={t("archivedPill")} />
    ) : row.isVisible ? (
      <StatusPill tone="certified" label={t("visible")} />
    ) : (
      <StatusPill tone="awaiting" label={t("hidden")} />
    );

  const data = list.data;
  const stats = data?.stats;
  const columns: Column<Row>[] = [
    { key: "tag", header: t("columns.tag"), cell: (row) => <TagName row={row} /> },
    {
      key: "slug",
      header: t("columns.slug"),
      card: true,
      cell: (row) => <span className="text-label text-ink-muted font-mono">{row.slug}</span>,
    },
    { key: "type", header: t("columns.type"), card: true, cell: (row) => t(`types.${row.type}`) },
    {
      key: "products",
      header: t("columns.products"),
      numeric: true,
      card: true,
      cell: (row) => count(row.products),
    },
    {
      key: "merchants",
      header: t("columns.merchants"),
      numeric: true,
      card: true,
      cell: (row) => count(row.merchants),
    },
    { key: "visibility", header: t("columns.visibility"), cell: visibilityPill },
    {
      key: "updated",
      header: t("columns.updated"),
      card: true,
      cell: (row) => <span className="whitespace-nowrap">{stamp(row.updatedAt)}</span>,
    },
  ];

  return (
    <div className="flex flex-col gap-4 lg:gap-6" data-testid="console-tags">
      {toast}
      <RecordHeader
        title={t("title")}
        lead={t("lead")}
        exportHref={recordsUrl("/api/admin/console/tags/export", params)}
        createLabel={can("tags.create") ? t("create") : undefined}
        onCreate={can("tags.create") ? () => setCreating(true) : undefined}
      />
      {stats ? (
        <KpiGrid
          label={t("kpis")}
          items={[
            {
              label: t("kpi.total"),
              value: count(stats.total),
              note: t("kpi.addedThisMonth", { count: stats.addedThisMonth }),
              tone: stats.addedThisMonth > 0 ? "good" : "neutral",
            },
            {
              label: t("kpi.tagged"),
              value: count(stats.taggedProducts),
              note:
                stats.allProducts > 0
                  ? t("kpi.ofProducts", {
                      share: Math.round((stats.taggedProducts / stats.allProducts) * 100),
                    })
                  : t("kpi.noProducts"),
            },
            {
              label: t("kpi.hidden"),
              value: count(stats.hidden),
              note: t("kpi.hiddenNote"),
            },
            {
              label: t("kpi.mostUsed"),
              value: stats.mostUsed?.name ?? "—",
              note: stats.mostUsed
                ? t("kpi.onProducts", { count: stats.mostUsed.products })
                : t("kpi.noneUsed"),
            },
          ]}
        />
      ) : null}
      <RecordPanel busy={list.isFetching && !list.isPending}>
        <RecordTabs
          label={t("tabsLabel")}
          current={tab}
          onSelect={(id) => filter(() => setTab(id))}
          tabs={CONSOLE_TAG_TABS.map((id) => ({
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
            label={t("columns.visibility")}
            value={visibility}
            onChange={(value) => filter(() => setVisibility(value))}
            options={[
              { value: "", label: t("anyVisibility") },
              { value: "visible", label: t("visible") },
              { value: "hidden", label: t("hidden") },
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
              title={(row) => <TagName row={row} />}
              status={visibilityPill}
              empty={q || visibility ? t("emptyFiltered") : t(`empty.${tab}`)}
              actions={{
                name: (row) => row.name,
                onView: setViewing,
                onEdit: can("tags.edit") ? setEditing : undefined,
                onDelete: can("tags.delete") ? setArchiving : undefined,
                deleteLabel: t("archive"),
                deleteIcon: Archive,
                can: (_action, row) => row.archivedAt === null,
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
          viewing ? (
            viewing.archivedAt ? (
              <>
                <Button variant="secondary" className={DESK} onClick={() => setViewing(null)}>
                  {tRecords("close")}
                </Button>
                <Button
                  className={DESK}
                  onClick={() => {
                    setRestoring(viewing);
                    setViewing(null);
                  }}
                >
                  <RotateCcw aria-hidden className="size-4" />
                  {t("restore")}
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant="secondary"
                  className={DESK}
                  onClick={() => {
                    setArchiving(viewing);
                    setViewing(null);
                  }}
                >
                  <Archive aria-hidden className="size-4" />
                  {t("archive")}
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
            )
          ) : null
        }
      >
        {viewing ? (
          <DetailGrid
            items={[
              { label: t("columns.slug"), value: viewing.slug },
              { label: t("columns.type"), value: t(`types.${viewing.type}`) },
              { label: t("color"), value: <Swatch color={viewing.color} label /> },
              { label: t("columns.visibility"), value: visibilityPill(viewing) },
              { label: t("columns.products"), value: count(viewing.products) },
              { label: t("columns.merchants"), value: count(viewing.merchants) },
              { label: t("columns.updated"), value: stamp(viewing.updatedAt) },
              { label: t("description"), value: viewing.description ?? t("noDescription") },
            ]}
          />
        ) : null}
      </RecordDrawer>
      <TagFormDialog
        open={creating || editing !== null}
        row={editing}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
        onSaved={(name, added) => {
          setCreating(false);
          setEditing(null);
          refresh();
          show(added ? t("added", { name }) : t("saved", { name }));
        }}
      />
      <TagStateDialog
        row={archiving}
        action="archive"
        onClose={() => setArchiving(null)}
        onDone={(name) => {
          setArchiving(null);
          refresh();
          show(t("archived", { name }));
        }}
      />
      <TagStateDialog
        row={restoring}
        action="restore"
        onClose={() => setRestoring(null)}
        onDone={(name) => {
          setRestoring(null);
          refresh();
          show(t("restored", { name }));
        }}
      />
    </div>
  );
}

function Swatch({
  color,
  label = false,
}: {
  readonly color: ProductTagColor;
  readonly label?: boolean;
}): JSX.Element {
  const t = useTranslations("ConsoleTags");
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden className={`inline-block size-3 shrink-0 rounded-full ${SWATCH[color]}`} />
      {label ? t(`colors.${color}`) : null}
    </span>
  );
}

function TagName({ row }: { readonly row: Row }): JSX.Element {
  return (
    <span className="flex items-center gap-2.5">
      <Swatch color={row.color} />
      <span className="font-semibold">{row.name}</span>
    </span>
  );
}

interface TagDraft {
  name: string;
  slug: string;
  type: ProductTagType;
  color: ProductTagColor;
  visible: "yes" | "no";
  description: string;
}

const EMPTY_TAG: TagDraft = {
  name: "",
  slug: "",
  type: "cuisine",
  color: "purple",
  visible: "yes",
  description: "",
};

function draftOf(row: Row | null): TagDraft {
  if (!row) return EMPTY_TAG;
  return {
    name: row.name,
    slug: row.slug,
    type: row.type,
    color: row.color,
    visible: row.isVisible ? "yes" : "no",
    description: row.description ?? "",
  };
}

/** Add a tag (row null) or edit one; only the fields that changed are sent on edit. */
function TagFormDialog({
  open,
  row,
  onClose,
  onSaved,
}: {
  readonly open: boolean;
  readonly row: Row | null;
  readonly onClose: () => void;
  readonly onSaved: (name: string, added: boolean) => void;
}): JSX.Element {
  const t = useTranslations("ConsoleTags");
  const tRecords = useTranslations("Records");
  const ids = {
    name: useId(),
    slug: useId(),
    slugHint: useId(),
    type: useId(),
    visible: useId(),
    description: useId(),
  };
  const [draft, setDraft] = useState<TagDraft>(EMPTY_TAG);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Start from the tag being edited (or a blank form) each time the dialog opens.
  const [seen, setSeen] = useState<{ open: boolean; row: Row | null }>({ open: false, row: null });
  if (seen.open !== open || seen.row !== row) {
    setSeen({ open, row });
    setDraft(draftOf(row));
    setError(null);
  }
  const set = <K extends keyof TagDraft>(key: K, value: TagDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  const save = () => {
    const fields = {
      name: draft.name.trim(),
      slug: draft.slug.trim().toLowerCase(),
      type: draft.type,
      color: draft.color,
      isVisible: draft.visible === "yes",
      description: draft.description.trim(),
    };
    setBusy(true);
    setError(null);
    const request = row
      ? requestJson<unknown>(
          "PATCH",
          `/api/admin/console/tags/${row.id}`,
          {
            ...(fields.name !== row.name ? { name: fields.name } : {}),
            ...(fields.slug && fields.slug !== row.slug ? { slug: fields.slug } : {}),
            ...(fields.type !== row.type ? { type: fields.type } : {}),
            ...(fields.color !== row.color ? { color: fields.color } : {}),
            ...(fields.isVisible !== row.isVisible ? { isVisible: fields.isVisible } : {}),
            ...(fields.description !== (row.description ?? "")
              ? { description: fields.description === "" ? null : fields.description }
              : {}),
          },
          tRecords("failed"),
        )
      : requestJson<unknown>("POST", "/api/admin/console/tags", fields, tRecords("failed"));
    void request.then((result) => {
      setBusy(false);
      if (result.ok) onSaved(fields.name, row === null);
      else setError(result.message);
    });
  };

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={row ? t("editTitle", { name: row.name }) : t("addTitle")}
      submitLabel={t("save")}
      busyLabel={tRecords("saving")}
      busy={busy}
      error={error}
      onSubmit={save}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.name} className="text-record text-ink font-medium">
            {t("name")}
          </label>
          <input
            id={ids.name}
            value={draft.name}
            maxLength={40}
            autoComplete="off"
            onChange={(e) => set("name", e.target.value)}
            className={INPUT}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.slug} className="text-record text-ink font-medium">
            {t("columns.slug")}
          </label>
          <input
            id={ids.slug}
            value={draft.slug}
            maxLength={48}
            autoComplete="off"
            aria-describedby={ids.slugHint}
            onChange={(e) => set("slug", e.target.value)}
            className={`${INPUT} font-mono`}
          />
          <p id={ids.slugHint} className="text-label text-ink-muted">
            {t("slugHint")}
          </p>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.type} className="text-record text-ink font-medium">
            {t("columns.type")}
          </label>
          <SelectInput
            id={ids.type}
            value={draft.type}
            onChange={(e) => set("type", e.target.value as ProductTagType)}
          >
            {PRODUCT_TAG_TYPES.map((value) => (
              <option key={value} value={value}>
                {t(`types.${value}`)}
              </option>
            ))}
          </SelectInput>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.visible} className="text-record text-ink font-medium">
            {t("columns.visibility")}
          </label>
          <SelectInput
            id={ids.visible}
            value={draft.visible}
            onChange={(e) => set("visible", e.target.value === "no" ? "no" : "yes")}
          >
            <option value="yes">{t("visibleOption")}</option>
            <option value="no">{t("hiddenOption")}</option>
          </SelectInput>
        </div>
      </div>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="text-record text-ink mb-1.5 font-medium">{t("color")}</legend>
        <div className="flex flex-wrap gap-2">
          {PRODUCT_TAG_COLORS.map((color) => (
            <label key={color} className="relative inline-flex cursor-pointer">
              <input
                type="radio"
                name="tag-color"
                value={color}
                checked={draft.color === color}
                onChange={() => set("color", color)}
                className="peer sr-only"
              />
              <span
                aria-hidden
                className={`size-tap lg:size-control peer-checked:ring-ink peer-focus-visible:outline-action inline-block rounded-full ring-offset-2 peer-checked:ring-2 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 ${SWATCH[color]}`}
              />
              <span className="sr-only">{t(`colors.${color}`)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.description} className="text-record text-ink font-medium">
          {t("description")}
        </label>
        <textarea
          id={ids.description}
          value={draft.description}
          maxLength={200}
          onChange={(e) => set("description", e.target.value)}
          className={TEXTAREA}
        />
      </div>
    </FormDialog>
  );
}

function TagStateDialog({
  row,
  action,
  onClose,
  onDone,
}: {
  readonly row: Row | null;
  readonly action: "archive" | "restore";
  readonly onClose: () => void;
  readonly onDone: (name: string) => void;
}): JSX.Element {
  const t = useTranslations("ConsoleTags");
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
      title={t(`${action}Title`, { name })}
      body={
        action === "archive" ? t("archiveBody", { count: row?.products ?? 0 }) : t("restoreBody")
      }
      confirmLabel={t(action)}
      tone={action === "restore" ? "safe" : "danger"}
      icon={action === "restore" ? RotateCcw : Archive}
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
          `/api/admin/console/tags/${row.id}/${action}`,
          { reason },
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
