import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { PointsCard } from "@/components/retention/points-card";
import { RewardsView } from "@/components/retention/rewards-view";
import { getContainer } from "@/server/container";
import { getSessionUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("Retention.rewards"))("title") };
}

/** Points and tier (once launched), referral code, stamp card and vouchers. */
export default async function RewardsPage(): Promise<JSX.Element> {
  const user = await getSessionUser();
  if (!user) redirect("/auth/sign-in?next=/rewards");
  const [t, points] = await Promise.all([
    getTranslations("Retention.rewards"),
    // Missing until an admin launches points (Phase 14.10): then the card is left out.
    getContainer().points.forCustomer(user),
  ]);
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-screen-sm flex-col gap-4 px-4 py-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-ink text-2xl font-bold">{t("title")}</h1>
        <Link href="/orders" className="text-link min-h-tap inline-flex items-center font-semibold">
          {t("orders")}
        </Link>
      </div>
      {points.ok ? <PointsCard points={points.value} /> : null}
      <RewardsView />
    </main>
  );
}
