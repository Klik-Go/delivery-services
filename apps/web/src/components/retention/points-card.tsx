import { formatPeso, type CustomerPoints } from "@klikgo/core";
import { getTranslations } from "next-intl/server";
import type { JSX } from "react";

/**
 * The customer's Klik Go points and tier (Phase 14.10). Only rendered once an admin has
 * launched points; before that the page leaves it out.
 */
export async function PointsCard({
  points,
}: {
  readonly points: CustomerPoints;
}): Promise<JSX.Element> {
  const t = await getTranslations("Retention.rewards");
  return (
    <section
      aria-labelledby="points-heading"
      className="border-border flex flex-col gap-2 rounded-xl border p-4"
      data-testid="points-card"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="points-heading" className="text-ink text-lg font-bold">
          {t("pointsTitle")}
        </h2>
        <span className="bg-aura-wash text-aura-strong rounded-full px-3 py-1 text-sm font-semibold">
          {t(`tiers.${points.tier}`)}
        </span>
      </div>
      <p className="text-ink text-2xl font-bold" data-testid="points-count">
        {t("pointsCount", { points: points.points })}
      </p>
      <p className="text-ink-muted text-sm">
        {points.next
          ? t("pointsNext", { count: points.next.pointsToGo, tier: t(`tiers.${points.next.tier}`) })
          : t("pointsTop")}
      </p>
      <p className="text-ink-muted text-sm">
        {t("pointsLead", { amount: formatPeso(points.centavosPerPoint) })}
      </p>
    </section>
  );
}
