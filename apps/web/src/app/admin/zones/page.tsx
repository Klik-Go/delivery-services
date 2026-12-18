import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { OpsPage } from "@/components/admin/ops-page";
import { AreasRecords } from "@/components/console/areas-records";
import { allows } from "@/lib/console-rules";

export const dynamic = "force-dynamic";

/** Admin canvas "Allowed areas": coverage map and areas (admins edit; coordinators look). */
export default async function AdminZonesPage(): Promise<JSX.Element> {
  const t = await getTranslations("ConsoleAreas");
  return (
    <OpsPage path="/admin/zones" title={t("title")} lead={t("lead")} heading={false}>
      {({ isAdmin, access }) => <AreasRecords isAdmin={isAdmin && allows(access, "areas.edit")} />}
    </OpsPage>
  );
}
