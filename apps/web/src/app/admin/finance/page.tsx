import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { FinanceConsole } from "@/components/admin/finance-console";
import { OpsPage } from "@/components/admin/ops-page";
import { PayoutsRecords } from "@/components/console/payouts-records";

export const dynamic = "force-dynamic";

/**
 * Admin canvas "Payouts": every payout across weeks (admins). Area coordinators only handle the
 * cash riders hand in, so they get that part of the finance console here.
 */
export default async function AdminFinancePage(): Promise<JSX.Element> {
  const t = await getTranslations("ConsolePayouts");
  const tFinance = await getTranslations("Finance");
  return (
    <OpsPage path="/admin/finance" title={t("title")} lead={t("lead")} heading={false}>
      {({ isAdmin }) =>
        isAdmin ? (
          <PayoutsRecords />
        ) : (
          <>
            <div className="flex flex-col gap-1">
              <h1 className="font-heading text-document text-ink font-bold">{tFinance("title")}</h1>
              <p className="text-body text-ink-muted max-w-prose">{tFinance("lead")}</p>
            </div>
            <FinanceConsole isAdmin={false} initialWeek={null} />
          </>
        )
      }
    </OpsPage>
  );
}
