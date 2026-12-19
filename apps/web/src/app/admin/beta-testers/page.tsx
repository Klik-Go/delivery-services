import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { BetaTestersAdmin } from "@/components/admin/beta-testers-admin";
import { OpsPage } from "@/components/admin/ops-page";

export const dynamic = "force-dynamic";

/** The beta list (Phase 14.11): numbers that may use the test code while SMS is off (admins). */
export default async function AdminBetaTestersPage(): Promise<JSX.Element> {
  const t = await getTranslations("BetaTesters");
  return (
    <OpsPage path="/admin/beta-testers" title={t("title")} lead={t("lead")}>
      {() => <BetaTestersAdmin />}
    </OpsPage>
  );
}
