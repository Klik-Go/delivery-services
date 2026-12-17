"use client";

import { Button } from "@klikgo/ui";
import { Phone } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type JSX } from "react";
import { BottomSheet } from "@/components/customer/bottom-sheet";
import { postJson } from "@/lib/post-json";

type CallState =
  | { kind: "idle" }
  | { kind: "calling" }
  | { kind: "connecting" }
  | { kind: "failed"; message: string };

/**
 * "Call {name}?" (docs/REDESIGN.md 14.4): asks first, then has Klik Go ring the caller's phone
 * and join the other side through a private line. Neither side sees the other's number; until a
 * calling provider is switched on, the server says so and the sheet shows that message.
 */
export function CallSheet({
  open,
  onClose,
  orderId,
  to,
  name,
  initialsText,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly orderId: string;
  readonly to: "rider" | "customer";
  readonly name: string;
  readonly initialsText: string;
}): JSX.Element {
  const t = useTranslations("Chat");
  const [state, setState] = useState<CallState>({ kind: "idle" });

  const close = (): void => {
    setState({ kind: "idle" });
    onClose();
  };

  const call = async (): Promise<void> => {
    setState({ kind: "calling" });
    const result = await postJson<{ status: "connecting" }>(
      `/api/orders/${orderId}/call`,
      { to },
      t("callFailed"),
    );
    setState(result.ok ? { kind: "connecting" } : { kind: "failed", message: result.message });
  };

  return (
    <BottomSheet
      open={open}
      onClose={close}
      title={t("callTitle", { name })}
      closeLabel={t("callNotNow")}
      footer={
        state.kind === "connecting" ? (
          <Button variant="secondary" className="w-full" onClick={close}>
            {t("back")}
          </Button>
        ) : (
          <div className="flex flex-col gap-2">
            <Button
              className="w-full"
              disabled={state.kind === "calling"}
              onClick={() => void call()}
              data-testid="call-confirm"
            >
              <Phone aria-hidden className="size-4" />
              {t("callConfirm")}
            </Button>
            <Button variant="secondary" className="w-full" onClick={close}>
              {t("callNotNow")}
            </Button>
          </div>
        )
      }
    >
      <div className="flex flex-col items-center gap-3 py-2 text-center">
        <span
          aria-hidden
          className="bg-action grid size-16 place-items-center rounded-full text-xl font-semibold text-white"
        >
          {initialsText}
        </span>
        <p className="text-body text-ink-muted max-w-prose">{t("callLead")}</p>
        {state.kind === "connecting" ? (
          <p role="status" className="text-body text-ink font-semibold" data-testid="call-status">
            {t("calling")}
          </p>
        ) : null}
        {state.kind === "failed" ? (
          <p role="alert" className="text-body text-seal" data-testid="call-status">
            {state.message}
          </p>
        ) : null}
      </div>
    </BottomSheet>
  );
}
