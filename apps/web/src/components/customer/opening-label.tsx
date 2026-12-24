import type { OpeningStatus } from "@klikgo/core";
import { Clock } from "lucide-react";
import { useTranslations } from "next-intl";
import type { JSX } from "react";

/**
 * Words for a next opening: "Opens 17:00" / "Opens tomorrow 07:00" / "Opens Wed 07:00", or null
 * when no time is known. Works in server and client components.
 */
export function useOpensAtText(): (at: OpeningStatus["opensAt"]) => string | null {
  const t = useTranslations("Customer");
  return (at) => {
    if (!at) return null;
    if (at.day === "today") return t("opensToday", { time: at.time });
    if (at.day === "tomorrow") return t("opensTomorrow", { time: at.time });
    return t("opensDay", { day: t(`days.${at.day}`), time: at.time });
  };
}

/**
 * "Closed · Opens 17:00" for a store that is not open now. Amber with a clock so it reads as
 * "not now" at a glance on a busy card, not as a quiet grey footnote (Dec 23 report).
 */
export function OpeningLabel({ opening }: { readonly opening: OpeningStatus }): JSX.Element | null {
  const t = useTranslations("Customer");
  const opensAt = useOpensAtText();
  if (opening.open) return null;
  const when = opensAt(opening.opensAt);
  return (
    <span
      className="bg-awaiting-wash text-awaiting rounded-control text-label inline-flex items-center gap-1 self-start px-2 py-0.5 font-semibold"
      data-testid="closed-label"
    >
      <Clock aria-hidden className="size-3.5 shrink-0" />
      {t("closed")}
      {when ? ` · ${when}` : ""}
    </span>
  );
}
