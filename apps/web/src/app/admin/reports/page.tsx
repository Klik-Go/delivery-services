import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { OpsPage } from "@/components/admin/ops-page";
import { ReportsRecords } from "@/components/console/reports-records";
import { getInviteOptions } from "@/server/admin/invite-options";

export const dynamic = "force-dynamic";

/** Admin canvas "Reports": run a report now or have it made on a schedule (reports.view). */
export default async function AdminReportsPage(): Promise<JSX.Element> {
  const t = await getTranslations("ConsoleReports");
  return (
    <OpsPage path="/admin/reports" title={t("title")} lead={t("lead")} heading={false}>
      {() => <ReportsScreen />}
    </OpsPage>
  );
}

/** Loads the areas a report can be limited to, only for people allowed in. */
async function ReportsScreen(): Promise<JSX.Element> {
  const { zones } = await getInviteOptions();
  return <ReportsRecords areas={zones} />;
}
