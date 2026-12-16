import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { OpsPage } from "@/components/admin/ops-page";
import { RidersRecords } from "@/components/console/riders-records";
import { getInviteOptions } from "@/server/admin/invite-options";
import { getContainer } from "@/server/container";

export const dynamic = "force-dynamic";

/** Admin canvas "Riders": the fleet in the person's zones, KYC in the drawer, edit and suspend. */
export default async function AdminRidersPage(): Promise<JSX.Element> {
  const t = await getTranslations("ConsoleRiders");
  const { zones } = await getInviteOptions();
  return (
    <OpsPage path="/admin/riders" title={t("title")} lead={t("lead")} heading={false}>
      {({ user, isAdmin }) => {
        const mine = isAdmin
          ? zones
          : zones.filter((zone) => getContainer().authz.zoneIdsOf(user).includes(zone.id));
        return <RidersRecords zones={mine.map((zone) => ({ id: zone.id, name: zone.name }))} />;
      }}
    </OpsPage>
  );
}
