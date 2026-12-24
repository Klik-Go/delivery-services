"use client";

import { formatPeso, type CartQuote } from "@klikgo/core";
import { Button, Price, Skeleton } from "@klikgo/ui";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  MapPin,
  Minus,
  Plus,
  ReceiptText,
  ShoppingBag,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { JSX, ReactNode } from "react";
import { useCart } from "@/lib/cart-store";
import { requestJson } from "@/lib/post-json";
import { useHydrated } from "@/lib/use-hydrated";
import { ClosedNotice } from "./closed-notice";
import { StatePanel } from "./states";

/**
 * The cart (canvas: Cart). Every number on this screen comes from the server's quote
 * (/api/cart/quote); the device only remembers which dishes and choices were picked.
 */
export function CartView({
  dropoff,
}: {
  readonly dropoff: { lat: number; lng: number } | null;
}): JSX.Element {
  const t = useTranslations("Customer.cart");
  const tApp = useTranslations("CustomerApp.cart");
  const hydrated = useHydrated();
  const { store, lines, setQuantity, clear } = useCart();
  const request =
    store && dropoff && lines.length > 0
      ? {
          merchantId: store.merchantId,
          items: lines.map((l) => ({
            itemId: l.itemId,
            quantity: l.quantity,
            optionIds: [...l.optionIds],
          })),
          dropoff,
        }
      : null;
  const quote = useQuery({
    queryKey: ["quote", request],
    enabled: request !== null,
    queryFn: async () => {
      const result = await requestJson<CartQuote>("POST", "/api/cart/quote", request, t("pricing"));
      if (!result.ok) throw new Error(result.message);
      return result.data;
    },
  });

  const header = (subtitle: ReactNode, action?: ReactNode): JSX.Element => (
    <header className="flex items-center gap-2">
      <Link
        href={store ? `/s/${store.slug}` : "/"}
        aria-label={tApp("back")}
        className="text-ink hover:bg-sheet-alt rounded-control size-tap inline-flex shrink-0 items-center justify-center"
      >
        <ArrowLeft aria-hidden className="size-5" />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col">
        <h1 className="text-title text-ink">{t("title")}</h1>
        {subtitle}
      </div>
      {action}
    </header>
  );

  if (!hydrated)
    return (
      <div className="flex flex-col gap-4" aria-busy aria-label={t("pricing")}>
        {header(null)}
        <Skeleton className="h-40 w-full" rounded="panel" />
        <Skeleton className="h-32 w-full" rounded="panel" />
      </div>
    );

  if (!store || lines.length === 0)
    return (
      <div className="flex flex-col gap-4">
        {header(null)}
        <StatePanel
          icon={<ShoppingBag />}
          title={tApp("emptyTitle")}
          lead={tApp("emptyLead")}
          testId="cart-empty"
          action={
            <div className="flex flex-col items-center gap-2">
              <Button asChild>
                <Link href="/">{tApp("browse")}</Link>
              </Button>
              <Button asChild variant="ghost">
                <Link href="/orders">{tApp("orderAgain")}</Link>
              </Button>
            </div>
          }
        />
      </div>
    );

  const storeLink = (
    <Link
      href={`/s/${store.slug}`}
      className="text-record text-link truncate font-medium hover:underline"
    >
      {store.name}
    </Link>
  );
  const clearButton = (
    <Button variant="ghost" size="sm" className="min-h-tap" onClick={clear}>
      {tApp("clear")}
    </Button>
  );

  if (!dropoff)
    return (
      <div className="flex flex-col gap-4">
        {header(storeLink, clearButton)}
        <StatePanel
          icon={<MapPin />}
          title={t("needAddress")}
          lead={tApp("needAddressLead")}
          testId="cart-no-address"
          action={
            <Button asChild>
              <Link href="/address">{tApp("setAddress")}</Link>
            </Button>
          }
        />
      </div>
    );

  const data = quote.data;
  const priced = new Map(
    data?.lines.map((l) => [`${l.itemId}:${[...l.optionIds].sort().join(":")}`, l]),
  );
  const issues = new Map(data?.issues.map((i) => [i.itemId, i.code]));
  // Closed with no time left today: the cart is kept, but checkout waits for the store to open.
  const waitsForOpening = Boolean(data && !data.opening.open && data.firstSlot === null);
  const canCheckout = Boolean(data?.deliverable && data.issues.length === 0 && !waitsForOpening);

  return (
    <div className="flex flex-col gap-4 pb-24">
      {header(storeLink, clearButton)}

      {data ? (
        <ClosedNotice
          store={store.name}
          opening={data.opening}
          firstSlot={data.firstSlot}
          testId="cart-closed"
        />
      ) : null}

      {data && data.issues.length > 0 ? (
        <div
          role="status"
          className="bg-awaiting-wash border-awaiting/30 rounded-panel flex items-start gap-3 border px-3 py-3"
          data-testid="cart-issues"
        >
          <TriangleAlert aria-hidden className="text-awaiting mt-0.5 size-5 shrink-0" />
          <p className="text-record text-ink">{tApp("issuesLead")}</p>
        </div>
      ) : null}

      <section
        aria-labelledby="cart-items"
        className="bg-sheet border-rule rounded-panel shadow-panel border"
      >
        <h2 id="cart-items" className="sr-only">
          {tApp("items")}
        </h2>
        <ul className="divide-rule divide-y" aria-busy={quote.isFetching}>
          {lines.map((line) => {
            const server = priced.get(`${line.itemId}:${[...line.optionIds].sort().join(":")}`);
            const issue = issues.get(line.itemId);
            return (
              <li key={line.key} className="flex items-center gap-3 px-3 py-3">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-body text-ink font-semibold">{line.name}</span>
                  {line.optionNames.length > 0 ? (
                    <span className="text-record text-ink-muted">
                      {line.optionNames.join(", ")}
                    </span>
                  ) : null}
                  {issue ? (
                    <span className="text-record text-seal font-semibold">
                      {t(`issue.${issue}`)}
                    </span>
                  ) : null}
                  <span data-testid="line-total" className="mt-0.5">
                    <Price
                      value={server ? formatPeso(server.lineTotalCentavos) : "—"}
                      className="font-semibold"
                    />
                  </span>
                </div>
                <div
                  role="group"
                  aria-label={tApp("quantityOf", { name: line.name })}
                  className="border-rule bg-sheet-alt flex items-center rounded-full border"
                >
                  <button
                    type="button"
                    className="text-ink size-tap inline-flex items-center justify-center rounded-full"
                    aria-label={
                      line.quantity === 1
                        ? tApp("removeItem", { name: line.name })
                        : `${t("remove")}: ${line.name}`
                    }
                    onClick={() => setQuantity(line.key, line.quantity - 1)}
                  >
                    {line.quantity === 1 ? (
                      <Trash2 aria-hidden className="text-seal size-4" />
                    ) : (
                      <Minus aria-hidden className="size-4" />
                    )}
                  </button>
                  <span
                    className="text-body w-6 text-center font-mono font-semibold tabular-nums"
                    aria-live="polite"
                  >
                    {line.quantity}
                  </span>
                  <button
                    type="button"
                    className="text-ink size-tap inline-flex items-center justify-center rounded-full"
                    aria-label={`+1 ${line.name}`}
                    onClick={() => setQuantity(line.key, line.quantity + 1)}
                  >
                    <Plus aria-hidden className="size-4" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
        <Link
          href={`/s/${store.slug}`}
          className="border-rule text-link min-h-tap text-record flex items-center gap-2 border-t px-3 font-semibold hover:underline"
        >
          <Plus aria-hidden className="size-4" />
          {tApp("addMore", { store: store.name })}
        </Link>
      </section>

      {quote.isError ? (
        <StatePanel
          icon={<ReceiptText />}
          tone="seal"
          title={tApp("quoteFailed")}
          lead={quote.error.message}
          testId="cart-quote-error"
          action={
            <Button variant="secondary" onClick={() => void quote.refetch()}>
              {tApp("retry")}
            </Button>
          }
        />
      ) : null}

      {data ? (
        <section
          aria-labelledby="cart-summary"
          className="bg-sheet border-rule rounded-panel shadow-panel flex flex-col gap-2 border px-4 py-4"
          data-testid="quote"
        >
          <h2 id="cart-summary" className="text-label text-ink-muted">
            {tApp("summary")}
          </h2>
          <Row label={t("subtotal")} value={data.subtotalCentavos} />
          <Row label={t("delivery")} value={data.deliveryFeeCentavos} />
          {data.smallOrderFeeCentavos > 0 ? (
            <Row label={t("smallOrder")} value={data.smallOrderFeeCentavos} />
          ) : null}
          {data.serviceFeeCentavos > 0 ? (
            <Row label={t("service")} value={data.serviceFeeCentavos} />
          ) : null}
          <div className="border-rule text-ink mt-1 flex items-baseline justify-between border-t pt-3">
            <span className="text-body font-semibold">{t("total")}</span>
            <span className="text-title font-mono font-semibold tabular-nums">
              {formatPeso(data.totalCentavos)}
            </span>
          </div>
          <p className="text-label text-ink-muted">{t("priceNote")}</p>
        </section>
      ) : quote.isFetching ? (
        <Skeleton className="h-36 w-full" rounded="panel" aria-label={t("pricing")} />
      ) : null}

      {data && !data.deliverable ? (
        <StatePanel
          icon={<MapPin />}
          tone="seal"
          title={t("notDeliverable")}
          lead={tApp("notDeliverableLead")}
          testId="cart-not-deliverable"
          action={
            <Button asChild variant="secondary">
              <Link href="/address">{tApp("changeAddress")}</Link>
            </Button>
          }
        />
      ) : null}

      <div className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 px-4 pb-3">
        <div className="mx-auto max-w-screen-sm">
          {canCheckout && data ? (
            <Button size="tap" asChild className="shadow-overlay w-full justify-between">
              <Link href="/checkout">
                <span>{tApp("goToCheckout")}</span>
                <span className="font-mono tabular-nums">{formatPeso(data.totalCentavos)}</span>
              </Link>
            </Button>
          ) : (
            <Button size="tap" disabled className="w-full">
              {waitsForOpening ? tApp("closedCheckout") : tApp("goToCheckout")}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function Row({ label, value }: { readonly label: string; readonly value: number }): JSX.Element {
  return (
    <div className="text-body text-ink flex justify-between">
      <span>{label}</span>
      <Price value={formatPeso(value)} />
    </div>
  );
}
