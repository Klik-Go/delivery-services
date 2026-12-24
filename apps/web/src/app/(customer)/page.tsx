import { earliestOpening, formatPeso, type FeaturedPromo } from "@klikgo/core";
import { Button } from "@klikgo/ui";
import { MapPin, Store } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import {
  CategoryGrid,
  LIVE_STATUSES,
  LiveOrderCard,
  OffersRail,
  WelcomeCard,
} from "@/components/customer/home-sections";
import { AllClosedPanel } from "@/components/customer/closed-notice";
import { StatePanel } from "@/components/customer/states";
import { StoreCard } from "@/components/customer/store-card";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { LegalFooter } from "@/components/hardening/legal-footer";
import { FunnelStep } from "@/components/hardening/telemetry";
import { readDeliveryLocation } from "@/server/customer/location";

/** Customer home: address chip, search, categories, featured promos and store rails. */
export default async function HomePage(): Promise<JSX.Element> {
  const [t, tCart, tHome, tApp, user, location, pabili] = await Promise.all([
    getTranslations("Customer"),
    getTranslations("Customer.cart"),
    getTranslations("Home"),
    getTranslations("CustomerApp.home"),
    getSessionUser(),
    readDeliveryLocation(),
    getContainer().pabili.options(),
  ]);
  const [feed, history] = await Promise.all([
    location ? getContainer().feed.feed(location.location, user?.id ?? null) : null,
    user ? getContainer().orderHistory.list(user, null) : null,
  ]);
  const live = history?.ok
    ? history.value.find((order) => LIVE_STATUSES.has(order.status))
    : undefined;
  // Every store near the pin closed (late night, holidays): say so before the rails, not per card.
  const allClosed =
    feed !== null && feed.stores.length > 0 && feed.stores.every((store) => !store.opening.open);
  const categories = [
    ...(feed?.categories ?? []).map((key) => ({
      key,
      href: `/search?category=${key}`,
      name: t(`categories.${key}`),
    })),
    ...(pabili.enabled
      ? [{ key: "pabili" as const, href: "/pabili", name: tApp("pabili"), testId: "pabili-entry" }]
      : []),
  ];

  return (
    <div className="mx-auto flex w-full max-w-screen-lg flex-col gap-5 px-4 pt-4 pb-6 lg:grid lg:grid-cols-[1fr_20rem] lg:items-start lg:gap-6">
      <FunnelStep name="home_viewed" />
      <div className="flex flex-col gap-5">
        <p className="text-body text-ink-muted">{tHome("tagline")}</p>
        <WelcomeCard
          t={tApp}
          greeting={tApp(`greeting.${partOfDay(new Date())}`)}
          searchLabel={t("searchPlaceholder")}
        />
        {live ? <LiveOrderCard t={tApp} order={live} /> : null}

        {!location ? (
          <StatePanel
            icon={<MapPin />}
            title={t("welcomeTitle")}
            lead={t("welcomeLead")}
            action={
              <Button asChild>
                <Link href="/address">{t("setAddress")}</Link>
              </Button>
            }
          />
        ) : !feed?.zone ? (
          <StatePanel
            icon={<MapPin />}
            tone="awaiting"
            title={t("notInArea")}
            lead={tApp("notInAreaLead")}
            action={
              <Button asChild>
                <Link href="/address?waitlist=1">{t("joinWaitlist")}</Link>
              </Button>
            }
          />
        ) : (
          <>
            {allClosed ? (
              <AllClosedPanel
                opensAt={earliestOpening(
                  feed.stores.map((store) => store.opening),
                  new Date(),
                )}
              />
            ) : null}
            {categories.length > 1 ? (
              <CategoryGrid label={t("search.category")} categories={categories} />
            ) : null}
            {feed.promos.length > 0 ? (
              <OffersRail
                heading={t("promos")}
                promos={feed.promos}
                title={(promo) => promoTitle(promo, t)}
                minLabel={(amount) => t("promoMin", { amount })}
                codeLabel={(code) => t("useCode", { code })}
              />
            ) : null}
            {feed.rails.length === 0 ? (
              <StatePanel icon={<Store />} title={t("noStores")} lead={tApp("noStoresLead")} />
            ) : null}
            {feed.rails.map((rail) => (
              <section
                key={rail.key}
                aria-labelledby={`rail-${rail.key}`}
                className="flex flex-col gap-2"
              >
                <h2 id={`rail-${rail.key}`} className="text-title text-ink">
                  {t(`rails.${rail.key}`)}
                </h2>
                <ul className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 lg:grid lg:grid-cols-2 lg:overflow-visible lg:px-0">
                  {rail.stores.map((store) => (
                    <li key={store.merchantId} className="snap-start lg:snap-none">
                      <StoreCard store={store} compact />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </>
        )}
        <LegalFooter signedIn={user !== null} />
      </div>
      <aside className="border-rule bg-sheet rounded-panel shadow-panel sticky top-36 hidden border p-4 lg:block">
        <p className="text-title text-ink">{tCart("title")}</p>
        <p className="text-record text-ink-muted mt-1">{tCart("empty")}</p>
        <Button asChild variant="secondary" className="mt-4 w-full">
          <Link href="/cart">{tCart("browse")}</Link>
        </Button>
      </aside>
    </div>
  );
}

/** Morning, afternoon or evening in Manila (UTC+8, no daylight saving). */
function partOfDay(now: Date): "morning" | "afternoon" | "evening" {
  const hour = (now.getUTCHours() + 8) % 24;
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 18) return "afternoon";
  return "evening";
}

function promoTitle(
  promo: FeaturedPromo,
  t: Awaited<ReturnType<typeof getTranslations<"Customer">>>,
): string {
  if (promo.type === "free_delivery") return t("promoFree");
  if (promo.type === "percent_off")
    return t("promoPercent", { percent: (promo.discountBps ?? 0) / 100 });
  return t("promoFixed", { amount: formatPeso(promo.discountCentavos ?? 0).replace("₱", "") });
}
