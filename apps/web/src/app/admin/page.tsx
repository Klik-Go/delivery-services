import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { ConsoleOverviewView } from "@/components/console/console-overview";
import { OpsPage } from "@/components/admin/ops-page";
import { toWire } from "@/components/admin/wire";
import { getContainer } from "@/server/container";

export const dynamic = "force-dynamic";

/** The console's home (admin canvas "Dashboard overview"); the first paint has the figures. */
export default async function AdminPage(): Promise<JSX.Element> {
  const t = await getTranslations("Overview");
  return (
    <OpsPage path="/admin" title={t("title")} lead={t("lead")} heading={false}>
      {async ({ user, isAdmin }) => {
        const overview = await getContainer().consoleOverview.overview(user);
        return (
          <ConsoleOverviewView
            initial={overview.ok ? toWire(overview.value) : null}
            isAdmin={isAdmin}
          />
        );
      }}
    </OpsPage>
  );
}
