import { ChatThreadParamsSchema } from "@klikgo/types";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { ChatThread } from "@/components/chat/chat-thread";
import { getSessionUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("Chat"))("title") };
}

/** One of the customer's order chats: with the store, or with their rider. */
export default async function CustomerChatPage({
  params,
}: {
  readonly params: Promise<{ orderId: string; channel: string }>;
}): Promise<JSX.Element> {
  const parsed = ChatThreadParamsSchema.safeParse(await params);
  if (!parsed.success) notFound();
  const { orderId, channel } = parsed.data;
  const user = await getSessionUser();
  if (!user) redirect(`/auth/sign-in?next=/orders/${orderId}/chat/${channel}`);
  return (
    <ChatThread
      orderId={orderId}
      channel={channel}
      backHref="/chats"
      trackHref={`/orders/${orderId}`}
      supportHref="/support"
    />
  );
}
