"use client";

import type { SupportFormView, SupportMessageView } from "@klikgo/core";
import {
  SUPPORT_MESSAGE_MAX,
  SUPPORT_MESSAGE_MIN,
  SUPPORT_TOPICS,
  type SupportTopic,
} from "@klikgo/types";
import { Badge, Button, Skeleton, TextArea } from "@klikgo/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleCheck, LifeBuoy, Phone, WifiOff } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useState, type JSX } from "react";
import type { Wire } from "@/components/admin/wire";
import { FormError } from "@/components/auth/form-error";
import { Chip } from "@/components/customer/chips";
import { StatePanel } from "@/components/customer/states";
import { fetchData, postJson } from "@/lib/post-json";
import { useOnline } from "@/lib/use-online";

type FormData = Wire<SupportFormView>;
type Message = Wire<SupportMessageView>;

const NO_ORDER = "";

function manila(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale === "fil" ? "fil-PH" : "en-PH", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

/**
 * The in-app Get help form (Phase 14.5): a topic, an optional order of theirs (picked for them
 * when they came from an order), and a message. Each message is kept for the KlikGo team and
 * copied to the owner's Google Sheet by the server. States: signed out, loading, error, offline,
 * sent, and an empty "Your messages" list.
 */
export function SupportForm({
  signedIn,
  initialOrderId,
  hasHelpPage,
}: {
  readonly signedIn: boolean;
  readonly initialOrderId: string | null;
  readonly hasHelpPage: boolean;
}): JSX.Element {
  const t = useTranslations("CustomerApp.support");
  const router = useRouter();

  const done = (): void => {
    if (window.history.length > 1) router.back();
    else router.push("/");
  };

  return (
    <div className="bg-canvas flex min-h-dvh flex-col">
      <header className="border-rule bg-sheet sticky top-0 z-30 flex items-center gap-2 border-b px-2 py-2">
        <Button variant="ghost" onClick={done} data-testid="support-done">
          {t("done")}
        </Button>
        <h1 className="text-body text-ink min-w-0 flex-1 truncate text-center font-semibold">
          {t("title")}
        </h1>
        <span aria-hidden className="size-tap" />
      </header>

      <p className="bg-seal-wash text-record text-ink flex items-center justify-center gap-2 px-4 py-2">
        <Phone aria-hidden className="text-seal size-4" />
        <span>
          {t("danger")}{" "}
          <a href="tel:911" className="text-link font-semibold underline underline-offset-2">
            {t("call911")}
          </a>
        </span>
      </p>

      <main className="mx-auto flex w-full max-w-screen-sm flex-1 flex-col gap-6 p-4">
        {signedIn ? (
          <SignedInForm initialOrderId={initialOrderId} />
        ) : (
          <StatePanel
            icon={<LifeBuoy />}
            title={t("signInTitle")}
            lead={t("signInLead")}
            testId="support-sign-in"
            action={
              <Button asChild>
                <Link href={`/auth/sign-in?next=${encodeURIComponent("/support")}`}>
                  {t("signIn")}
                </Link>
              </Button>
            }
          />
        )}
        {hasHelpPage ? (
          <Link
            href="/support/help"
            className="text-link self-center font-semibold underline underline-offset-2"
            data-testid="support-help-page"
          >
            {t("helpPage")}
          </Link>
        ) : null}
      </main>
    </div>
  );
}

function SignedInForm({ initialOrderId }: { readonly initialOrderId: string | null }): JSX.Element {
  const t = useTranslations("CustomerApp.support");
  const online = useOnline();
  const queryClient = useQueryClient();
  const form = useQuery({
    queryKey: ["support-form"],
    queryFn: () => fetchData<FormData>("/api/support/messages", t("failed")),
  });
  const [topic, setTopic] = useState<SupportTopic | null>(null);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<Message | null>(null);

  if (form.isPending) {
    return (
      <div role="status" aria-busy className="flex flex-col gap-3" data-testid="support-loading">
        <span className="sr-only">{t("loadingForm")}</span>
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-32 w-full" rounded="panel" />
      </div>
    );
  }
  if (form.isError) {
    return (
      <StatePanel
        icon={<LifeBuoy />}
        tone="seal"
        title={t("failedTitle")}
        lead={form.error.message}
        testId="support-error"
        action={<Button onClick={() => void form.refetch()}>{t("retry")}</Button>}
      />
    );
  }

  const orders = form.data.orders;
  // The order they came from is picked for them, but only if it is one of theirs.
  const pickedOrder =
    orderId ?? (orders.some((o) => o.id === initialOrderId) ? initialOrderId : null);
  const trimmed = body.trim();
  const ready =
    topic !== null &&
    trimmed.length >= SUPPORT_MESSAGE_MIN &&
    trimmed.length <= SUPPORT_MESSAGE_MAX;

  const send = async (): Promise<void> => {
    if (!topic) return;
    setBusy(true);
    setError(null);
    const result = await postJson<Message>(
      "/api/support/messages",
      { topic, body: trimmed, ...(pickedOrder ? { orderId: pickedOrder } : {}) },
      t("failed"),
    );
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setSent(result.data);
    setBody("");
    setTopic(null);
    setOrderId(null);
    void queryClient.invalidateQueries({ queryKey: ["support-form"] });
  };

  return (
    <>
      {sent ? (
        <StatePanel
          icon={<CircleCheck />}
          title={t("sentTitle")}
          lead={t("sentLead", { code: sent.code })}
          testId="support-sent"
          action={
            <Button variant="secondary" onClick={() => setSent(null)}>
              {t("another")}
            </Button>
          }
        />
      ) : (
        <form
          className="flex flex-col gap-5"
          aria-labelledby="support-form-heading"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <div className="flex flex-col gap-1">
            <h2 id="support-form-heading" className="text-title text-ink">
              {t("formTitle")}
            </h2>
            <p className="text-body text-ink-muted">{t("formLead")}</p>
          </div>

          <fieldset className="flex flex-col gap-2">
            <legend className="text-record text-ink mb-2 font-medium">{t("topicLabel")}</legend>
            <div role="radiogroup" aria-label={t("topicLabel")} className="flex flex-wrap gap-2">
              {SUPPORT_TOPICS.map((key) => (
                <Chip
                  key={key}
                  selected={topic === key}
                  onClick={() => setTopic(key)}
                  testId={`support-topic-${key}`}
                >
                  {t(`topics.${key}`)}
                </Chip>
              ))}
            </div>
          </fieldset>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="support-order" className="text-record text-ink font-medium">
              {t("orderLabel")}
            </label>
            <select
              id="support-order"
              value={pickedOrder ?? NO_ORDER}
              onChange={(event) => setOrderId(event.target.value || null)}
              className="h-tap min-h-tap rounded-control border-rule-strong bg-sheet text-body text-ink focus-visible:outline-action w-full border px-3 focus-visible:outline-2 focus-visible:outline-offset-2"
              data-testid="support-order"
            >
              <option value={NO_ORDER}>{t("noOrder")}</option>
              {orders.map((order) => (
                <option key={order.id} value={order.id}>
                  {order.storeName ? `${order.code} · ${order.storeName}` : order.code}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="support-body" className="text-record text-ink font-medium">
              {t("messageLabel")}
            </label>
            <TextArea
              id="support-body"
              value={body}
              onChange={(event) => setBody(event.target.value)}
              maxLength={SUPPORT_MESSAGE_MAX}
              rows={5}
              aria-describedby="support-body-hint"
              data-testid="support-body"
            />
            <p id="support-body-hint" className="text-label text-ink-muted">
              {t("messageHint", {
                min: SUPPORT_MESSAGE_MIN,
                count: body.length,
                max: SUPPORT_MESSAGE_MAX,
              })}
            </p>
          </div>

          {!online ? (
            <p
              className="text-record text-ink flex items-center gap-2"
              data-testid="support-offline"
            >
              <WifiOff aria-hidden className="text-awaiting size-4" />
              {t("offlineSend")}
            </p>
          ) : null}
          {error ? <FormError message={error} /> : null}
          <Button type="submit" disabled={!ready || busy || !online} data-testid="support-send">
            {busy ? t("sending") : t("send")}
          </Button>
          <p className="text-label text-ink-muted">{t("privacy")}</p>
        </form>
      )}

      <MyMessages messages={form.data.messages} />
    </>
  );
}

function MyMessages({ messages }: { readonly messages: readonly Message[] }): JSX.Element {
  const t = useTranslations("CustomerApp.support");
  const locale = useLocale();
  return (
    <section aria-labelledby="support-mine" className="flex flex-col gap-3">
      <h2 id="support-mine" className="text-title text-ink">
        {t("mineTitle")}
      </h2>
      {messages.length === 0 ? (
        <p className="text-body text-ink-muted" data-testid="support-mine-empty">
          {t("mineEmpty")}
        </p>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="support-mine">
          {messages.map((message) => (
            <li
              key={message.id}
              className="border-rule bg-sheet rounded-panel flex flex-col gap-1 border p-4"
              data-support={message.code}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-record text-ink font-semibold">
                  {t(`topics.${message.topic}`)}
                </span>
                <Badge tone={message.status === "resolved" ? "certified" : "awaiting"}>
                  {t(`status.${message.status}`)}
                </Badge>
              </div>
              <p className="text-label text-ink-muted">
                {[message.code, message.orderCode, manila(message.createdAt, locale)]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <p className="text-body text-ink line-clamp-3 whitespace-pre-line">{message.body}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
