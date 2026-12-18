import { formatPeso, type FeaturedPromo, type HistoryOrder } from "@klikgo/core";
import { MagicRings, cn } from "@klikgo/ui";
import {
  ChevronRight,
  Pill,
  Search,
  ShoppingBag,
  ShoppingBasket,
  Ticket,
  Utensils,
} from "lucide-react";
import Link from "next/link";
import type { getTranslations } from "next-intl/server";
import type { JSX } from "react";

type T = Awaited<ReturnType<typeof getTranslations<"CustomerApp.home">>>;

/** The six tracking steps, in order; the live card fills one segment per step reached. */
export const TRACKING_STEPS = [
  "placed",
  "accepted",
  "preparing",
  "ready",
  "picked_up",
  "delivered",
] as const;

/** Statuses of an order that is still on its way to the customer. */
export const LIVE_STATUSES = new Set([
  "awaiting_payment",
  "placed",
  "accepted",
  "preparing",
  "ready",
  "picked_up",
]);

/** How many of the six steps an order has reached (0 while it waits for payment). */
export function stepsReached(status: string): number {
  const index = TRACKING_STEPS.indexOf(status as (typeof TRACKING_STEPS)[number]);
  return index === -1 ? 0 : index + 1;
}

/**
 * The welcome card: a greeting and the search field, with the MagicRings field drawn in the
 * card's top band only, so no text ever sits on the rings (docs/REDESIGN.md).
 */
export function WelcomeCard({
  t,
  greeting,
  searchLabel,
}: {
  readonly t: T;
  readonly greeting: string;
  readonly searchLabel: string;
}): JSX.Element {
  return (
    <section
      aria-labelledby="welcome-heading"
      className="rounded-panel border-rule bg-sheet shadow-aura relative isolate overflow-hidden border"
    >
      <div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-28">
        <MagicRings
          ringCount={6}
          motion="ripple"
          glow={0.9}
          baseRadius={0.2}
          radiusStep={0.1}
          parallax={0.04}
        />
      </div>
      <div className="bg-sheet rounded-t-panel mt-24 flex flex-col gap-3 px-5 pt-5 pb-5">
        <p className="text-mark text-aura font-semibold tracking-wider uppercase">{greeting}</p>
        <h2 id="welcome-heading" className="text-document text-ink">
          {t("craving")}
        </h2>
        <Link
          href="/search"
          className="border-rule-strong bg-sheet-alt text-ink-muted min-h-tap rounded-control hover:border-aura-ring flex items-center gap-2 border px-3 transition-colors"
        >
          <Search aria-hidden className="size-5" />
          {searchLabel}
        </Link>
      </div>
    </section>
  );
}

/** The order on its way: store, status, six-step bar and a link to tracking. */
export function LiveOrderCard({
  t,
  order,
}: {
  readonly t: T;
  readonly order: HistoryOrder;
}): JSX.Element {
  const reached = stepsReached(order.status);
  return (
    <Link
      href={`/orders/${order.id}`}
      className="spotlight lift rounded-panel border-rule bg-sheet shadow-panel flex flex-col gap-3 border p-4"
      data-testid="live-order"
    >
      <span className="flex items-center justify-between gap-3">
        <span className="text-label text-link flex items-center gap-2 font-semibold">
          <span aria-hidden className="bg-action animate-live-pulse size-2 rounded-full" />
          {t(`live.${order.status === "awaiting_payment" ? "awaitingPayment" : order.status}`)}
        </span>
        <span className="text-label text-ink-muted font-mono">{order.code}</span>
      </span>
      <span className="text-title text-ink">{order.merchantName}</span>
      <span className="text-record text-ink-muted truncate">{order.itemsSummary}</span>
      <span
        role="progressbar"
        aria-label={t("live.progress")}
        aria-valuemin={0}
        aria-valuemax={TRACKING_STEPS.length}
        aria-valuenow={reached}
        className="grid grid-cols-6 gap-1"
      >
        {TRACKING_STEPS.map((step, index) => (
          <span
            key={step}
            className={cn("h-1.5 rounded-full", index < reached ? "bg-action" : "bg-rule")}
          />
        ))}
      </span>
      <span className="text-body text-aura flex items-center gap-1 font-semibold">
        {t("live.track")}
        <ChevronRight aria-hidden className="size-4" />
      </span>
    </Link>
  );
}

const CATEGORY_TILES = {
  food: { Icon: Utensils, tile: "bg-seal-wash text-seal" },
  grocery: { Icon: ShoppingBasket, tile: "bg-certified-wash text-certified" },
  pharmacy: { Icon: Pill, tile: "bg-action-wash text-link" },
  pabili: { Icon: ShoppingBag, tile: "bg-aura-wash text-aura" },
} as const;

/** Four big category tiles (Food, Groceries, Pharmacy, Pabili). */
export function CategoryGrid({
  label,
  categories,
}: {
  readonly label: string;
  readonly categories: readonly {
    readonly key: keyof typeof CATEGORY_TILES;
    readonly href: string;
    readonly name: string;
    readonly testId?: string;
  }[];
}): JSX.Element {
  return (
    <nav aria-label={label}>
      <ul className="grid grid-cols-4 gap-2">
        {categories.map(({ key, href, name, testId }) => {
          const { Icon, tile } = CATEGORY_TILES[key];
          return (
            <li key={key}>
              <Link
                href={href}
                className="lift rounded-panel hover:bg-sheet min-h-tap flex flex-col items-center gap-1.5 px-1 py-2 text-center"
                data-testid={testId}
              >
                <span
                  aria-hidden
                  className={cn("rounded-panel grid size-12 place-items-center", tile)}
                >
                  <Icon className="size-6" />
                </span>
                <span className="text-label text-ink font-semibold">{name}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Offers rail: each promo with its code on a yellow badge (ink text, never white on yellow). */
export function OffersRail({
  heading,
  promos,
  title,
  minLabel,
  codeLabel,
}: {
  readonly heading: string;
  readonly promos: readonly FeaturedPromo[];
  readonly title: (promo: FeaturedPromo) => string;
  readonly minLabel: (amount: string) => string;
  readonly codeLabel: (code: string) => string;
}): JSX.Element {
  return (
    <section aria-labelledby="promos-heading" className="flex flex-col gap-2">
      <h2 id="promos-heading" className="text-title text-ink">
        {heading}
      </h2>
      <ul
        tabIndex={0}
        aria-labelledby="promos-heading"
        className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1"
      >
        {promos.map((promo) => (
          <li
            key={promo.code}
            className="spotlight rounded-panel border-aura-ring/30 bg-aura-wash text-ink shadow-panel flex w-72 shrink-0 snap-start flex-col gap-2 border p-4"
          >
            <span className="text-title flex items-center gap-2">
              <Ticket aria-hidden className="text-aura size-5" />
              {title(promo)}
            </span>
            {promo.minSubtotalCentavos > 0 ? (
              <span className="text-record text-ink-muted">
                {minLabel(formatPeso(promo.minSubtotalCentavos))}
              </span>
            ) : null}
            <span className="bg-accent text-ink rounded-control text-label self-start px-2 py-1 font-mono font-semibold">
              {codeLabel(promo.code)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
