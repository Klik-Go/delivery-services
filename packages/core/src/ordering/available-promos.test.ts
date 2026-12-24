import { describe, expect, it } from "vitest";
import type { FeaturedPromo } from "../catalog/ports";
import type { VoucherView } from "../retention/ports";
import { availablePromos } from "./available-promos";

const NOW = new Date("2026-12-24T09:00:00Z");
const later = (days: number): Date => new Date(NOW.getTime() + days * 86_400_000);

const featured = (code: string, overrides: Partial<FeaturedPromo> = {}): FeaturedPromo => ({
  code,
  type: "percent_off",
  discountCentavos: null,
  discountBps: 1000,
  minSubtotalCentavos: 15000,
  merchantId: null,
  endsAt: later(5),
  ...overrides,
});

const voucher = (code: string, overrides: Partial<VoucherView> = {}): VoucherView => ({
  code,
  type: "fixed_off",
  source: "referral",
  description: null,
  discountCentavos: 5000,
  maxDiscountCentavos: null,
  endsAt: later(10),
  used: false,
  ...overrides,
});

describe("promo codes listed at checkout", () => {
  it("lists the customer's vouchers first, then promos for every store or this store", () => {
    const list = availablePromos({
      featured: [
        featured("KAPE20", { merchantId: "kape", endsAt: later(3) }),
        featured("ALL10", { endsAt: later(1) }),
        featured("NENA15", { merchantId: "nena" }),
      ],
      vouchers: [voucher("REF50")],
      merchantId: "kape",
      now: NOW,
    });
    expect(list.map((p) => [p.code, p.source])).toEqual([
      ["REF50", "voucher"],
      ["ALL10", "featured"],
      ["KAPE20", "featured"],
    ]);
  });

  it("leaves out used or expired vouchers, ended promos and duplicates of a voucher", () => {
    const list = availablePromos({
      featured: [featured("OLD", { endsAt: later(-1) }), featured("REF50")],
      vouchers: [
        voucher("REF50"),
        voucher("USED", { used: true }),
        voucher("GONE", { endsAt: later(-2) }),
      ],
      merchantId: "kape",
      now: NOW,
    });
    expect(list.map((p) => p.code)).toEqual(["REF50"]);
  });

  it("is empty when nothing is on offer", () => {
    expect(availablePromos({ featured: [], vouchers: [], merchantId: "kape", now: NOW })).toEqual(
      [],
    );
  });
});
