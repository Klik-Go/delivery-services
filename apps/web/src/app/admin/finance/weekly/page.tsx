import { weekStarting } from "@klikgo/core";
import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { FinanceConsole } from "@/components/admin/finance-console";
import { OpsPage } from "@/components/admin/ops-page";

export const dynamic = "force-dynamic";

/** One week at a time: settle, pay, the cash riders hand in and the weekly report (admins). */
export default async function AdminFinanceWeekPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<JSX.Element> {
  const t = await getTranslations("Finance");
  const requested = (await searchParams).week;
  const week = typeof requested === "string" && weekStarting(requested) ? requested : null;
  return (
    <OpsPage path="/admin/finance/weekly" title={t("title")} lead={t("lead")}>
      {({ isAdmin }) => <FinanceConsole isAdmin={isAdmin} initialWeek={week} />}
    </OpsPage>
  );
}
