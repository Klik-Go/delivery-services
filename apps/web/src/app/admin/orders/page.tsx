import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { OpsPage } from "@/components/admin/ops-page";
import { OrdersRecords } from "@/components/console/orders-records";
import { getInviteOptions } from "@/server/admin/invite-options";
import { getContainer } from "@/server/container";

export const dynamic = "force-dynamic";

/** Admin canvas "Orders": every order in the person's zones, with CRUD mapped to operations. */
export default async function AdminOrdersPage(): Promise<JSX.Element> {
  const t = await getTranslations("ConsoleOrders");
  const { zones } = await getInviteOptions();
  return (
    <OpsPage path="/admin/orders" title={t("title")} lead={t("lead")} heading={false}>
      {({ user, isAdmin }) => {
        const mine = isAdmin
          ? zones
          : zones.filter((zone) => getContainer().authz.zoneIdsOf(user).includes(zone.id));
        return <OrdersRecords zones={mine.map((zone) => ({ id: zone.id, name: zone.name }))} />;
      }}
    </OpsPage>
  );
}
