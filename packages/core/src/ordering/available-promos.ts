import type { PromoType } from "@klikgo/types";
import type { FeaturedPromo } from "../catalog/ports";
import type { VoucherView } from "../retention/ports";
import type { Centavos } from "../shared/money";

/** A promo code a customer can try at checkout: one of their vouchers or a featured promo. */
export interface AvailablePromo {
  readonly code: string;
  readonly type: PromoType;
  readonly discountCentavos: Centavos | null;
  readonly discountBps: number | null;
  readonly minSubtotalCentavos: Centavos;
  readonly source: "voucher" | "featured";
  readonly endsAt: Date;
}

/**
 * The codes worth listing under checkout's promo field for one store's cart: the customer's own
 * unused, unexpired vouchers first, then featured promos for every store or for this store,
 * soonest to end first. Only a list to pick from; the checkout quote still decides whether a code
 * applies (minimum order, limits), exactly as when it is typed.
 */
export function availablePromos(input: {
  readonly featured: readonly FeaturedPromo[];
  readonly vouchers: readonly VoucherView[];
  readonly merchantId: string;
  readonly now: Date;
}): AvailablePromo[] {
  const live = (endsAt: Date): boolean => new Date(endsAt).getTime() > input.now.getTime();
  const byEnd = (a: AvailablePromo, b: AvailablePromo): number =>
    new Date(a.endsAt).getTime() - new Date(b.endsAt).getTime();
  const vouchers: AvailablePromo[] = input.vouchers
    .filter((voucher) => !voucher.used && live(voucher.endsAt))
    .map((voucher) => ({
      code: voucher.code,
      type: voucher.type,
      discountCentavos: voucher.discountCentavos,
      discountBps: null,
      minSubtotalCentavos: 0,
      source: "voucher",
      endsAt: voucher.endsAt,
    }));
  const mine = new Set(vouchers.map((voucher) => voucher.code));
  const featured: AvailablePromo[] = input.featured
    .filter(
      (promo) =>
        (promo.merchantId === null || promo.merchantId === input.merchantId) &&
        live(promo.endsAt) &&
        !mine.has(promo.code),
    )
    .map((promo) => ({
      code: promo.code,
      type: promo.type,
      discountCentavos: promo.discountCentavos,
      discountBps: promo.discountBps,
      minSubtotalCentavos: promo.minSubtotalCentavos,
      source: "featured",
      endsAt: promo.endsAt,
    }));
  return [...vouchers.sort(byEnd), ...featured.sort(byEnd)];
}
