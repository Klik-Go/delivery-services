import { formatPeso } from "@klikgo/core";
import { ArrowLeft, Banknote, Clock, MapPin, Search } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { Initials } from "@/components/customer/chips";
import { OpeningLabel } from "@/components/customer/opening-label";
import { StoreMenu } from "@/components/customer/store-menu";
import { FunnelStep } from "@/components/hardening/telemetry";
import { formatDistance } from "@/lib/format-distance";
import { getContainer } from "@/server/container";
import { readDeliveryLocation } from "@/server/customer/location";

type Params = { params: Promise<{ slug: string }> };

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

async function load(slug: string) {
  if (!SLUG.test(slug) || slug.length > 80) return null;
  const result = await getContainer().storefront.store(slug);
  return result.ok ? result.value : null;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const data = await load((await params).slug);
  return data ? { title: data.store.name, description: data.store.description ?? undefined } : {};
}

/**
 * Store page (canvas: Store menu): identity row, a four-number strip (rating, arrival, fee,
 * distance), open state and address, sticky category tabs and the item sheet.
 */
export default async function StorePage({ params }: Params): Promise<JSX.Element> {
  const data = await load((await params).slug);
  if (!data) notFound();
  const [t, tApp, tCategories, location] = await Promise.all([
    getTranslations("Customer"),
    getTranslations("CustomerApp.store"),
    getTranslations("Customer.categories"),
    readDeliveryLocation(),
  ]);
  const { store, menu } = data;
  const card = location
    ? (await getContainer().feed.feed(location.location, null)).stores.find(
        (s) => s.merchantId === store.merchantId,
      )
    : undefined;

  const stats = card
    ? [
        card.ratingCount > 0
          ? {
              key: "rating",
              value: `★ ${card.ratingAvg.toFixed(1)}`,
              label: tApp("ratings", { count: card.ratingCount }),
            }
          : { key: "rating", value: t("new"), label: tApp("noRatings") },
        {
          key: "eta",
          value: t("eta", { min: card.eta.min, max: card.eta.max }),
          label: tApp("arrives"),
        },
        { key: "fee", value: formatPeso(card.deliveryFeeCentavos), label: tApp("delivery") },
        { key: "away", value: formatDistance(card.distanceMeters), label: tApp("away") },
      ]
    : [
        {
          key: "prep",
          value: `~${String(store.defaultPrepMinutes)} min`,
          label: tApp("readyIn"),
        },
      ];

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-screen-md flex-col gap-4 px-4 pt-3">
      <FunnelStep name="store_viewed" storeId={store.merchantId} />
      <div className="flex items-center justify-between gap-2">
        <Link
          href="/"
          aria-label={tApp("back")}
          className="text-ink hover:bg-sheet-alt rounded-control size-tap inline-flex items-center justify-center"
        >
          <ArrowLeft aria-hidden className="size-5" />
        </Link>
        <Link
          href="/search"
          aria-label={tApp("searchMenu")}
          className="text-ink hover:bg-sheet-alt rounded-control size-tap inline-flex items-center justify-center"
        >
          <Search aria-hidden className="size-5" />
        </Link>
      </div>
      <header className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          {card?.coverUrl ? (
            <span className="rounded-panel bg-canvas relative size-16 shrink-0 overflow-hidden">
              {/* A thumbnail, not a hero: the store's name is the first thing to paint. */}
              <Image src={card.coverUrl} alt="" fill sizes="64px" className="object-cover" />
            </span>
          ) : (
            <Initials name={store.name} className="rounded-panel text-title size-16" />
          )}
          <div className="flex min-w-0 flex-col gap-0.5">
            <h1 className="text-document text-ink">{store.name}</h1>
            <p className="text-record text-ink-muted line-clamp-2">
              {tCategories(store.category)}
              {store.description ? ` · ${store.description}` : ""}
            </p>
          </div>
        </div>
        <dl
          aria-label={tApp("info")}
          className={`bg-sheet border-rule rounded-panel shadow-panel divide-rule grid divide-x border ${stats.length === 4 ? "grid-cols-4" : "grid-cols-1"}`}
          data-testid="store-stats"
        >
          {stats.map((stat) => (
            <div key={stat.key} className="flex flex-col-reverse items-center gap-0.5 px-1 py-2.5">
              <dt className="text-label text-ink-muted text-center">{stat.label}</dt>
              <dd className="text-record text-ink text-center font-mono font-semibold tabular-nums">
                {stat.value}
              </dd>
            </div>
          ))}
        </dl>
        <div className="text-record text-ink-muted flex flex-wrap items-center gap-x-3 gap-y-1">
          {card ? (
            card.opening.open ? (
              <span className="bg-certified-wash text-certified rounded-control text-label px-2 py-0.5 font-semibold">
                {tApp("openNow")}
              </span>
            ) : (
              <OpeningLabel opening={card.opening} />
            )
          ) : null}
          {store.addressLine ? (
            <span className="inline-flex min-w-0 items-center gap-1">
              <MapPin aria-hidden className="size-4 shrink-0" />
              <span className="truncate">{store.addressLine}</span>
            </span>
          ) : null}
          {store.acceptsCod ? (
            <span className="inline-flex items-center gap-1">
              <Banknote aria-hidden className="size-4" />
              {t("store.cod")}
            </span>
          ) : null}
        </div>
        {card?.freeDelivery ? (
          <p className="bg-accent text-ink rounded-panel text-record px-3 py-2 font-semibold">
            {t("promoFree")}
          </p>
        ) : null}
        {card && !card.opening.open ? (
          <div
            className="bg-awaiting-wash border-awaiting/30 rounded-panel flex items-start gap-3 border px-3 py-3"
            data-testid="store-closed"
          >
            <Clock aria-hidden className="text-awaiting mt-0.5 size-5 shrink-0" />
            <p className="text-record text-ink">{t("store.closedNotice")}</p>
          </div>
        ) : null}
      </header>
      <StoreMenu
        store={{ merchantId: store.merchantId, name: store.name, slug: store.slug }}
        categories={menu.map((category) => ({
          id: category.id,
          name: category.name,
          items: category.items.map((item) => ({
            id: item.id,
            name: item.name,
            description: item.description,
            priceCentavos: item.priceCentavos,
            isAvailable: item.isAvailable,
            photoUrl: item.photoUrl,
            modifierGroups: item.modifierGroups,
          })),
        }))}
      />
    </main>
  );
}
