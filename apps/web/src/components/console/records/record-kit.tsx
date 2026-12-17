"use client";

import { Button, cn } from "@klikgo/ui";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Pencil,
  Plus,
  Search,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  useEffect,
  useId,
  useState,
  type JSX,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";

/*
 * The console's records kit (admin canvas Orders, Sales, Riders, Merchants, Payouts): a page
 * header with Export CSV and Create, KPI cards, tabs with counts, search and filters, a table on
 * the desk and labelled cards on phones, and pagination. Drawers and dialogs live in
 * record-dialogs.tsx. Buttons stay action blue; the purple accent marks the current tab only.
 */

export const PANEL = "rounded-panel border-rule bg-sheet min-w-0 border";
/** Desk-sized controls from lg up, phone-sized below. */
export const DESK = "lg:h-control lg:min-h-control";

export function localeTag(locale: string): string {
  return locale === "fil" ? "fil-PH" : "en-PH";
}

/** Whole numbers with the locale's separators ("3,214"). */
export function useCount(): (value: number) => string {
  const locale = useLocale();
  const format = new Intl.NumberFormat(localeTag(locale));
  return (value) => format.format(value);
}

/** Philippine date and time for a record ("Dec 16, 1:09 PM"). */
export function useStamp(): (iso: string | null) => string {
  const locale = useLocale();
  const format = new Intl.DateTimeFormat(localeTag(locale), {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  return (iso) => (iso ? format.format(new Date(iso)) : "—");
}

export function RecordHeader({
  title,
  lead,
  exportHref,
  createLabel,
  onCreate,
  extra,
}: {
  readonly title: string;
  readonly lead: string;
  /** Secondary links beside Export (the live board from Orders). */
  readonly extra?: ReactNode;
  readonly exportHref?: string | undefined;
  readonly createLabel?: string | undefined;
  readonly onCreate?: (() => void) | undefined;
}): JSX.Element {
  const t = useTranslations("Records");
  return (
    <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="font-heading text-ink text-[length:var(--text-document)] leading-tight font-bold tracking-tight lg:text-[length:var(--text-issue)]">
          {title}
        </h1>
        <p className="text-lede text-ink-muted max-w-prose">{lead}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2 max-lg:flex-row-reverse">
        {extra}
        {exportHref ? (
          <a
            href={exportHref}
            download
            aria-label={t("export")}
            className={cn(
              "rounded-control border-rule bg-sheet text-ink hover:border-rule-strong hover:bg-sheet-alt h-tap min-h-tap text-body max-lg:w-tap inline-flex items-center justify-center gap-2 border px-4 font-semibold max-lg:px-0",
              DESK,
            )}
          >
            <Download aria-hidden className="size-[18px]" />
            <span className="max-lg:sr-only">{t("export")}</span>
          </a>
        ) : null}
        {createLabel && onCreate ? (
          <Button className={cn(DESK, "max-lg:flex-1")} onClick={onCreate}>
            <Plus aria-hidden className="size-[18px]" />
            {createLabel}
          </Button>
        ) : null}
      </div>
    </header>
  );
}

export type KpiTone = "good" | "bad" | "neutral";

const TONE_TEXT: Record<KpiTone, string> = {
  good: "text-certified",
  bad: "text-awaiting",
  neutral: "text-ink-muted",
};

export interface KpiItem {
  readonly label: string;
  readonly value: string;
  readonly note?: string | undefined;
  readonly tone?: KpiTone | undefined;
}

/** Four headline figures (two per row on phones). */
export function KpiGrid({
  label,
  items,
}: {
  readonly label: string;
  readonly items: readonly KpiItem[];
}): JSX.Element {
  return (
    <section aria-label={label} className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
      {items.map((item) => (
        <div key={item.label} className={cn(PANEL, "flex flex-col gap-1 p-4 lg:p-5")}>
          <p className="text-body text-ink-muted">{item.label}</p>
          <p className="font-heading text-ink text-[length:var(--text-title)] leading-tight font-bold tabular-nums lg:text-[length:var(--text-document)]">
            {item.value}
          </p>
          {item.note ? (
            <p className={cn("text-label font-semibold", TONE_TEXT[item.tone ?? "neutral"])}>
              {item.note}
            </p>
          ) : null}
        </div>
      ))}
    </section>
  );
}

export interface StageItem {
  readonly label: string;
  readonly value: number;
  /** A dot colour class (`bg-…`) so each stage reads apart; the label carries the meaning. */
  readonly dot: string;
}

/** The order pipeline at a glance: a strip on the desk, a two-column grid on phones. */
export function StageStrip({
  label,
  items,
}: {
  readonly label: string;
  readonly items: readonly StageItem[];
}): JSX.Element {
  const count = useCount();
  return (
    <section aria-label={label} className={cn(PANEL, "overflow-hidden")}>
      <dl className="grid grid-cols-2 lg:grid-cols-6">
        {items.map((item) => (
          <div
            key={item.label}
            className="border-rule flex flex-col-reverse gap-1 p-4 max-lg:nth-[n+3]:border-t lg:border-l lg:first:border-l-0"
          >
            <dd className="font-heading text-title text-ink font-bold tabular-nums">
              {count(item.value)}
            </dd>
            <dt className="text-record text-ink-muted inline-flex items-center gap-2">
              <span aria-hidden className={cn("size-2 rounded-full", item.dot)} />
              {item.label}
            </dt>
          </div>
        ))}
      </dl>
    </section>
  );
}

export interface RecordTab<Id extends string> {
  readonly id: Id;
  readonly label: string;
  readonly count: number | undefined;
}

/** Tabs with their counts. The current one carries the purple accent (never a button fill). */
export function RecordTabs<Id extends string>({
  label,
  tabs,
  current,
  onSelect,
}: {
  readonly label: string;
  readonly tabs: readonly RecordTab<Id>[];
  readonly current: Id;
  readonly onSelect: (id: Id) => void;
}): JSX.Element {
  const count = useCount();
  return (
    <div role="tablist" aria-label={label} className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
      {tabs.map((tab) => {
        const selected = tab.id === current;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onSelect(tab.id)}
            className={cn(
              "rounded-control text-body h-tap min-h-tap inline-flex shrink-0 items-center gap-2 border px-3 font-semibold whitespace-nowrap transition-colors",
              DESK,
              selected
                ? "border-aura-ring bg-aura-wash text-aura-strong"
                : "text-ink-muted hover:text-ink border-transparent",
            )}
          >
            {tab.label}
            {tab.count === undefined ? null : (
              <span className="text-label font-medium tabular-nums">{count(tab.count)}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** A search box that reports after the person pauses typing (one request per pause). */
export function SearchBox({
  label,
  placeholder,
  value,
  onChange,
}: {
  readonly label: string;
  readonly placeholder: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
}): JSX.Element {
  const id = useId();
  const [draft, setDraft] = useState(value);
  // A reset from outside (clearing filters) replaces what is typed (React's "adjust state on
  // prop change" pattern, without an effect).
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setDraft(value);
  }
  useEffect(() => {
    if (draft === value) return undefined;
    const timer = setTimeout(() => onChange(draft), 300);
    return () => clearTimeout(timer);
  }, [draft, value, onChange]);
  return (
    <div className="relative min-w-0 flex-1">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Search
        aria-hidden
        className="text-ink-muted pointer-events-none absolute top-1/2 left-3 size-[18px] -translate-y-1/2"
      />
      <input
        id={id}
        type="search"
        autoComplete="off"
        maxLength={64}
        value={draft}
        placeholder={placeholder}
        onChange={(event) => setDraft(event.target.value)}
        className={cn(SELECT, "pl-10")}
      />
    </div>
  );
}

const SELECT =
  "h-tap min-h-tap lg:h-control lg:min-h-control w-full rounded-control border border-rule-strong bg-sheet px-3 text-body text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action placeholder:text-ink-faint aria-invalid:border-seal disabled:bg-sheet-alt";

/** A native select styled like the console's inputs. */
export function SelectInput({
  className,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>): JSX.Element {
  return <select className={cn(SELECT, className)} {...props} />;
}

export interface FilterOption {
  readonly value: string;
  readonly label: string;
}

/** A labelled filter (the label is visible to screen readers; the "All …" option says it too). */
export function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  readonly label: string;
  readonly value: string;
  readonly options: readonly FilterOption[];
  readonly onChange: (value: string) => void;
}): JSX.Element {
  const id = useId();
  return (
    <div className="min-w-0 sm:w-48">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <SelectInput id={id} value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </SelectInput>
    </div>
  );
}

/** Search and filters on one row on the desk, stacked on phones. */
export function Toolbar({ children }: { readonly children: ReactNode }): JSX.Element {
  return <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">{children}</div>;
}

export interface Column<Row> {
  readonly key: string;
  readonly header: string;
  readonly cell: (row: Row) => ReactNode;
  /** Right-aligned figures (pesos, counts). */
  readonly numeric?: boolean;
  /** Shown as a labelled field on the phone card (the title and status have their own slots). */
  readonly card?: boolean;
}

export interface RowActionsSpec<Row> {
  readonly name: (row: Row) => string;
  readonly onView?: ((row: Row) => void) | undefined;
  readonly onEdit?: ((row: Row) => void) | undefined;
  readonly onDelete?: ((row: Row) => void) | undefined;
  /** Hide an action for a row (a delivered order cannot be cancelled). */
  readonly can?: ((action: "edit" | "delete", row: Row) => boolean) | undefined;
  readonly deleteLabel?: string | undefined;
  /** The icon for the hold action when it isn't a delete (pause, archive); defaults to a bin. */
  readonly deleteIcon?: LucideIcon | undefined;
}

/**
 * The list body: a table from lg up and a card per row below it. The card shows the title and
 * status on top, the `card` columns as label/value pairs, then View / Edit / Delete.
 */
export function RecordList<Row>({
  caption,
  columns,
  rows,
  rowKey,
  title,
  status,
  actions,
  empty,
}: {
  readonly caption: string;
  readonly columns: readonly Column<Row>[];
  readonly rows: readonly Row[];
  readonly rowKey: (row: Row) => string;
  readonly title: (row: Row) => ReactNode;
  readonly status?: ((row: Row) => ReactNode) | undefined;
  readonly actions?: RowActionsSpec<Row> | undefined;
  readonly empty: string;
}): JSX.Element {
  const t = useTranslations("Records");
  if (rows.length === 0) {
    return (
      <p className="text-body text-ink-muted border-rule border-t px-4 py-8 text-center">{empty}</p>
    );
  }
  return (
    <>
      <div className="hidden overflow-x-auto lg:block">
        <table className="text-record w-full border-collapse text-left">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-rule border-t">
              {columns.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  className={cn(
                    "text-label text-ink-muted px-4 py-3 font-semibold tracking-wider uppercase",
                    column.numeric && "text-right",
                  )}
                >
                  {column.header}
                </th>
              ))}
              {actions ? (
                <th scope="col" className="text-label text-ink-muted px-4 py-3 text-right">
                  <span className="font-semibold tracking-wider uppercase">{t("actions")}</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={rowKey(row)} className="border-rule hover:bg-sheet-alt border-t">
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={cn(
                      "text-ink px-4 py-3 align-middle",
                      column.numeric && "text-right tabular-nums",
                    )}
                  >
                    {column.cell(row)}
                  </td>
                ))}
                {actions ? (
                  <td className="px-4 py-3">
                    <IconActions row={row} spec={actions} />
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="flex flex-col gap-3 lg:hidden" aria-label={caption}>
        {rows.map((row) => (
          <li key={rowKey(row)} className={cn(PANEL, "flex flex-col gap-3 p-4")}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 font-semibold">{title(row)}</div>
              {status ? <div className="shrink-0">{status(row)}</div> : null}
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
              {columns
                .filter((column) => column.card)
                .map((column) => (
                  <div key={column.key} className="flex min-w-0 flex-col">
                    <dt className="text-label text-ink-muted font-semibold tracking-wider uppercase">
                      {column.header}
                    </dt>
                    <dd className="text-record text-ink min-w-0 break-words">{column.cell(row)}</dd>
                  </div>
                ))}
            </dl>
            {actions ? <CardActions row={row} spec={actions} /> : null}
          </li>
        ))}
      </ul>
    </>
  );
}

function allowed<Row>(spec: RowActionsSpec<Row>, action: "edit" | "delete", row: Row): boolean {
  return spec.can ? spec.can(action, row) : true;
}

const ICON_BUTTON =
  "rounded-control border-rule text-ink-muted hover:border-rule-strong hover:text-ink size-tap lg:size-control inline-flex items-center justify-center border transition-colors";

function IconActions<Row>({
  row,
  spec,
}: {
  readonly row: Row;
  readonly spec: RowActionsSpec<Row>;
}): JSX.Element {
  const t = useTranslations("Records");
  const name = spec.name(row);
  const items: {
    key: string;
    icon: LucideIcon;
    label: string;
    run: () => void;
    danger?: boolean;
  }[] = [];
  if (spec.onView)
    items.push({ key: "view", icon: Eye, label: t("view"), run: () => spec.onView?.(row) });
  if (spec.onEdit && allowed(spec, "edit", row))
    items.push({ key: "edit", icon: Pencil, label: t("edit"), run: () => spec.onEdit?.(row) });
  if (spec.onDelete && allowed(spec, "delete", row))
    items.push({
      key: "delete",
      icon: spec.deleteIcon ?? Trash2,
      label: spec.deleteLabel ?? t("delete"),
      run: () => spec.onDelete?.(row),
      danger: true,
    });
  return (
    <div className="flex justify-end gap-2">
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          aria-label={`${item.label}: ${name}`}
          title={item.label}
          onClick={item.run}
          className={cn(ICON_BUTTON, item.danger && "text-seal hover:border-seal hover:text-seal")}
        >
          <item.icon aria-hidden className="size-4" />
        </button>
      ))}
    </div>
  );
}

function CardActions<Row>({
  row,
  spec,
}: {
  readonly row: Row;
  readonly spec: RowActionsSpec<Row>;
}): JSX.Element {
  const t = useTranslations("Records");
  const name = spec.name(row);
  const DeleteIcon = spec.deleteIcon ?? Trash2;
  return (
    <div className="border-rule flex gap-2 border-t pt-3">
      {spec.onView ? (
        <Button
          variant="secondary"
          className="flex-1"
          aria-label={`${t("view")}: ${name}`}
          onClick={() => spec.onView?.(row)}
        >
          <Eye aria-hidden className="size-4" />
          {t("view")}
        </Button>
      ) : null}
      {spec.onEdit && allowed(spec, "edit", row) ? (
        <Button
          variant="secondary"
          className="flex-1"
          aria-label={`${t("edit")}: ${name}`}
          onClick={() => spec.onEdit?.(row)}
        >
          <Pencil aria-hidden className="size-4" />
          {t("edit")}
        </Button>
      ) : null}
      {spec.onDelete && allowed(spec, "delete", row) ? (
        <button
          type="button"
          aria-label={`${spec.deleteLabel ?? t("delete")}: ${name}`}
          onClick={() => spec.onDelete?.(row)}
          className={cn(ICON_BUTTON, "text-seal hover:border-seal hover:text-seal")}
        >
          <DeleteIcon aria-hidden className="size-4" />
        </button>
      ) : null}
    </div>
  );
}

/** "Showing 1 to 20 of 3,214 orders" with previous / page numbers / next. */
export function Pagination({
  page,
  pageSize,
  total,
  noun,
  onPage,
}: {
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly noun: string;
  readonly onPage: (page: number) => void;
}): JSX.Element | null {
  const t = useTranslations("Records");
  const count = useCount();
  if (total === 0) return null;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  const numbers = pageNumbers(page, pages);
  return (
    <nav
      aria-label={t("pages")}
      className="border-rule flex flex-col items-center gap-3 border-t px-4 py-3 sm:flex-row sm:justify-between"
    >
      <p className="text-record text-ink-muted" aria-live="polite">
        {t("showing", { from: count(from), to: count(to), total: count(total), noun })}
      </p>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label={t("previous")}
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
          className={cn(ICON_BUTTON, "disabled:opacity-40")}
        >
          <ChevronLeft aria-hidden className="size-4" />
        </button>
        {numbers.map((value, index) =>
          value === null ? (
            <span key={`gap-${String(index)}`} aria-hidden className="text-ink-muted px-1">
              …
            </span>
          ) : (
            <button
              key={value}
              type="button"
              aria-current={value === page ? "page" : undefined}
              aria-label={t("page", { page: value })}
              onClick={() => onPage(value)}
              className={cn(
                "rounded-control text-record size-tap lg:size-control inline-flex items-center justify-center font-semibold tabular-nums",
                value === page
                  ? "border-aura-ring bg-aura-wash text-aura-strong border"
                  : "text-ink-muted hover:text-ink",
              )}
            >
              {value}
            </button>
          ),
        )}
        <button
          type="button"
          aria-label={t("next")}
          disabled={page >= pages}
          onClick={() => onPage(page + 1)}
          className={cn(ICON_BUTTON, "disabled:opacity-40")}
        >
          <ChevronRight aria-hidden className="size-4" />
        </button>
      </div>
    </nav>
  );
}

/** Up to five page numbers around the current one, with gaps (null) to the first and last. */
export function pageNumbers(page: number, pages: number): (number | null)[] {
  if (pages <= 5) return Array.from({ length: pages }, (_, index) => index + 1);
  const start = Math.max(1, Math.min(page - 1, pages - 3));
  const middle = [start, start + 1, start + 2].filter((value) => value <= pages);
  const out: (number | null)[] = [];
  if (middle[0] !== 1) out.push(1, ...(middle[0] === 2 ? [] : [null]));
  out.push(...middle);
  const last = middle.at(-1) ?? 1;
  if (last < pages) out.push(...(last === pages - 1 ? [] : [null]), pages);
  return out;
}

/** The list's frame: tabs and filters above, the table, pagination below. */
export function RecordPanel({
  busy,
  children,
}: {
  readonly busy: boolean;
  readonly children: ReactNode;
}): JSX.Element {
  return (
    <section
      aria-busy={busy}
      className={cn(
        PANEL,
        "flex flex-col gap-3 p-3 transition-opacity lg:p-4",
        busy && "opacity-70",
      )}
    >
      {children}
    </section>
  );
}

/** Loading and failure states shared by every list. */
export function RecordState({
  pending,
  error,
  onRetry,
}: {
  readonly pending: boolean;
  readonly error: Error | null;
  readonly onRetry: () => void;
}): JSX.Element | null {
  const t = useTranslations("Records");
  if (pending) {
    return (
      <p role="status" className="text-body text-ink-muted px-1 py-6">
        {t("loading")}
      </p>
    );
  }
  if (error) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3 px-1 py-6">
        <p className="text-body text-ink">{error.message}</p>
        <Button variant="secondary" className={DESK} onClick={onRetry}>
          {t("retry")}
        </Button>
      </div>
    );
  }
  return null;
}
