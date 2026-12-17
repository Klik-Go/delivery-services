import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { ChatListView } from "@/components/chat/chat-list-view";
import { getSessionUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("Chat"))("title") };
}

/** The customer's Chats tab: conversations with stores and riders, newest first. */
export default async function ChatsPage(): Promise<JSX.Element> {
  const user = await getSessionUser();
  if (!user) redirect("/auth/sign-in?next=/chats");
  const t = await getTranslations("Chat");
  return (
    <main className="mx-auto flex w-full max-w-screen-sm flex-col gap-4 px-4 py-4">
      <h1 className="text-document text-ink">{t("title")}</h1>
      <ChatListView />
    </main>
  );
}
