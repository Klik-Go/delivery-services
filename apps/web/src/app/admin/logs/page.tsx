import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { OpsPage } from "@/components/admin/ops-page";
import { LogsRecords } from "@/components/console/logs-records";

export const dynamic = "force-dynamic";

/** Admin canvas "Activity logs": the audit log, read-only (logs.view). */
export default async function AdminLogsPage(): Promise<JSX.Element> {
  const t = await getTranslations("ConsoleLogs");
  return (
    <OpsPage path="/admin/logs" title={t("title")} lead={t("lead")} heading={false}>
      {() => <LogsRecords />}
    </OpsPage>
  );
}
