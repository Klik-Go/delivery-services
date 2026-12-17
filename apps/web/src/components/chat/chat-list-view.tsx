"use client";

import { Button, Skeleton, cn } from "@klikgo/ui";
import { useQuery } from "@tanstack/react-query";
import { CloudAlert, MessagesSquare } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import type { JSX } from "react";
import { StatePanel } from "@/components/customer/states";
import { fetchData } from "@/lib/post-json";
import { chatHref, initials, type ChatListJson } from "./chat-wire";

/**
 * The customer's Chats tab: one row per conversation (store or rider), newest first, with the
 * other side's initials, a Store or Rider tag, the last message, the order code, the time and an
 * unread count. Rows open the conversation. Refreshes every 20 seconds while open.
 */
export function ChatListView(): JSX.Element {
  const t = useTranslations("Chat");
  const format = useFormatter();
  const chats = useQuery({
    queryKey: ["chats"],
    queryFn: () => fetchData<ChatListJson>("/api/chats", t("failed")),
    refetchInterval: 20_000,
  });

  if (chats.isPending) {
    return (
      <div aria-busy role="status" className="flex flex-col gap-2">
        <span className="sr-only">{t("loading")}</span>
        {[0, 1, 2].map((row) => (
          <Skeleton key={row} className="h-20 w-full" rounded="panel" />
        ))}
      </div>
    );
  }
  if (chats.isError) {
    return (
      <StatePanel
        icon={<CloudAlert />}
        tone="seal"
        title={t("failed")}
        lead={t("failedLead")}
        testId="chats-error"
        action={<Button onClick={() => void chats.refetch()}>{t("retry")}</Button>}
      />
    );
  }

  const { entries } = chats.data;
  return (
    <div className="flex flex-col gap-4">
      {entries.length === 0 ? (
        <StatePanel
          icon={<MessagesSquare />}
          title={t("emptyTitle")}
          lead={t("emptyLead")}
          testId="chats-empty"
          action={
            <Button asChild variant="secondary">
              <Link href="/support">{t("getHelp")}</Link>
            </Button>
          }
        />
      ) : (
        <ul className="flex flex-col gap-2" aria-label={t("title")}>
          {entries.map((entry) => {
            const fallback = entry.channel === "store" ? t("storeFallback") : t("riderFallback");
            const name = entry.name ?? fallback;
            return (
              <li key={`${entry.orderId}-${entry.channel}`}>
                <Link
                  href={chatHref("customer", entry.orderId, entry.channel)}
                  className={cn(
                    "lift rounded-panel border-rule shadow-panel flex w-full items-center gap-3 border p-3",
                    entry.unread > 0 ? "bg-aura-wash/60" : "bg-sheet",
                  )}
                  data-testid="chat-entry"
                  data-channel={entry.channel}
                >
                  <span
                    aria-hidden
                    className="bg-action grid size-11 shrink-0 place-items-center rounded-full font-semibold text-white"
                  >
                    {initials(entry.name, fallback)}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="text-body text-ink truncate font-semibold">{name}</span>
                      <span className="text-label border-aura-ring/40 bg-aura-wash text-aura-strong shrink-0 rounded-full border px-2">
                        {entry.channel === "store" ? t("roleStore") : t("roleRider")}
                      </span>
                      {entry.state === "closed" ? (
                        <span className="text-label text-ink-muted shrink-0">{t("closedTag")}</span>
                      ) : null}
                    </span>
                    <span className="text-record text-ink-muted truncate">
                      {entry.lastFromMe ? t("you", { text: entry.preview }) : entry.preview}
                    </span>
                    <span className="text-label text-ink-faint font-mono tabular-nums">
                      {entry.code}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <time className="text-label text-ink-faint" dateTime={entry.lastAt}>
                      {format.relativeTime(new Date(entry.lastAt))}
                    </time>
                    {entry.unread > 0 ? (
                      <span
                        className="bg-action text-label inline-flex min-w-5 items-center justify-center rounded-full px-1.5 font-semibold text-white tabular-nums"
                        data-testid="chat-unread"
                      >
                        <span aria-hidden>{entry.unread}</span>
                        <span className="sr-only">{t("unreadCount", { count: entry.unread })}</span>
                      </span>
                    ) : null}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-record text-ink-muted text-center">{t("footnote")}</p>
    </div>
  );
}
