"use client";

import type { FeatureFlagView, PointsAdminSummary } from "@klikgo/core";
import {
  SETTING_GROUPS,
  settingGroupOf,
  shownValue,
  storedValue,
  type SettingField,
  type SettingGroup,
} from "@klikgo/types";
import { Button, cn } from "@klikgo/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState, type JSX } from "react";
import type { Wire } from "@/components/admin/wire";
import { fetchData, requestJson } from "@/lib/post-json";
import { StatusPill } from "./records/labels";
import { useToast } from "./records/record-dialogs";
import {
  DESK,
  KpiGrid,
  PANEL,
  RecordHeader,
  RecordState,
  SearchBox,
  SelectInput,
  useCount,
} from "./records/record-kit";
import { TOOL_INPUT } from "./tool-fields";
import { matchesQuery } from "./tool-lists";

type Flag = Wire<FeatureFlagView>;
type Rollout = Readonly<Record<string, unknown>>;

/** What each field shows: numbers in screen units, a choice, or a set of choices. */
type FieldValue = string | readonly string[];

function initialValues(group: SettingGroup | null, rollout: Rollout): Record<string, FieldValue> {
  if (!group) {
    return Object.fromEntries(
      Object.entries(rollout).map(([key, value]) => [key, String(value)] as const),
    );
  }
  return Object.fromEntries(
    group.fields.map((field): readonly [string, FieldValue] => {
      const value = rollout[field.key];
      if (field.kind === "choices") {
        const list: readonly unknown[] = Array.isArray(value) ? (value as unknown[]) : [];
        return [field.key, list.map((item) => String(item))];
      }
      if (field.kind === "choice") return [field.key, typeof value === "string" ? value : ""];
      return [field.key, typeof value === "number" ? String(shownValue(field.stored, value)) : ""];
    }),
  );
}

/** The rollout object to save: the flag's other keys kept, known fields converted back. */
function rolloutOf(
  group: SettingGroup | null,
  rollout: Rollout,
  values: Readonly<Record<string, FieldValue>>,
): Record<string, unknown> {
  if (!group) {
    // Unknown flags: numbers stay numbers; everything else (e.g. "accept") stays text.
    return Object.fromEntries(
      Object.entries(values).map(([key, value]) => {
        const text = String(value);
        return [key, text.trim() !== "" && Number.isFinite(Number(text)) ? Number(text) : text];
      }),
    );
  }
  const next: Record<string, unknown> = { ...rollout };
  for (const field of group.fields) {
    const value = values[field.key];
    if (field.kind === "number") {
      const text = typeof value === "string" ? value.trim() : "";
      const number = Number(text);
      // A blank or non-number is sent as is so the server explains what is wrong.
      next[field.key] =
        text !== "" && Number.isFinite(number) ? storedValue(field.stored, number) : text;
    } else next[field.key] = value;
  }
  return next;
}

/**
 * Console "Settings" (Phase 14.2f restyle of 14.6): the business numbers in the units people
 * think in (pesos, minutes, percent, km), then the other switches, each on its own card with
 * an index on the desk. The server checks every known setting before saving and applies it
 * within seconds. Full admins only (the page says so to anyone else).
 */
export function SettingsRecords(): JSX.Element {
  const t = useTranslations("Ops.settings");
  const tTools = useTranslations("ConsoleTools.settings");
  const tOps = useTranslations("Ops");
  const count = useCount();
  const { toast, show } = useToast();
  const [q, setQ] = useState("");
  const flags = useQuery({
    queryKey: ["ops-flags"],
    queryFn: () => fetchData<Flag[]>("/api/admin/settings/flags", tOps("failed")),
  });
  const header = <RecordHeader title={t("title")} lead={t("lead")} />;
  if (!flags.data) {
    return (
      <div className="flex flex-col gap-4 lg:gap-6" data-testid="console-settings">
        {header}
        <RecordState
          pending={flags.isPending}
          error={flags.isError ? flags.error : null}
          onRetry={() => void flags.refetch()}
        />
      </div>
    );
  }

  const titleOf = (flag: Flag): string =>
    t.has(`groups.${flag.key}.title`) ? t(`groups.${flag.key}.title`) : flag.key;
  const helpOf = (flag: Flag): string | null =>
    t.has(`groups.${flag.key}.help`)
      ? t(`groups.${flag.key}.help`)
      : t.has(`flagHelp.${flag.key}`)
        ? t(`flagHelp.${flag.key}`)
        : flag.description;
  const byKey = new Map(flags.data.map((flag) => [flag.key, flag]));
  const known = SETTING_GROUPS.flatMap((group) => {
    const flag = byKey.get(group.flag);
    return flag ? [{ group, flag }] : [];
  });
  const others = flags.data.filter((flag) => !settingGroupOf(flag.key));
  const shown = (flag: Flag): boolean => matchesQuery(q, [titleOf(flag), helpOf(flag), flag.key]);
  const knownShown = known.filter(({ flag }) => shown(flag));
  const othersShown = others.filter(shown);
  const switches = flags.data.filter((flag) => settingGroupOf(flag.key)?.switchable ?? true);
  const on = switches.filter((flag) => flag.enabled).length;

  return (
    <div className="flex flex-col gap-4 lg:gap-6" data-testid="console-settings">
      {toast}
      {header}
      <KpiGrid
        label={tTools("kpis")}
        items={[
          {
            label: tTools("kpi.business"),
            value: count(known.length),
            note: tTools("kpi.businessNote"),
          },
          {
            label: tTools("kpi.switches"),
            value: count(others.length),
            note: tTools("kpi.switchesNote"),
          },
          {
            label: tTools("kpi.on"),
            value: count(on),
            note: tTools("kpi.onNote", { total: switches.length }),
          },
          {
            label: tTools("kpi.off"),
            value: count(switches.length - on),
            note: tTools("kpi.offNote"),
          },
        ]}
      />
      {flags.data.length === 0 ? (
        <p className={cn(PANEL, "text-body text-ink-muted p-6 text-center")}>{t("empty")}</p>
      ) : (
        <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[14rem_minmax(0,1fr)] lg:items-start lg:gap-6">
          <nav
            aria-label={tTools("index")}
            className={cn(PANEL, "hidden flex-col gap-1 p-3 lg:sticky lg:top-24 lg:flex")}
          >
            <p className="text-label text-ink-muted px-2 pb-1 font-semibold tracking-wider uppercase">
              {tTools("index")}
            </p>
            {knownShown.map(({ flag }) => (
              <a
                key={flag.key}
                href={`#flag-${flag.key}`}
                className="rounded-control text-record text-ink-muted hover:bg-sheet-alt hover:text-ink px-2 py-1.5"
              >
                {titleOf(flag)}
              </a>
            ))}
            {othersShown.length > 0 ? (
              <a
                href="#other-switches"
                className="rounded-control text-record text-ink-muted hover:bg-sheet-alt hover:text-ink px-2 py-1.5"
              >
                {t("otherTitle")}
              </a>
            ) : null}
          </nav>
          <div className="flex min-w-0 flex-col gap-4">
            <SearchBox
              label={tTools("search")}
              placeholder={tTools("searchPlaceholder")}
              value={q}
              onChange={setQ}
            />
            {knownShown.length + othersShown.length === 0 ? (
              <p className={cn(PANEL, "text-body text-ink-muted p-6 text-center")}>
                {tTools("emptyFiltered")}
              </p>
            ) : null}
            {knownShown.length > 0 ? (
              <ul className="flex flex-col gap-4">
                {knownShown.map(({ group, flag }) => (
                  <FlagCard
                    key={flag.key}
                    flag={flag}
                    group={group}
                    title={titleOf(flag)}
                    help={helpOf(flag)}
                    onSaved={() => show(tTools("saved", { name: titleOf(flag) }))}
                  />
                ))}
              </ul>
            ) : null}
            {othersShown.length > 0 ? (
              <section aria-labelledby="other-switches" className="flex flex-col gap-3">
                <h2
                  id="other-switches"
                  className="font-heading text-title text-ink scroll-mt-24 font-bold"
                >
                  {t("otherTitle")}
                </h2>
                <ul className="flex flex-col gap-4">
                  {othersShown.map((flag) => (
                    <FlagCard
                      key={flag.key}
                      flag={flag}
                      group={null}
                      title={titleOf(flag)}
                      help={helpOf(flag)}
                      onSaved={() => show(tTools("saved", { name: titleOf(flag) }))}
                    />
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}

function FlagCard({
  flag,
  group,
  title,
  help,
  onSaved,
}: {
  readonly flag: Flag;
  readonly group: SettingGroup | null;
  readonly title: string;
  readonly help: string | null;
  readonly onSaved: () => void;
}): JSX.Element {
  const t = useTranslations("Ops.settings");
  const tTools = useTranslations("ConsoleTools.settings");
  const tOps = useTranslations("Ops");
  const queryClient = useQueryClient();
  const switchId = useId();
  const rollout: Rollout = flag.rollout;
  const [enabled, setEnabled] = useState(flag.enabled);
  const [values, setValues] = useState<Record<string, FieldValue>>(() =>
    initialValues(group, rollout),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const switchable = group?.switchable ?? true;
  const heading = `flag-${flag.key}`;

  const set = (key: string, value: FieldValue): void => {
    setDirty(true);
    setValues((current) => ({ ...current, [key]: value }));
  };

  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    const result = await requestJson<unknown>(
      "PUT",
      `/api/admin/settings/flags/${flag.key}`,
      { enabled: switchable ? enabled : flag.enabled, rollout: rolloutOf(group, rollout, values) },
      tOps("failed"),
    );
    setBusy(false);
    if (result.ok) {
      setDirty(false);
      onSaved();
    } else setError(result.message);
    void queryClient.invalidateQueries({ queryKey: ["ops-flags"] });
    void queryClient.invalidateQueries({ queryKey: ["ops-points-totals"] });
  };

  return (
    <li
      aria-labelledby={`${heading}-title`}
      className={cn(PANEL, "flex scroll-mt-24 flex-col gap-4 p-4 lg:p-5")}
      id={heading}
      data-flag={flag.key}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 id={`${heading}-title`} className="font-heading text-title text-ink font-bold">
            {title}
          </h2>
          {help ? <p className="text-record text-ink-muted max-w-prose">{help}</p> : null}
        </div>
        {switchable ? (
          <div className="flex items-center gap-3">
            <label
              htmlFor={switchId}
              className="min-h-tap text-record text-ink flex items-center gap-2 font-semibold"
            >
              <input
                id={switchId}
                type="checkbox"
                role="switch"
                className="accent-action size-5"
                checked={enabled}
                onChange={(e) => {
                  setDirty(true);
                  setEnabled(e.target.checked);
                }}
              />
              {t.has(`groups.${flag.key}.switch`) ? t(`groups.${flag.key}.switch`) : t("enabled")}
            </label>
          </div>
        ) : (
          <StatusPill tone="action" label={tTools("always")} />
        )}
      </div>
      {flag.key === "points" ? <PointsTotals /> : null}
      {group ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {group.fields.map((field) => (
            <KnownField
              key={field.key}
              flag={flag.key}
              field={field}
              value={values[field.key] ?? ""}
              onChange={(value) => set(field.key, value)}
            />
          ))}
        </div>
      ) : Object.keys(values).length > 0 ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {Object.entries(values).map(([key, value]) => (
            <RawField
              key={key}
              name={key}
              value={String(value)}
              onChange={(next) => set(key, next)}
            />
          ))}
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-record text-seal">
          {error}
        </p>
      ) : null}
      <div className="border-rule flex flex-wrap items-center justify-end gap-3 border-t pt-4">
        {dirty ? (
          <p className="text-record text-awaiting font-semibold">{tTools("unsaved")}</p>
        ) : null}
        <Button className={DESK} disabled={busy} onClick={() => void save()}>
          <Save aria-hidden className="size-4" />
          {busy ? tOps("saving") : tOps("save")}
        </Button>
      </div>
    </li>
  );
}

function RawField({
  name,
  value,
  onChange,
}: {
  readonly name: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
}): JSX.Element {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-label text-ink font-mono font-semibold">
        {name}
      </label>
      <input
        id={id}
        name={name}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={TOOL_INPUT}
      />
    </div>
  );
}

function KnownField({
  flag,
  field,
  value,
  onChange,
}: {
  readonly flag: string;
  readonly field: SettingField;
  readonly value: FieldValue;
  readonly onChange: (value: FieldValue) => void;
}): JSX.Element {
  const t = useTranslations("Ops.settings");
  const id = `setting-${flag}-${field.key}`;
  const label = t.has(`fields.${flag}.${field.key}`) ? t(`fields.${flag}.${field.key}`) : field.key;
  const choiceLabel = (choice: string): string =>
    t.has(`choices.${field.key}.${choice}`) ? t(`choices.${field.key}.${choice}`) : choice;

  if (field.kind === "choices") {
    const picked: readonly string[] = typeof value === "string" ? [] : value;
    return (
      <fieldset className="flex min-w-0 flex-col gap-1.5 sm:col-span-2">
        <legend className="text-record text-ink pb-1.5 font-medium">{label}</legend>
        <div className="flex flex-wrap gap-2">
          {field.choices.map((choice) => (
            <label
              key={choice}
              className="rounded-control border-rule has-checked:border-aura-ring has-checked:bg-aura-wash text-record text-ink min-h-tap flex items-center gap-2 border px-3"
            >
              <input
                type="checkbox"
                name={field.key}
                value={choice}
                className="accent-action size-4"
                checked={picked.includes(choice)}
                onChange={(e) =>
                  onChange(
                    e.target.checked
                      ? [...picked, choice]
                      : picked.filter((item) => item !== choice),
                  )
                }
              />
              {choiceLabel(choice)}
            </label>
          ))}
        </div>
      </fieldset>
    );
  }

  if (field.kind === "choice") {
    return (
      <div className="flex min-w-0 flex-col gap-1.5">
        <label htmlFor={id} className="text-record text-ink font-medium">
          {label}
        </label>
        <SelectInput
          id={id}
          name={field.key}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
        >
          {field.choices.map((choice) => (
            <option key={choice} value={choice}>
              {choiceLabel(choice)}
            </option>
          ))}
        </SelectInput>
      </div>
    );
  }

  const unit =
    field.unit === "pesos"
      ? t("units.pesos")
      : field.unit === "count"
        ? null
        : t(`units.${field.unit}`);
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-record text-ink font-medium">
        {label}
        {unit ? <span className="sr-only"> ({unit})</span> : null}
      </label>
      <div className="relative">
        {field.unit === "pesos" ? (
          <span
            aria-hidden
            className="text-ink-muted pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
          >
            {unit}
          </span>
        ) : null}
        <input
          id={id}
          name={field.key}
          type="number"
          inputMode="decimal"
          step={field.step}
          min={0}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
          className={cn(
            TOOL_INPUT,
            "tabular-nums",
            field.unit === "pesos" && "pl-8",
            unit && field.unit !== "pesos" && "pr-16",
          )}
        />
        {unit && field.unit !== "pesos" ? (
          <span
            aria-hidden
            className="text-record text-ink-muted pointer-events-none absolute top-1/2 right-3 -translate-y-1/2"
          >
            {unit}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** Points recorded so far, by tier, next to the points settings (Phase 14.10). */
function PointsTotals(): JSX.Element {
  const t = useTranslations("Ops.settings.pointsTotals");
  const totals = useQuery({
    queryKey: ["ops-points-totals"],
    queryFn: () => fetchData<Wire<PointsAdminSummary>>("/api/admin/settings/points", t("failed")),
  });
  if (totals.isPending) return <p className="text-record text-ink-muted">{t("loading")}</p>;
  if (totals.isError) {
    return (
      <p role="alert" className="text-record text-seal">
        {totals.error.message}
      </p>
    );
  }
  const value = totals.data;
  return (
    <div
      className="bg-sheet-alt rounded-control text-record text-ink flex flex-col gap-1 p-3"
      data-testid="points-totals"
    >
      <p className="font-semibold">
        {t("summary", {
          points: value.points,
          customers: value.customers,
          silver: value.silver,
          gold: value.gold,
        })}
      </p>
      {value.ordersToRecord > 0 ? (
        <p className="text-ink-muted">{t("waiting", { count: value.ordersToRecord })}</p>
      ) : null}
      <p className="text-ink-muted">{value.launched ? t("shown") : t("hidden")}</p>
    </div>
  );
}
