import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { z } from "zod";
import { ChatThread } from "@/components/chat/chat-thread";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("Chat"))("title") };
}

/** The store team's chat with the customer on one order (the layout checks the store sign-in). */
export default async function MerchantChatPage({
  params,
}: {
  readonly params: Promise<{ orderId: string }>;
}): Promise<JSX.Element> {
  const { orderId } = await params;
  if (!z.uuid().safeParse(orderId).success) notFound();
  return <ChatThread orderId={orderId} channel="store" backHref="/merchant/orders" />;
}
