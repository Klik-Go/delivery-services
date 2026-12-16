import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { OpsPage } from "@/components/admin/ops-page";
import { SalesRecords } from "@/components/console/sales-records";
import { getInviteOptions } from "@/server/admin/invite-options";

export const dynamic = "force-dynamic";

/** Admin canvas "Sales": sales, commission, refunds and manual ledger adjustments (admins). */
export default async function AdminSalesPage(): Promise<JSX.Element> {
  const t = await getTranslations("ConsoleSales");
  const tSurfaces = await getTranslations("Surfaces");
  const { zones } = await getInviteOptions();
  return (
    <OpsPage path="/admin/sales" title={t("title")} lead={t("lead")} heading={false}>
      {({ isAdmin }) =>
        isAdmin ? (
          <SalesRecords zones={zones.map((zone) => ({ id: zone.id, name: zone.name }))} />
        ) : (
          <p className="text-ink">{tSurfaces("forbiddenLead")}</p>
        )
      }
    </OpsPage>
  );
}
