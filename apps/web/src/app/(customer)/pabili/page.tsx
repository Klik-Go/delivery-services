import { ArrowLeft, ShoppingBasket } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { PabiliForm, type PabiliAddressDraft } from "@/components/pabili/pabili-form";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { readDeliveryLocation } from "@/server/customer/location";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("Pabili.form"))("title") };
}

/** Pabili: send a shopping list for any shop; a rider buys it and you pay in cash at the door. */
export default async function PabiliPage(): Promise<JSX.Element> {
  const user = await getSessionUser();
  if (!user) redirect("/auth/sign-in?next=/pabili");
  const container = getContainer();
  const [t, tApp, options, location, saved] = await Promise.all([
    getTranslations("Pabili.form"),
    getTranslations("CustomerApp.pabili"),
    container.pabili.options(),
    readDeliveryLocation(),
    container.addresses.list(user),
  ]);
  const addresses = saved.ok ? saved.value : [];
  const preferred = addresses.find((a) => a.isDefault) ?? addresses[0];
  const address: PabiliAddressDraft = {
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
      <div className="flex items-center gap-2">
        <Link
          href="/"
          aria-label={t("back")}
          className="text-ink hover:bg-sheet-alt rounded-control size-tap inline-flex shrink-0 items-center justify-center"
        >
          <ArrowLeft aria-hidden className="size-5" />
        </Link>
        <h1 className="text-title text-ink">{t("title")}</h1>
      </div>
      <section className="bg-aura-wash border-aura-ring rounded-panel flex items-start gap-3 border p-4">
        <span className="bg-sheet text-aura rounded-control inline-flex size-10 shrink-0 items-center justify-center">
          <ShoppingBasket aria-hidden className="size-5" />
        </span>
        <div className="flex flex-col gap-1">
          <p className="text-body text-ink font-semibold">{tApp("heroTitle")}</p>
          <p className="text-record text-ink">{t("lead")}</p>
        </div>
      </section>
      {options.enabled ? (
        <PabiliForm
          options={options}
          dropoff={location?.location ?? preferred?.location ?? null}
          initialAddress={address}
        />
      ) : (
        <p
          className="bg-sheet border-rule rounded-panel text-ink text-body border p-4"
          data-testid="pabili-off"
        >
          {t("off")}
        </p>
      )}
    </main>
  );
}
