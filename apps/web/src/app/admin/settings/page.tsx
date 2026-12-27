import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { OpsPage } from "@/components/admin/ops-page";
import { SettingsRecords } from "@/components/console/settings-records";

export const dynamic = "force-dynamic";

/** Feature flags and their settings (admins; Phase 14.2f look). */
export default async function AdminSettingsPage(): Promise<JSX.Element> {
  const [t, tSurfaces] = await Promise.all([
    getTranslations("Ops.settings"),
    getTranslations("Surfaces"),
  ]);
  return (
    <OpsPage path="/admin/settings" title={t("title")} lead={t("lead")} heading={false}>
      {({ isAdmin }) =>
        isAdmin ? (
          <SettingsRecords />
        ) : (
          <div className="flex flex-col gap-1">
            <h1 className="font-heading text-document text-ink font-bold">{t("title")}</h1>
            <p className="text-ink">{tSurfaces("forbiddenLead")}</p>
          </div>
        )
      }
    </OpsPage>
  );
}
