"use client";

import type { MyStore } from "@klikgo/core";
import { Badge } from "@klikgo/ui";
import { BellRing, Check, ChevronDown, Store } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import type { JSX } from "react";
import { StoreLiveRefresh, useMyStores } from "./use-my-stores";

/** Where a store link goes: the same page for the other store (an order's page → the board). */
export function storeHref(pathname: string, merchantId: string): string {
  const page = pathname.startsWith("/merchant/orders/") ? "/merchant/orders" : pathname;
  return `${page}?store=${merchantId}`;
}

/**
 * The merchant's store picker and the "orders waiting at another store" banner
 * (owners with several stores missed orders that only showed on the store they didn't have open).
 * Shows nothing for someone with a single store.
 */
export function StoreSwitcher({
  currentStoreId,
}: {
  readonly currentStoreId: string;
}): JSX.Element {
  const t = useTranslations("Merchant.stores");
  const pathname = usePathname();
  const mine = useMyStores(t("failed"));
  const stores = mine.data?.stores ?? [];
  if (stores.length < 2) return <></>;
  const current = stores.find((store) => store.merchantId === currentStoreId);
  const elsewhere = stores.filter(
    (store) => store.merchantId !== currentStoreId && store.waitingCount > 0,
  );
  const elsewhereCount = elsewhere.reduce((sum, store) => sum + store.waitingCount, 0);

  return (
    <div className="flex flex-col gap-3" data-testid="store-switcher">
      {stores.map((store) => (
        <StoreLiveRefresh key={store.merchantId} merchantId={store.merchantId} />
      ))}
      {elsewhere.length > 0 ? (
        <div
          role="alert"
          className="bg-accent-400 text-ink flex flex-col gap-2 rounded-xl p-3 font-semibold"
        >
          {elsewhere.map((store) => (
            <Link
              key={store.merchantId}
              href={`/merchant/orders?store=${store.merchantId}`}
              className="min-h-tap flex items-center gap-2 underline"
            >
              <BellRing aria-hidden className="size-5 shrink-0" />
              {t("waitingAt", { count: store.waitingCount, store: store.name })}
            </Link>
          ))}
        </div>
      ) : null}
      <details className="rounded-card border-rule bg-sheet group border-2">
        <summary className="min-h-tap flex cursor-pointer list-none items-center gap-3 p-3">
          <Store aria-hidden className="text-link size-5 shrink-0" />
          <span className="flex flex-1 flex-col">
            <span className="text-ink-muted text-label">{t("label")}</span>
            <span className="text-ink font-bold">{current?.name ?? t("choose")}</span>
          </span>
          {elsewhereCount > 0 ? (
            <Badge tone="turmeric">{t("waitingElsewhere", { count: elsewhereCount })}</Badge>
          ) : null}
          <ChevronDown aria-hidden className="text-ink-muted size-5 group-open:rotate-180" />
        </summary>
        <ul className="border-rule flex flex-col border-t-2" aria-label={t("listLabel")}>
          {stores.map((store) => (
            <li key={store.merchantId}>
              <StoreRow
                store={store}
                href={storeHref(pathname, store.merchantId)}
                current={store.merchantId === currentStoreId}
              />
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

function StoreRow({
  store,
  href,
  current,
}: {
  readonly store: MyStore;
  readonly href: string;
  readonly current: boolean;
}): JSX.Element {
  const t = useTranslations("Merchant.stores");
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className="hover:bg-action-wash min-h-tap flex items-center gap-3 px-3 py-2"
    >
      <span className="flex flex-1 flex-col">
        <span className="text-ink font-semibold">{store.name}</span>
        <span className="text-ink-muted text-sm">
          {store.isOpen ? t("open") : t("closed")}
          {store.role === "staff" ? ` · ${t("staff")}` : ""}
        </span>
      </span>
      {store.waitingCount > 0 ? (
        <Badge tone="turmeric">{t("waiting", { count: store.waitingCount })}</Badge>
      ) : null}
      {current ? <Check aria-label={t("current")} className="text-link size-5" /> : null}
    </Link>
  );
}
