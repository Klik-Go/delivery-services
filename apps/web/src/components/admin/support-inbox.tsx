"use client";

import type { SupportInboxEntry } from "@klikgo/core";
import { Badge, Button } from "@klikgo/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useState, type JSX } from "react";
import { FormError } from "@/components/auth/form-error";
import { fetchData, postJson } from "@/lib/post-json";
import type { Wire } from "./wire";

const TABS = ["open", "resolved"] as const;
type Entry = Wire<SupportInboxEntry>;

/**
 * Messages customers sent from the Get help form, newest first. Staff reply outside the app (by
 * text or call to the number shown), then close the message with a note of what they did.
 */
export function SupportInbox(): JSX.Element {
  const t = useTranslations("Support.inbox");
  const [tab, setTab] = useState<(typeof TABS)[number]>("open");
  const list = useQuery({
    queryKey: ["support-inbox", tab],
    queryFn: () => fetchData<Entry[]>(`/api/admin/support?status=${tab}`, t("failed")),
  });
  return (
    <div className="flex flex-col gap-4">
      <div role="tablist" aria-label={t("title")} className="flex gap-2">
        {TABS.map((key) => (
          <button
            key={key}
            role="tab"
            type="button"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`min-h-tap rounded-control px-4 text-sm font-semibold ${tab === key ? "bg-action text-white" : "bg-sheet-alt text-ink"}`}
          >
            {t(`tabs.${key}`)}
          </button>
        ))}
      </div>
      {list.isPending ? <p className="text-ink-muted">{t("loading")}</p> : null}
      {list.isError ? <FormError message={list.error.message} /> : null}
      {list.data?.length === 0 ? (
        <p className="text-ink-muted" data-testid="support-inbox-empty">
          {t(`empty.${tab}`)}
        </p>
      ) : null}
      <ul className="flex flex-col gap-3" data-testid="support-inbox">
        {list.data?.map((entry) => (
          <SupportCard key={entry.id} entry={entry} />
        ))}
      </ul>
    </div>
  );
}

function SupportCard({ entry }: { readonly entry: Entry }): JSX.Element {
  const t = useTranslations("Support.inbox");
  const tTopic = useTranslations("CustomerApp.support.topics");
  const locale = useLocale();
  const queryClient = useQueryClient();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const when = new Intl.DateTimeFormat(locale === "fil" ? "fil-PH" : "en-PH", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(entry.createdAt));

  const act = async (path: string, body: unknown): Promise<void> => {
    setBusy(true);
    setError(null);
    const result = await postJson<unknown>(path, body, t("failed"));
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    void queryClient.invalidateQueries({ queryKey: ["support-inbox"] });
  };

  return (
    <li
      className="border-border flex flex-col gap-2 rounded-xl border p-4"
      data-support={entry.code}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-ink font-semibold">{tTopic(entry.topic)}</p>
        <Badge tone={entry.sheetCopy === "failed" ? "seal" : "muted"}>
          {t(`sheet.${entry.sheetCopy}`)}
        </Badge>
      </div>
      <p className="text-ink-muted text-sm">
        {entry.code} · {when}
        {entry.orderId && entry.orderCode ? (
          <>
            {" · "}
            <Link
              href={`/admin/orders/${entry.orderId}`}
              className="text-ink decoration-link font-semibold underline underline-offset-2"
            >
              {entry.orderCode}
            </Link>
          </>
        ) : null}
      </p>
      <p className="text-ink text-sm">
        {entry.customerName ?? t("noName")}
        {entry.customerPhone ? (
          <>
            {" · "}
            <a
              href={`tel:${entry.customerPhone}`}
              className="text-link font-semibold underline underline-offset-2"
            >
              {entry.customerPhone}
            </a>
          </>
        ) : null}
      </p>
      <p className="text-ink bg-sheet-alt rounded-lg p-2 text-sm whitespace-pre-line">
        {entry.body}
      </p>
      {entry.sheetCopy === "failed" ? (
        <Button
          variant="secondary"
          className="self-start"
          disabled={busy}
          onClick={() => void act(`/api/admin/support/${entry.id}/copy-again`, {})}
        >
          {t("copyAgain")}
        </Button>
      ) : null}
      {entry.status === "resolved" ? (
        <p className="text-ink text-sm">{t("resolvedWith", { note: entry.resolution ?? "" })}</p>
      ) : (
        <>
          <label className="text-ink flex flex-col gap-1 text-sm font-semibold">
            {t("noteLabel")}
            <input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={300}
              className="border-border min-h-tap rounded-lg border px-3 font-normal"
            />
          </label>
          <Button
            disabled={busy || note.trim().length < 3}
            onClick={() =>
              void act(`/api/admin/support/${entry.id}/resolve`, { resolution: note.trim() })
            }
          >
            {t("resolve")}
          </Button>
        </>
      )}
      {error ? <FormError message={error} /> : null}
    </li>
  );
}
