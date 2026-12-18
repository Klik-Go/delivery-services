"use client";

import { Button } from "@klikgo/ui";
import { MessageCircle, Phone } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState, type JSX } from "react";
import { CallSheet } from "./call-sheet";
import { chatHref } from "./chat-wire";

/**
 * The rider's way to reach the customer on their current job: a chat and a call through Klik
 * Go's private line. The rider never sees the customer's full number, and the customer never
 * sees the rider's.
 */
export function CustomerContact({ orderId }: { readonly orderId: string }): JSX.Element {
  const t = useTranslations("Chat");
  const [callOpen, setCallOpen] = useState(false);
  return (
    <div className="flex flex-wrap gap-2 pt-1">
      <Button asChild variant="secondary">
        <Link href={chatHref("rider", orderId, "rider")} data-testid="message-customer">
          <MessageCircle aria-hidden className="size-5" />
          {t("messageCustomer")}
        </Link>
      </Button>
      <Button onClick={() => setCallOpen(true)} data-testid="call-customer">
        <Phone aria-hidden className="size-5" />
        {t("callCustomer")}
      </Button>
      <CallSheet
        open={callOpen}
        onClose={() => setCallOpen(false)}
        orderId={orderId}
        to="customer"
        name={t("customerFallback")}
        initialsText={t("customerFallback").charAt(0)}
      />
    </div>
  );
}
