"use client";

import { CHAT_MESSAGE_MAX } from "@klikgo/types";
import { Button, Skeleton, cn } from "@klikgo/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Bike,
  CloudAlert,
  LifeBuoy,
  Lock,
  Package,
  Phone,
  SendHorizontal,
} from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useRef, useState, type FormEvent, type JSX } from "react";
import { StatePanel } from "@/components/customer/states";
import { fetchData, postJson } from "@/lib/post-json";
import { useLiveTopic } from "@/lib/realtime";
import { CallSheet } from "./call-sheet";
import { initials, type ChatThreadJson } from "./chat-wire";

type Channel = "store" | "rider";
type QuickSet = "customerStore" | "customerRider" | "store" | "rider";
const QUICK_KEYS = ["a", "b", "c", "d"] as const;

function quickSet(mySide: ChatThreadJson["mySide"], channel: Channel): QuickSet {
  if (mySide === "store") return "store";
  if (mySide === "rider") return "rider";
  return channel === "store" ? "customerStore" : "customerRider";
}

/**
 * One order conversation (docs/REDESIGN.md 14.4), shared by the customer, the store team and the
 * rider: a header with the other person and a private-call button, an order strip, the messages
 * (mine in action blue), quick replies and a composer. Closed chats are read only. New messages
 * arrive through the order's private Realtime topic (ids only) and a slower poll as a fallback;
 * opening the chat marks it read.
 */
export function ChatThread({
  orderId,
  channel,
  backHref,
  trackHref = null,
  supportHref = null,
}: {
  readonly orderId: string;
  readonly channel: Channel;
  readonly backHref: string;
  readonly trackHref?: string | null;
  readonly supportHref?: string | null;
}): JSX.Element {
  const t = useTranslations("Chat");
  const format = useFormatter();
  const queryClient = useQueryClient();
  const path = `/api/orders/${orderId}/chats/${channel}`;
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [callOpen, setCallOpen] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  const thread = useQuery({
    queryKey: ["chat", orderId, channel],
    queryFn: () => fetchData<ChatThreadJson>(path, t("threadFailed")),
  });
  const live = useLiveTopic(`order:${orderId}`, () => void thread.refetch(), ["chat", "status"]);
  // A slow poll only when Realtime is not connected.
  useEffect(() => {
    if (live === "live") return undefined;
    const timer = setInterval(() => void thread.refetch(), 10_000);
    return () => clearInterval(timer);
  }, [live, thread]);

  const messages = thread.data?.messages ?? [];
  const lastId = messages.at(-1)?.id ?? null;
  const lastFromOther = messages.at(-1)?.mine === false;
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
    if (!lastId || !lastFromOther) return;
    void postJson<true>(`${path}/read`, {}, t("threadFailed")).then(() =>
      queryClient.invalidateQueries({ queryKey: ["chats"] }),
    );
  }, [lastId, lastFromOther, path, queryClient, t]);

  const send = async (text: string): Promise<void> => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setSendError(null);
    const result = await postJson<unknown>(path, { body }, t("sendFailed"));
    setSending(false);
    if (!result.ok) {
      setSendError(result.message);
      return;
    }
    setDraft("");
    await thread.refetch();
    void queryClient.invalidateQueries({ queryKey: ["chats"] });
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    void send(draft);
  };

  if (thread.isPending) {
    return (
      <div aria-busy role="status" className="flex flex-col gap-3 p-4">
        <span className="sr-only">{t("loading")}</span>
        <Skeleton className="h-14 w-full" rounded="panel" />
        <Skeleton className="h-10 w-2/3" rounded="panel" />
        <Skeleton className="ml-auto h-10 w-1/2" rounded="panel" />
      </div>
    );
  }
  if (thread.isError) {
    return (
      <div className="flex flex-col gap-4 p-4">
        <BackLink href={backHref} label={t("back")} />
        <StatePanel
          icon={<CloudAlert />}
          tone="seal"
          title={t("threadFailed")}
          lead={thread.error.message}
          testId="chat-error"
          action={<Button onClick={() => void thread.refetch()}>{t("retry")}</Button>}
        />
      </div>
    );
  }

  const view = thread.data;
  const fallback =
    view.counterpart.side === "store"
      ? t("storeFallback")
      : view.counterpart.side === "rider"
        ? t("riderFallback")
        : t("customerFallback");
  const name = view.counterpart.name ?? fallback;
  const open = view.state === "open";
  const quick = quickSet(view.mySide, channel);
  const calleeSide = view.counterpart.side === "customer" ? "customer" : "rider";

  return (
    <div className="bg-canvas text-ink flex min-h-dvh flex-col" data-testid="chat-thread">
      <header className="border-rule bg-sheet sticky top-0 z-20 flex items-center gap-2 border-b px-3 py-2">
        <BackLink href={backHref} label={t("back")} />
        <span
          aria-hidden
          className="bg-action grid size-10 shrink-0 place-items-center rounded-full font-semibold text-white"
        >
          {initials(view.counterpart.name, fallback)}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <h1 className="text-body text-ink truncate font-semibold">{name}</h1>
          <span className="text-label text-ink-muted truncate">
            {t(`subtitle.${view.counterpart.side}`, { code: view.code })}
          </span>
        </span>
        {view.canCall ? (
          <button
            type="button"
            onClick={() => setCallOpen(true)}
            aria-label={t("call", { name })}
            className="border-rule text-ink hover:border-aura-ring rounded-control size-tap inline-flex shrink-0 items-center justify-center border"
            data-testid="chat-call"
          >
            <Phone aria-hidden className="size-5" />
          </button>
        ) : null}
      </header>

      <main className="mx-auto flex w-full max-w-screen-sm flex-1 flex-col gap-3 px-4 py-3">
        <div className="rounded-panel border-action/40 bg-action-wash flex items-center gap-3 border p-3">
          <span
            aria-hidden
            className="bg-action grid size-9 shrink-0 place-items-center rounded-full text-white"
          >
            {channel === "rider" ? <Bike className="size-5" /> : <Package className="size-5" />}
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-record text-ink font-semibold">
              <span className="font-mono tabular-nums">{view.code}</span> ·{" "}
              {t("items", { count: view.itemCount })}
            </span>
            {view.counterpart.vehicleType || view.counterpart.plateNo ? (
              <span className="text-label text-ink-muted">
                {[
                  view.counterpart.vehicleType
                    ? t(`vehicle.${view.counterpart.vehicleType}`)
                    : null,
                  view.counterpart.plateNo,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            ) : null}
          </span>
          {trackHref ? (
            <Link
              href={trackHref}
              className="text-record text-link min-h-tap inline-flex items-center font-semibold"
            >
              {t("track")}
            </Link>
          ) : null}
        </div>

        {messages.length === 0 ? (
          <p className="text-record text-ink-muted py-6 text-center" data-testid="chat-empty">
            {t("threadEmpty")}
          </p>
        ) : (
          <ol className="flex flex-col gap-2" aria-label={t("title")} aria-live="polite">
            {messages.map((message) => (
              <li
                key={message.id}
                className={cn("flex flex-col gap-0.5", message.mine ? "items-end" : "items-start")}
                data-testid="chat-message"
                data-mine={message.mine ? "true" : "false"}
              >
                <span
                  className={cn(
                    "text-body rounded-panel max-w-[78%] px-3.5 py-2.5 break-words whitespace-pre-wrap",
                    message.mine
                      ? "bg-action rounded-br-sm text-white"
                      : "border-rule bg-sheet text-ink rounded-bl-sm border",
                  )}
                >
                  {message.body}
                </span>
                {message.numberHidden ? (
                  <span
                    className="text-label text-ink-muted inline-flex items-center gap-1"
                    data-testid="chat-number-hidden"
                  >
                    <Lock aria-hidden className="size-3" />
                    {message.mine ? t("numberHiddenMine") : t("numberHiddenTheirs")}
                  </span>
                ) : null}
                <time
                  className="text-label text-ink-faint font-mono tabular-nums"
                  dateTime={message.createdAt}
                >
                  {format.dateTime(new Date(message.createdAt), {
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </time>
              </li>
            ))}
          </ol>
        )}
        <div ref={end} />
      </main>

      {open ? (
        <form
          onSubmit={onSubmit}
          className="border-rule bg-sheet sticky bottom-0 z-20 flex flex-col gap-2 border-t px-3 pt-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
        >
          <div
            role="group"
            aria-label={t("quickReplies")}
            className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1"
          >
            {QUICK_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                disabled={sending}
                onClick={() => void send(t(`quick.${quick}.${key}`))}
                className="border-rule bg-sheet text-record text-ink hover:border-aura-ring min-h-tap shrink-0 rounded-full border px-3.5"
              >
                {t(`quick.${quick}.${key}`)}
              </button>
            ))}
          </div>
          {sendError ? (
            <p role="alert" className="text-seal text-record">
              {sendError}
            </p>
          ) : null}
          <div className="flex items-center gap-2">
            <label className="sr-only" htmlFor="chat-message">
              {t("messageLabel")}
            </label>
            <input
              id="chat-message"
              value={draft}
              maxLength={CHAT_MESSAGE_MAX}
              autoComplete="off"
              enterKeyHint="send"
              placeholder={t("placeholder", { name })}
              onChange={(event) => setDraft(event.target.value)}
              className="border-rule bg-sheet-alt text-ink text-body min-h-tap flex-1 rounded-full border px-4"
            />
            <button
              type="submit"
              disabled={sending || draft.trim() === ""}
              aria-label={sending ? t("sending") : t("send")}
              className="bg-action hover:bg-action-hover size-tap grid shrink-0 place-items-center rounded-full text-white disabled:opacity-50"
              data-testid="chat-send"
            >
              <SendHorizontal aria-hidden className="size-5" />
            </button>
          </div>
        </form>
      ) : (
        <div
          className="border-rule bg-sheet sticky bottom-0 flex flex-col items-center gap-2 border-t p-4 text-center"
          data-testid="chat-closed"
        >
          <p className="text-record text-ink-muted">{t("closed")}</p>
          {supportHref ? (
            <Link
              href={supportHref}
              className="text-link min-h-tap inline-flex items-center gap-1.5 font-semibold"
            >
              <LifeBuoy aria-hidden className="size-4" />
              {t("contactSupport")}
            </Link>
          ) : null}
        </div>
      )}

      {view.canCall ? (
        <CallSheet
          open={callOpen}
          onClose={() => setCallOpen(false)}
          orderId={orderId}
          to={calleeSide}
          name={name}
          initialsText={initials(view.counterpart.name, fallback)}
        />
      ) : null}
    </div>
  );
}

function BackLink({ href, label }: { readonly href: string; readonly label: string }): JSX.Element {
  return (
    <Link
      href={href}
      aria-label={label}
      className="border-rule text-ink hover:border-aura-ring rounded-control size-tap inline-flex shrink-0 items-center justify-center border"
    >
      <ArrowLeft aria-hidden className="size-5" />
    </Link>
  );
}
