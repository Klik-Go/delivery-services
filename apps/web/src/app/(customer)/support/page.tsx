import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { SupportWebView } from "@/components/customer/support/support-web-view";
import { supportPageUrl } from "@/lib/support-page";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("CustomerApp.support"))("title") };
}

/**
 * "Get help" (Phase 14.3): the KlikGo support page inside the app, with Done to come back.
 * Nothing about the customer or their order is passed to the page, and no ticket is created.
 */
export default function SupportPage(): JSX.Element {
  return <SupportWebView url={supportPageUrl(process.env.NEXT_PUBLIC_SUPPORT_PAGE_URL)} />;
}
