import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { PromoCodeSchema } from "@klikgo/types";
import { CheckoutView, type CheckoutAddressDraft } from "@/components/customer/checkout-view";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { FunnelStep } from "@/components/hardening/telemetry";
import { readDeliveryLocation } from "@/server/customer/location";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("Customer.checkout"))("title") };
}

/** Single-screen checkout: address, time, payment, promo, tip, then "Place order". */
export default async function CheckoutPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<JSX.Element> {
  const user = await getSessionUser();
  if (!user) redirect("/auth/sign-in?next=/checkout");
  const promo = PromoCodeSchema.safeParse((await searchParams).promo);
  const [t, location, saved] = await Promise.all([
    getTranslations("Customer.checkout"),
    readDeliveryLocation(),
    getContainer().addresses.list(user),
  ]);
  // Codes to list under the promo field: home's featured promos for the pin's zone and the
  // customer's own vouchers (checkout-view keeps the ones for the cart's store).
  const pin = location?.location ?? null;
  const [feed, rewards] = await Promise.all([
    pin ? getContainer().feed.feed(pin, user.id) : null,
    getContainer().rewards.summary(user),
  ]);
  const addresses = saved.ok ? saved.value : [];
  const preferred = addresses.find((a) => a.isDefault) ?? addresses[0];
  const address: CheckoutAddressDraft = {
    label: preferred?.label ?? location?.label ?? "Home",
    street: preferred?.street ?? "",
    landmark: preferred?.landmark ?? "",
    barangay: preferred?.barangay ?? "",
    city: preferred?.city ?? "",
    notes: preferred?.notes ?? "",
    contactPhone: preferred?.contactPhone ?? user.phone ?? "",
  };
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-screen-sm flex-col gap-4 px-4 py-4">
      <FunnelStep name="checkout_started" />
      <div className="flex items-center gap-2">
        <Link
          href="/cart"
          aria-label={t("back")}
          className="text-ink hover:bg-sheet-alt rounded-control size-tap inline-flex shrink-0 items-center justify-center"
        >
          <ArrowLeft aria-hidden className="size-5" />
        </Link>
        <h1 className="text-title text-ink">{t("title")}</h1>
      </div>
      <CheckoutView
        dropoff={location?.location ?? preferred?.location ?? null}
        initialAddress={address}
        initialPromo={promo.success ? promo.data : null}
        featuredPromos={feed?.promos ?? []}
        vouchers={rewards.ok ? rewards.value.vouchers : []}
      />
    </main>
  );
}
