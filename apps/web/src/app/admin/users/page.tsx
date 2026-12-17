import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { OpsPage } from "@/components/admin/ops-page";
import { UsersRecords } from "@/components/console/users-records";
import { getInviteOptions } from "@/server/admin/invite-options";

export const dynamic = "force-dynamic";

/** Admin canvas "Users": everyone who signs in to KlikGo's staff tools (users.view). */
export default async function AdminUsersPage(): Promise<JSX.Element> {
  const t = await getTranslations("ConsoleUsers");
  return (
    <OpsPage path="/admin/users" title={t("title")} lead={t("lead")} heading={false}>
      {() => <UsersScreen />}
    </OpsPage>
  );
}

/** Loads the stores and areas an invite can be scoped to, only for people allowed in. */
async function UsersScreen(): Promise<JSX.Element> {
  const options = await getInviteOptions();
  return <UsersRecords merchants={options.merchants} zones={options.zones} />;
}
