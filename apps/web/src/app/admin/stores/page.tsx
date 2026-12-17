import { CONSOLE_MERCHANT_TABS } from "@klikgo/types";
import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { OpsPage } from "@/components/admin/ops-page";
import { MerchantsRecords } from "@/components/console/merchants-records";
import { allows } from "@/lib/console-rules";
import { getInviteOptions } from "@/server/admin/invite-options";
import { getContainer } from "@/server/container";

export const dynamic = "force-dynamic";

/**
 * Admin canvas "Merchants": stores and waiting partner applications in the person's zones.
 * `?tab=pending` opens straight on the applications (links from the overview land there).
 */
export default async function AdminStoresPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<JSX.Element> {
  const t = await getTranslations("ConsoleMerchants");
  const { zones } = await getInviteOptions();
  const { tab } = await searchParams;
  const initialTab = CONSOLE_MERCHANT_TABS.find((id) => id === tab) ?? "all";
  return (
    <OpsPage path="/admin/stores" title={t("title")} lead={t("lead")} heading={false}>
      {({ user, isAdmin, access }) => {
        const mine = isAdmin
          ? zones
          : zones.filter((zone) => getContainer().authz.zoneIdsOf(user).includes(zone.id));
        return (
          <MerchantsRecords
            zones={mine.map((zone) => ({ id: zone.id, name: zone.name }))}
            // A custom role without merchant changes sees the screen read-only.
            isAdmin={isAdmin && allows(access, "merchants.edit")}
            initialTab={initialTab}
          />
        );
      }}
    </OpsPage>
  );
}
