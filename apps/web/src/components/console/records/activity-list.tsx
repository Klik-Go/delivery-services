"use client";

import type { ActivityEntry } from "@klikgo/core";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useId, type JSX } from "react";
import type { Wire } from "@/components/admin/wire";
import { fetchData } from "@/lib/post-json";
import { useStamp } from "./record-kit";

/**
 * "Recent activity" in a record drawer: the latest audited changes to one record, newest first,
 * with who made each one and the reason they gave.
 */
export function ActivityList({
  url,
  queryKey,
  label,
}: {
  /** GET route returning ActivityEntry[]. */
  readonly url: string;
  readonly queryKey: readonly unknown[];
  /** Plain words for an audit action ("promo.update" → "Edited"). */
  readonly label: (action: string) => string;
}): JSX.Element {
  const t = useTranslations("Records");
  const stamp = useStamp();
  const heading = useId();
  const activity = useQuery({
    queryKey,
    queryFn: () => fetchData<Wire<ActivityEntry>[]>(url, t("failed")),
  });
  return (
    <section aria-labelledby={heading} className="flex flex-col gap-3">
      <h3 id={heading} className="font-heading text-body text-ink font-bold">
        {t("recentActivity")}
      </h3>
      {activity.isPending ? (
        <p role="status" className="text-record text-ink-muted">
          {t("loading")}
        </p>
      ) : activity.isError ? (
        <p role="alert" className="text-record text-seal">
          {activity.error.message}
        </p>
      ) : activity.data.length === 0 ? (
        <p className="text-record text-ink-muted">{t("noActivity")}</p>
      ) : (
        <ol className="border-rule flex flex-col gap-3 border-l-2 pl-4">
          {activity.data.map((entry) => (
            <li key={`${entry.at}-${entry.action}`} className="flex flex-col gap-0.5">
              <span className="text-record text-ink font-semibold">{label(entry.action)}</span>
              <span className="text-label text-ink-muted">
                {t("activityBy", { name: entry.actorName ?? t("someone"), at: stamp(entry.at) })}
              </span>
              {entry.reason ? (
                <span className="text-record text-ink-muted">“{entry.reason}”</span>
              ) : null}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** next-intl treats dots as nesting, so "promo.update" is looked up as "promo_update". */
export function activityKey(action: string): string {
  return action.replace(/\./g, "_");
}
