import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { OpsPage } from "@/components/admin/ops-page";
import { PromosRecords } from "@/components/console/promos-records";
import { getInviteOptions } from "@/server/admin/invite-options";

export const dynamic = "force-dynamic";

/** Admin canvas "Promo codes": KlikGo-funded codes, their usage and cost (admins). */
export default async function AdminPromosPage(): Promise<JSX.Element> {
  const [t, tSurfaces, { zones }] = await Promise.all([
    getTranslations("ConsolePromos"),
    getTranslations("Surfaces"),
    getInviteOptions(),
  ]);
  return (
    <OpsPage path="/admin/promos" title={t("title")} lead={t("lead")} heading={false}>
      {({ isAdmin }) =>
        isAdmin ? (
          <PromosRecords zones={zones.map((zone) => ({ id: zone.id, name: zone.name }))} />
        ) : (
          <p className="text-ink">{tSurfaces("forbiddenLead")}</p>
        )
      }
    </OpsPage>
  );
}
