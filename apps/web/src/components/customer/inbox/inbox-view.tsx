"use client";

import type { InboxEntry, InboxKind } from "@klikgo/core";
import { Button, Skeleton, cn } from "@klikgo/ui";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, CheckCheck, CloudAlert, Package, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useState, type JSX } from "react";
import { PushOptIn } from "@/components/push-opt-in";
import { StatePanel } from "@/components/customer/states";
import { fetchData, postJson } from "@/lib/post-json";

/** An inbox page as it arrives over JSON (dates are strings). */
interface InboxPageJson {
  readonly entries: readonly (Omit<InboxEntry, "createdAt"> & { readonly createdAt: string })[];
  readonly unread: number;
  readonly nextBefore: string | null;
}

const FILTERS = ["all", "order", "account"] as const;
type Filter = (typeof FILTERS)[number];

const KIND_ICON: Readonly<Record<InboxKind, typeof Package>> = {
  order: Package,
  account: UserRound,
};

/**
 * The notification inbox: a filter (All, Orders, Account), "Mark all as read", each message
 * with its time and an unread dot, and the push switch for this device. Opening a message marks
 * it read and goes where it points; the bell in the app bar refreshes after either change.
 */
export function InboxView(): JSX.Element {
  const t = useTranslations("CustomerApp.inbox");
  const format = useFormatter();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<Filter>("all");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const inbox = useInfiniteQuery({
    queryKey: ["inbox"],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      fetchData<InboxPageJson>(
        pageParam
          ? `/api/notifications?before=${encodeURIComponent(pageParam)}`
          : "/api/notifications",
        t("failed"),
      ),
    getNextPageParam: (last) => last.nextBefore,
  });

  const markRead = async (body: { all: true } | { ids: string[] }): Promise<boolean> => {
    const result = await postJson<{ unread: number }>("/api/notifications/read", body, t("failed"));
    if (!result.ok) {
      setActionError(result.message);
      return false;
    }
    setActionError(null);
    await queryClient.invalidateQueries({ queryKey: ["inbox"] });
    router.refresh();
    return true;
  };

  if (inbox.isPending) {
    return (
      <div aria-busy role="status" className="flex flex-col gap-2">
        <span className="sr-only">{t("loading")}</span>
        {[0, 1, 2, 3].map((row) => (
          <Skeleton key={row} className="h-20 w-full" rounded="panel" />
        ))}
      </div>
    );
  }
  if (inbox.isError) {
    return (
      <StatePanel
        icon={<CloudAlert />}
        tone="seal"
        title={t("failed")}
        lead={t("failedLead")}
        testId="inbox-error"
        action={<Button onClick={() => void inbox.refetch()}>{t("retry")}</Button>}
      />
    );
  }

  const entries = inbox.data.pages.flatMap((page) => page.entries);
  const unread = inbox.data.pages[0]?.unread ?? 0;
  const shown = entries.filter((entry) => filter === "all" || entry.kind === filter);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label={t("filter")} className="flex gap-2">
          {FILTERS.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              className={cn(
                "text-record min-h-tap rounded-full border px-3 font-semibold transition-colors",
                filter === key
                  ? "border-aura-ring/40 bg-aura-wash text-aura-strong"
                  : "border-rule bg-sheet text-ink-muted hover:text-ink",
              )}
            >
              {t(`filters.${key}`)}
            </button>
          ))}
        </div>
        <Button
          variant="ghost"
          disabled={busy || unread === 0}
          onClick={() => {
            setBusy(true);
            void markRead({ all: true }).finally(() => setBusy(false));
          }}
        >
          <CheckCheck aria-hidden className="size-4" />
          {t("markAll")}
        </Button>
      </div>
      {actionError ? (
        <p role="alert" className="text-seal text-record">
          {actionError}
        </p>
      ) : null}
      <p className="text-record text-ink-muted" data-testid="inbox-unread">
        {t("unread", { count: unread })}
      </p>

      {shown.length === 0 ? (
        <StatePanel
          icon={<BellRing />}
          title={t("emptyTitle")}
          lead={t("emptyLead")}
          testId="inbox-empty"
        />
      ) : (
        <ul className="flex flex-col gap-2" aria-label={t("title")}>
          {shown.map((entry) => {
            const Icon = KIND_ICON[entry.kind];
            return (
              <li key={entry.id}>
                <button
                  type="button"
                  className={cn(
                    "lift rounded-panel border-rule shadow-panel flex w-full items-start gap-3 border p-3 text-left",
                    entry.read ? "bg-sheet" : "bg-aura-wash/60",
                  )}
                  data-testid="inbox-entry"
                  data-read={entry.read ? "true" : "false"}
                  onClick={() => {
                    void (async () => {
                      if (!entry.read) await markRead({ ids: [entry.id] });
                      router.push(entry.url);
                    })();
                  }}
                >
                  <span
                    aria-hidden
                    className="bg-sheet-alt text-aura rounded-control grid size-10 shrink-0 place-items-center"
                  >
                    <Icon className="size-5" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-body text-ink flex items-center gap-2 font-semibold">
                      {entry.read ? null : (
                        <>
                          <span aria-hidden className="bg-aura-ring size-2 shrink-0 rounded-full" />
                          <span className="sr-only">{t("unreadMark")}</span>
                        </>
                      )}
                      <span className="truncate">{entry.title}</span>
                    </span>
                    <span className="text-record text-ink-muted">{entry.body}</span>
                    <time className="text-label text-ink-faint" dateTime={entry.createdAt}>
                      {format.relativeTime(new Date(entry.createdAt))}
                    </time>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {inbox.hasNextPage ? (
        <Button
          variant="secondary"
          disabled={inbox.isFetchingNextPage}
          onClick={() => void inbox.fetchNextPage()}
        >
          {t("more")}
        </Button>
      ) : null}

      <section
        aria-labelledby="push-heading"
        className="rounded-panel border-rule bg-sheet shadow-panel flex flex-col gap-2 border p-4"
      >
        <h2 id="push-heading" className="text-title text-ink">
          {t("pushTitle")}
        </h2>
        <p className="text-record text-ink-muted">{t("pushLead")}</p>
        <PushOptIn />
      </section>
    </div>
  );
}
