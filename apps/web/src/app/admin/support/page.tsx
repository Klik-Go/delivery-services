import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { OpsPage } from "@/components/admin/ops-page";
import { SupportInbox } from "@/components/admin/support-inbox";

export const dynamic = "force-dynamic";

/** Support messages from the in-app Get help form (Phase 14.5): the coordinator's zones only. */
export default async function AdminSupportPage(): Promise<JSX.Element> {
  const t = await getTranslations("Support.inbox");
  return (
    <OpsPage path="/admin/support" title={t("title")} lead={t("lead")}>
      {() => <SupportInbox />}
    </OpsPage>
  );
}
