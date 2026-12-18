"use client";

import type { OrderStatus, PaymentMethod } from "@klikgo/types";
import { Badge } from "@klikgo/ui";
import { useTranslations } from "next-intl";
import type { JSX } from "react";

type Tone = "certified" | "seal" | "awaiting" | "action" | "muted";

const ORDER_TONE: Record<OrderStatus, Tone> = {
  awaiting_payment: "muted",
  placed: "awaiting",
  accepted: "awaiting",
  preparing: "awaiting",
  ready: "awaiting",
  picked_up: "action",
  delivered: "certified",
  rejected: "seal",
  cancelled: "seal",
  failed_delivery: "seal",
};

/** A status pill: a dot and the word, so colour is never the only signal. */
export function StatusPill({
  tone,
  label,
}: {
  readonly tone: Tone;
  readonly label: string;
}): JSX.Element {
  return (
    <Badge tone={tone} className="whitespace-nowrap">
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {label}
    </Badge>
  );
}

/** An order's status; an accepted order with no rider yet reads "Finding rider". */
export function OrderStatusPill({
  status,
  hasRider,
}: {
  readonly status: OrderStatus;
  readonly hasRider: boolean;
}): JSX.Element {
  const t = useTranslations("Overview.status");
  const tRecords = useTranslations("Records");
  const finding =
    !hasRider && (status === "accepted" || status === "preparing" || status === "ready");
  return finding ? (
    <StatusPill tone="awaiting" label={tRecords("findingRider")} />
  ) : (
    <StatusPill tone={ORDER_TONE[status]} label={t(status)} />
  );
}

/** "Cash on delivery", "GCash", … */
export function useMethodLabel(): (method: PaymentMethod) => string {
  const t = useTranslations("Records.method");
  return (method) => t(method);
}
