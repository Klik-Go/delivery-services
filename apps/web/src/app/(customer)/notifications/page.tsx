import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { InboxView } from "@/components/customer/inbox/inbox-view";
import { getSessionUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("CustomerApp.inbox"))("title") };
}

/** The customer's notifications: order updates, newest first, with mark-as-read. */
export default async function NotificationsPage(): Promise<JSX.Element> {
  const user = await getSessionUser();
  if (!user) redirect("/auth/sign-in?next=/notifications");
  const t = await getTranslations("CustomerApp.inbox");
  return (
    <main className="mx-auto flex w-full max-w-screen-sm flex-col gap-4 px-4 py-4">
      <h1 className="text-document text-ink">{t("title")}</h1>
      <InboxView />
    </main>
  );
}
