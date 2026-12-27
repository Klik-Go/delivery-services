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
import { Button } from "@klikgo/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState, type JSX } from "react";
import { FormError } from "@/components/auth/form-error";
import { fetchData, requestJson } from "@/lib/post-json";
import type { Wire } from "./wire";

type Flag = Wire<FeatureFlagView>;
type Rollout = Readonly<Record<string, unknown>>;

/**
 * The console's Settings page (Phase 14.6): the business numbers in the units people think in
 * (pesos, minutes, percent, km), then the other switches. The server checks every known
 * setting before saving and applies it within seconds.
 */
export function SettingsAdmin(): JSX.Element {
  const t = useTranslations("Ops.settings");
  const tOps = useTranslations("Ops");
  const flags = useQuery({
    queryKey: ["ops-flags"],
    queryFn: () => fetchData<Flag[]>("/api/admin/settings/flags", tOps("failed")),
  });
  if (flags.isPending) return <p className="text-ink-muted">{tOps("loading")}</p>;
  if (flags.isError) return <FormError message={flags.error.message} />;
  if (flags.data.length === 0) return <p className="text-ink-muted">{t("empty")}</p>;

  const byKey = new Map(flags.data.map((flag) => [flag.key, flag]));
  const known = SETTING_GROUPS.flatMap((group) => {
    const flag = byKey.get(group.flag);
    return flag ? [{ group, flag }] : [];
  });
  const others = flags.data.filter((flag) => !settingGroupOf(flag.key));
  return (
    <div className="flex flex-col gap-6">
      <ul className="flex flex-col gap-4">
        {known.map(({ group, flag }) => (
          <FlagForm key={flag.key} flag={flag} group={group} />
        ))}
      </ul>
      {others.length > 0 ? (
        <section aria-labelledby="other-switches" className="flex flex-col gap-3">
          <h2 id="other-switches" className="text-ink text-lg font-bold">
            {t("otherTitle")}
          </h2>
          <ul className="flex flex-col gap-4">
            {others.map((flag) => (
              <FlagForm key={flag.key} flag={flag} group={null} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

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

function FlagForm({
  flag,
  group,
}: {
  readonly flag: Flag;
  readonly group: SettingGroup | null;
}): JSX.Element {
  const t = useTranslations("Ops.settings");
  const tOps = useTranslations("Ops");
  const queryClient = useQueryClient();
  const rollout: Rollout = flag.rollout;
  const [enabled, setEnabled] = useState(flag.enabled);
  const [values, setValues] = useState<Record<string, FieldValue>>(() =>
    initialValues(group, rollout),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const title = t.has(`groups.${flag.key}.title`) ? t(`groups.${flag.key}.title`) : flag.key;
  const help = t.has(`groups.${flag.key}.help`)
    ? t(`groups.${flag.key}.help`)
    : t.has(`flagHelp.${flag.key}`)
      ? t(`flagHelp.${flag.key}`)
      : flag.description;
  const switchable = group?.switchable ?? true;
  const heading = `flag-${flag.key}`;

  const set = (key: string, value: FieldValue): void => {
    setSaved(false);
    setValues((current) => ({ ...current, [key]: value }));
  };

  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    setSaved(false);
    const result = await requestJson<unknown>(
      "PUT",
      `/api/admin/settings/flags/${flag.key}`,
      { enabled: switchable ? enabled : flag.enabled, rollout: rolloutOf(group, rollout, values) },
      tOps("failed"),
    );
    setBusy(false);
    if (result.ok) setSaved(true);
    else setError(result.message);
    void queryClient.invalidateQueries({ queryKey: ["ops-flags"] });
    void queryClient.invalidateQueries({ queryKey: ["ops-points-totals"] });
  };

  return (
    <li
      aria-labelledby={heading}
      className="border-border flex flex-col gap-3 rounded-xl border p-4"
      data-flag={flag.key}
    >
      <div className="flex flex-wrap items-center gap-3">
        <h3 id={heading} className="text-ink flex-1 text-lg font-bold">
          {title}
        </h3>
        {switchable ? (
          <label className="text-ink min-h-tap flex items-center gap-2 text-sm font-semibold">
            <input
              type="checkbox"
              className="accent-brand-800 size-5"
              checked={enabled}
              onChange={(e) => {
                setSaved(false);
                setEnabled(e.target.checked);
              }}
            />
            {t.has(`groups.${flag.key}.switch`) ? t(`groups.${flag.key}.switch`) : t("enabled")}
          </label>
        ) : null}
      </div>
      {help ? <p className="text-ink-muted text-sm">{help}</p> : null}
      {flag.key === "points" ? <PointsTotals /> : null}
      {group ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {Object.entries(values).map(([key, value]) => (
            <label key={key} className="text-ink flex flex-col gap-1 text-xs font-semibold">
              <span className="font-mono">{key}</span>
              <input
                value={String(value)}
                name={key}
                onChange={(e) => set(key, e.target.value)}
                className="border-border min-h-tap rounded-lg border px-3 text-sm font-normal"
              />
            </label>
          ))}
        </div>
      ) : null}
      {error ? <FormError message={error} /> : null}
      {saved ? (
        <p role="status" className="text-link font-semibold">
          {tOps("saved")}
        </p>
      ) : null}
      <Button disabled={busy} onClick={() => void save()}>
        {busy ? tOps("saving") : tOps("save")}
      </Button>
    </li>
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
      <fieldset className="flex flex-col gap-1">
        <legend className="text-ink text-sm font-semibold">{label}</legend>
        <div className="flex flex-wrap gap-3">
          {field.choices.map((choice) => (
            <label key={choice} className="text-ink min-h-tap flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name={field.key}
                value={choice}
                className="accent-brand-800 size-5"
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
      <label htmlFor={id} className="text-ink flex flex-col gap-1 text-sm font-semibold">
        {label}
        <select
          id={id}
          name={field.key}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
          className="border-border bg-sheet min-h-tap rounded-lg border px-3 text-sm font-normal"
        >
          {field.choices.map((choice) => (
            <option key={choice} value={choice}>
              {choiceLabel(choice)}
            </option>
          ))}
        </select>
      </label>
    );
  }

  return (
    <label htmlFor={id} className="text-ink flex flex-col gap-1 text-sm font-semibold">
      {label}
      <span className="flex items-center gap-2">
        {field.unit === "pesos" ? <span className="text-ink-muted">₱</span> : null}
        <input
          id={id}
          name={field.key}
          type="number"
          inputMode="decimal"
          step={field.step}
          min={0}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
          className="border-border bg-sheet min-h-tap w-full rounded-lg border px-3 text-sm font-normal"
        />
        {field.unit === "pesos" || field.unit === "count" ? null : (
          <span className="text-ink-muted shrink-0 text-sm font-normal">
            {t(`units.${field.unit}`)}
          </span>
        )}
      </span>
    </label>
  );
}

/** Points recorded so far, by tier, next to the points settings (Phase 14.10). */
function PointsTotals(): JSX.Element {
  const t = useTranslations("Ops.settings.pointsTotals");
  const totals = useQuery({
    queryKey: ["ops-points-totals"],
    queryFn: () => fetchData<Wire<PointsAdminSummary>>("/api/admin/settings/points", t("failed")),
  });
  if (totals.isPending) return <p className="text-ink-muted text-sm">{t("loading")}</p>;
  if (totals.isError) return <FormError message={totals.error.message} />;
  const value = totals.data;
  return (
    <div
      className="bg-sheet-alt text-ink flex flex-col gap-1 rounded-lg p-3 text-sm"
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
