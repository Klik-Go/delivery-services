import type { OpeningStatus } from "@klikgo/core";
import { Clock } from "lucide-react";
import { useTranslations } from "next-intl";
import type { JSX } from "react";
import { formatClock } from "@/lib/format-time";

/**
 * Words for a next opening: "Opens 5:00 PM" / "Opens tomorrow 7:00 AM" / "Opens Wed 7:00 AM", or null
 * when no time is known. Works in server and client components.
 */
export function useOpensAtText(): (at: OpeningStatus["opensAt"]) => string | null {
  const t = useTranslations("Customer");
  return (at) => {
    if (!at) return null;
    const time = formatClock(at.time);
    if (at.day === "today") return t("opensToday", { time });
    if (at.day === "tomorrow") return t("opensTomorrow", { time });
    return t("opensDay", { day: t(`days.${at.day}`), time });
  };
}

/**
 * "Closed · Opens 5:00 PM" for a store that is not open now. Amber with a clock so it reads as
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
