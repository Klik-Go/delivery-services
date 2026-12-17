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

/** The rider's chat with the customer on their current job (the layout checks the rider sign-in). */
export default async function RiderChatPage({
  params,
}: {
  readonly params: Promise<{ orderId: string }>;
}): Promise<JSX.Element> {
  const { orderId } = await params;
  if (!z.uuid().safeParse(orderId).success) notFound();
  return <ChatThread orderId={orderId} channel="rider" backHref="/rider" />;
}
