import type { OpeningStatus } from "@klikgo/core";
import { Clock } from "lucide-react";
import { useTranslations } from "next-intl";
import type { JSX } from "react";
import { useOpensAtText } from "./opening-label";
import { StatePanel } from "./states";

const SLOT_TIME = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Manila",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/**
 * The one "this store is closed" message, shown the same way on the store page, the cart and
 * checkout: who is closed, when it opens, and whether the order can still be scheduled for later
 * today or has to wait. Renders nothing while the store is open.
 */
export function ClosedNotice({
  store,
  opening,
  firstSlot,
  testId,
}: {
  readonly store: string;
  readonly opening: OpeningStatus;
  /** First "later today" delivery time (ISO), or null when the order has to wait. */
  readonly firstSlot: string | null;
  readonly testId: string;
}): JSX.Element | null {
  const t = useTranslations("Customer");
  const opensAt = useOpensAtText();
  if (opening.open) return null;
  const when = opensAt(opening.opensAt);
  const next = firstSlot
    ? t("closedNotice.laterToday", { time: SLOT_TIME.format(new Date(firstSlot)) })
    : when
      ? t("closedNotice.wait")
      : t("closedNotice.paused");
  return (
    <div
      role="status"
      className="bg-awaiting-wash border-awaiting/40 rounded-panel flex items-start gap-3 border px-3 py-3"
      data-testid={testId}
      data-orderable={firstSlot ? "later" : "no"}
    >
      <Clock aria-hidden className="text-awaiting mt-0.5 size-5 shrink-0" />
      <div className="flex flex-col gap-0.5">
        <p className="text-body text-ink font-semibold">{t("closedNotice.title", { store })}</p>
        <p className="text-record text-ink">{when ? `${when}. ${next}` : next}</p>
      </div>
    </div>
  );
}

/** Home, when every store near the pin is closed: one panel above the rails with the first opening. */
export function AllClosedPanel({
  opensAt,
}: {
  readonly opensAt: OpeningStatus["opensAt"];
}): JSX.Element {
  const t = useTranslations("CustomerApp.home");
  const first = useOpensAtText()(opensAt);
  return (
    <StatePanel
      icon={<Clock />}
      tone="awaiting"
      title={t("allClosedTitle")}
      lead={first ? t("allClosedLead", { opens: first }) : t("allClosedLeadNoTime")}
      testId="home-all-closed"
    />
  );
}
