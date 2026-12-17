import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { OpsPage } from "@/components/admin/ops-page";
import { RolesRecords } from "@/components/console/roles-records";

export const dynamic = "force-dynamic";

/** Admin canvas "Roles and permissions": built-in roles (read-only) and custom roles (roles.view). */
export default async function AdminRolesPage(): Promise<JSX.Element> {
  const t = await getTranslations("ConsoleRoles");
  return (
    <OpsPage path="/admin/roles" title={t("title")} lead={t("lead")} heading={false}>
      {() => <RolesRecords />}
    </OpsPage>
  );
}
