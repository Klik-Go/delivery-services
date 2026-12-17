import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { OpsPage } from "@/components/admin/ops-page";
import { AreasRecords } from "@/components/console/areas-records";

export const dynamic = "force-dynamic";

/** Admin canvas "Allowed areas": coverage map and areas (admins edit; coordinators look). */
export default async function AdminZonesPage(): Promise<JSX.Element> {
  const t = await getTranslations("ConsoleAreas");
  return (
    <OpsPage path="/admin/zones" title={t("title")} lead={t("lead")} heading={false}>
      {({ isAdmin }) => <AreasRecords isAdmin={isAdmin} />}
    </OpsPage>
  );
}
