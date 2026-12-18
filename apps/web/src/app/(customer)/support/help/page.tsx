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
 * The KlikGo help page (Phase 14.3) inside the app, with Done to come back. Since Phase 14.5 the
 * Get help form at /support links here when a help page is set. Nothing about the customer or
 * their order is passed to the page.
 */
export default function SupportHelpPage(): JSX.Element {
  return <SupportWebView url={supportPageUrl(process.env.NEXT_PUBLIC_SUPPORT_PAGE_URL)} />;
}
