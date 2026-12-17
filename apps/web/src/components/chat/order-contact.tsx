"use client";

import { Button } from "@klikgo/ui";
import { useQuery } from "@tanstack/react-query";
import { MessageCircle, Phone } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState, type JSX } from "react";
import { fetchData } from "@/lib/post-json";
import { useLiveTopic } from "@/lib/realtime";
import { CallSheet } from "./call-sheet";
import { chatHref, initials, type OrderChatsJson } from "./chat-wire";

/**
 * The customer's way to reach people on an order: "Message the store", "Message your rider"
 * (each with its unread count) and "Call your rider" through the private line while the rider
 * has the job. Shows nothing until the order is placed.
 */
export function OrderContact({ orderId }: { readonly orderId: string }): JSX.Element | null {
  const t = useTranslations("Chat");
  const [callOpen, setCallOpen] = useState(false);
  const summary = useQuery({
    queryKey: ["chat-summary", orderId],
    queryFn: () => fetchData<OrderChatsJson>(`/api/orders/${orderId}/chats`, t("failed")),
  });
  useLiveTopic(`order:${orderId}`, () => void summary.refetch(), ["chat", "status"]);

  const chats = summary.data?.chats ?? [];
  if (chats.length === 0) return null;
  const rider = chats.find((chat) => chat.channel === "rider");
  const riderName = rider?.counterpart.name ?? t("riderFallback");

  return (
    <section
      aria-labelledby="order-contact"
      className="rounded-panel border-rule bg-sheet shadow-panel flex flex-col gap-2 border p-4"
      data-testid="order-contact"
    >
      <h2 id="order-contact" className="text-title text-ink">
        {t("contactTitle")}
      </h2>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {chats.map((chat) => (
          <Button key={chat.channel} asChild variant="secondary">
            <Link
              href={chatHref("customer", orderId, chat.channel)}
              data-testid={`message-${chat.channel}`}
            >
              <MessageCircle aria-hidden className="size-5" />
              {chat.channel === "store" ? t("messageStore") : t("messageRider")}
              {chat.unread > 0 ? (
                <span className="bg-action text-label ml-1 inline-flex min-w-5 items-center justify-center rounded-full px-1.5 font-semibold text-white tabular-nums">
                  <span aria-hidden>{chat.unread}</span>
                  <span className="sr-only">{t("newMessages", { count: chat.unread })}</span>
                </span>
              ) : null}
            </Link>
          </Button>
        ))}
        {rider?.canCall ? (
          <Button onClick={() => setCallOpen(true)} data-testid="call-rider">
            <Phone aria-hidden className="size-5" />
            {t("callRider")}
          </Button>
        ) : null}
      </div>
      {rider?.canCall ? (
        <CallSheet
          open={callOpen}
          onClose={() => setCallOpen(false)}
          orderId={orderId}
          to="rider"
          name={riderName}
          initialsText={initials(rider.counterpart.name, t("riderFallback"))}
        />
      ) : null}
    </section>
  );
}
