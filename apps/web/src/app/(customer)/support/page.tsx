import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { z } from "zod";
import { SupportForm } from "@/components/customer/support/support-form";
import { supportPageUrl } from "@/lib/support-page";
import { getSessionUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("CustomerApp.support"))("title") };
}

const OrderParam = z.uuid();

/**
 * "Get help" (Phase 14.5): a signed-in customer writes to KlikGo support from inside the app.
 * `?order=<id>` (from an order's Get help link) picks that order for them; the server checks
 * that it is theirs before saving anything.
 */
export default async function SupportPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<JSX.Element> {
  const params = await searchParams;
  const order = OrderParam.safeParse(params.order);
  const user = await getSessionUser();
  return (
    <SupportForm
      signedIn={user !== null}
      initialOrderId={order.success ? order.data : null}
      hasHelpPage={supportPageUrl(process.env.NEXT_PUBLIC_SUPPORT_PAGE_URL) !== null}
    />
  );
}
