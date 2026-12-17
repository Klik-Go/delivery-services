import type { JSX, ReactNode } from "react";
import { CustomerChrome } from "@/components/customer/customer-chrome";
import { OfflineBanner, ServiceWorkerRegister } from "@/components/customer/pwa";
import { QueryProvider } from "@/components/query-provider";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { readDeliveryLocation } from "@/server/customer/location";

/** Customer app (PWA): home feed, search, store pages, cart and address setup. */
export default async function CustomerLayout({
  children,
}: {
  readonly children: ReactNode;
}): Promise<JSX.Element> {
  const [location, user] = await Promise.all([readDeliveryLocation(), getSessionUser()]);
  // The bell's dot: a count only (indexed by user); the inbox refreshes it after marking read.
  const [unread, chatUnread] = user
    ? await Promise.all([getContainer().inbox.unread(user), getContainer().chats.unread(user)])
    : [null, null];
  return (
    <QueryProvider>
      <OfflineBanner />
      <ServiceWorkerRegister />
      <CustomerChrome
        locationLabel={location?.label ?? null}
        signedIn={user !== null}
        who={user?.phone ?? user?.email ?? null}
        unread={unread?.ok ? unread.value : 0}
        chatUnread={chatUnread?.ok ? chatUnread.value : 0}
      >
        {children}
      </CustomerChrome>
    </QueryProvider>
  );
}
