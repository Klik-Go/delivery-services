"use client";

import { formatPeso, type OrderView } from "@klikgo/core";
import { Button } from "@klikgo/ui";
import { CircleCheck, CircleX, Loader, ShieldCheck, Wallet } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { JSX } from "react";
import { StatePanel } from "./states";

/** What the payment step shows for an order (canvas: Payment). */
export type PaymentStage = "waiting" | "confirming" | "failed" | "received" | null;

/**
 * Picks the payment stage from the order and how the customer came back from the payment page
 * (`?paid=1` or `?cancelled=1`). Cash orders and orders already moving have no payment step,
 * except right after an online payment, when the receipt shows once.
 */
export function paymentStage(
  order: Pick<OrderView, "status" | "paymentStatus" | "paymentMethod">,
  returned: "paid" | "cancelled" | null,
): PaymentStage {
  if (order.paymentMethod === "cod") return null;
  if (order.status === "awaiting_payment") {
    if (order.paymentStatus === "failed" || returned === "cancelled") return "failed";
    if (returned === "paid") return "confirming";
    return "waiting";
  }
  if (returned === "paid" && order.paymentStatus === "paid") return "received";
  return null;
}

/**
 * The online payment step on the order screen: waiting for the wallet, confirming after the
 * customer comes back, the receipt once PayMongo says paid, or a retry when it didn't go through.
 * Amounts come from the order; the card or wallet details never reach Klik Go.
 */
export function PaymentPanel({
  order,
  stage,
  methodLabel,
}: {
  readonly order: OrderView;
  readonly stage: Exclude<PaymentStage, null>;
  readonly methodLabel: string;
}): JSX.Element {
  const t = useTranslations("CustomerApp.payment");
  const locale = useLocale();
  const total = formatPeso(order.totalCentavos);
  const payAgain = order.checkoutUrl ? (
    <Button size="tap" asChild className="w-full">
      <a href={order.checkoutUrl}>
        {stage === "failed" ? t("tryAgain", { method: methodLabel }) : t("openPage")}
      </a>
    </Button>
  ) : null;
  const trust = (
    <p className="text-label text-ink-muted flex items-start gap-2">
      <ShieldCheck aria-hidden className="text-certified mt-0.5 size-4 shrink-0" />
      {t("trust")}
    </p>
  );

  if (stage === "received") {
    const date = new Intl.DateTimeFormat(locale === "fil" ? "fil-PH" : "en-PH", {
      timeZone: "Asia/Manila",
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(order.createdAt));
    return (
      <section
        aria-labelledby="payment-received"
        className="bg-certified-wash border-certified/30 rounded-panel shadow-panel flex flex-col gap-3 border p-4"
        data-testid="payment-received"
      >
        <div className="flex items-center gap-3">
          <span className="bg-sheet text-certified rounded-control inline-flex size-10 shrink-0 items-center justify-center">
            <CircleCheck aria-hidden className="size-5" />
          </span>
          <div className="flex flex-col">
            <h2 id="payment-received" className="text-body text-ink font-semibold">
              {t("received")}
            </h2>
            <span className="text-title text-ink font-mono tabular-nums">{total}</span>
          </div>
        </div>
        <p className="text-record text-ink">{t("receivedLead", { store: order.merchantName })}</p>
        <dl className="bg-sheet rounded-control text-record flex flex-col gap-1.5 p-3">
          <div className="flex justify-between gap-3">
            <dt className="text-ink-muted">{t("order")}</dt>
            <dd className="text-ink font-mono">{order.code}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-ink-muted">{t("paidWith")}</dt>
            <dd className="text-ink">{methodLabel}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-ink-muted">{t("date")}</dt>
            <dd className="text-ink">{date}</dd>
          </div>
        </dl>
      </section>
    );
  }

  if (stage === "failed")
    return (
      <div className="flex flex-col gap-3" data-testid="payment-failed">
        <StatePanel
          icon={<CircleX />}
          tone="seal"
          title={t("failedTitle")}
          lead={t("failedLead")}
          action={payAgain}
        />
        {trust}
      </div>
    );

  return (
    <section
      aria-labelledby="payment-waiting"
      className="bg-sheet border-rule rounded-panel shadow-panel flex flex-col gap-3 border p-4"
      data-testid={stage === "confirming" ? "payment-confirming" : "payment-waiting"}
    >
      <div className="flex items-center gap-3">
        <span className="bg-aura-wash text-aura rounded-control inline-flex size-10 shrink-0 items-center justify-center">
          {stage === "confirming" ? (
            <Loader aria-hidden className="size-5 motion-safe:animate-spin" />
          ) : (
            <Wallet aria-hidden className="size-5" />
          )}
        </span>
        <h2 id="payment-waiting" className="text-body text-ink font-semibold" role="status">
          {stage === "confirming" ? t("confirming") : t("waiting", { method: methodLabel })}
        </h2>
      </div>
      <p className="text-record text-ink">
        {stage === "confirming"
          ? t("confirmingLead")
          : t("waitingLead", { total, method: methodLabel })}
      </p>
      {stage === "waiting" ? payAgain : null}
      {trust}
    </section>
  );
}
