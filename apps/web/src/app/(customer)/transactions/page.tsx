import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { TransactionsView } from "@/components/customer/money/transactions-view";
import { OrdersTabs } from "@/components/customer/orders-tabs";
import { getSessionUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("CustomerApp.money"))("title") };
}

/** Six months of the customer's payments, refunds, savings and tips, as a chart or a table. */
export default async function TransactionsPage(): Promise<JSX.Element> {
  const user = await getSessionUser();
  if (!user) redirect("/auth/sign-in?next=/transactions");
  const t = await getTranslations("CustomerApp.money");
  return (
    <main className="mx-auto flex w-full max-w-screen-sm flex-col gap-4 px-4 py-4">
      <h1 className="text-document text-ink">{t("title")}</h1>
      <OrdersTabs current="transactions" />
      <TransactionsView />
    </main>
  );
}
