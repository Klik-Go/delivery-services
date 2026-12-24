"use client";

import { standardSchemaResolver } from "@hookform/resolvers/standard-schema";
import {
  availablePromos,
  formatPeso,
  type AvailablePromo,
  type CheckoutQuote,
  type FeaturedPromo,
  type PlacedOrder,
  type VoucherView,
} from "@klikgo/core";
import {
  CheckoutAddressSchema,
  TIP_PRESETS_CENTAVOS,
  type CheckoutAddress,
  type PaymentMethod,
} from "@klikgo/types";
import { Button, cn, Skeleton } from "@klikgo/ui";
import { useQuery } from "@tanstack/react-query";
import {
  Banknote,
  ChevronDown,
  Clock,
  CreditCard,
  MapPin,
  ShoppingBag,
  Smartphone,
  Ticket,
  WifiOff,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState, type JSX } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { FormError } from "@/components/auth/form-error";
import { TextField } from "@/components/auth/text-field";
import { useCart } from "@/lib/cart-store";
import { requestJson } from "@/lib/post-json";
import { trackFunnel } from "@/lib/telemetry";
import { useHydrated } from "@/lib/use-hydrated";
import { useOnline } from "@/lib/use-online";
import { ClosedNotice } from "./closed-notice";
import { StatePanel } from "./states";

/** The address fields as the form edits them (empty strings for blanks). */
export type CheckoutAddressDraft = { [K in keyof CheckoutAddress]-?: string };

type When = "asap" | "schedule";

const PROMO_PATTERN = /^[A-Z0-9]{4,20}$/;

/**
 * Checkout on one screen. Every amount comes from /api/checkout/quote; "Place order" sends ids
 * and choices only, with one Idempotency-Key per attempt so a double tap or a retry after a
 * dropped connection returns the same order instead of a second one.
 */
export function CheckoutView({
  dropoff,
  initialAddress,
  initialPromo = null,
  featuredPromos = [],
  vouchers = [],
}: {
  readonly dropoff: { lat: number; lng: number } | null;
  readonly initialAddress: CheckoutAddressDraft;
  /** A voucher picked in Rewards ("Use at checkout"), applied straight away. */
  readonly initialPromo?: string | null;
  /** Home's featured promos for the pin's zone (listed under the promo field when they fit). */
  readonly featuredPromos?: readonly FeaturedPromo[];
  /** The customer's own vouchers from Rewards. */
  readonly vouchers?: readonly VoucherView[];
}): JSX.Element {
  const t = useTranslations("Customer.checkout");
  const tCustomer = useTranslations("Customer");
  const tFallback = useTranslations("Hardening.fallback");
  const tPilot = useTranslations("Pilot.checkout");
  const tCart = useTranslations("Customer.cart");
  const tApp = useTranslations("CustomerApp.checkout");
  const tCartApp = useTranslations("CustomerApp.cart");
  const online = useOnline();
  const locale = useLocale();
  const router = useRouter();
  const hydrated = useHydrated();
  const { store, lines, clear } = useCart();
  const [promoInput, setPromoInput] = useState(initialPromo ?? "");
  const [promoCode, setPromoCode] = useState<string | null>(initialPromo);
  const [tipCentavos, setTipCentavos] = useState(0);
  const [chosenMethod, setChosenMethod] = useState<PaymentMethod | null>(null);
  const [chosenWhen, setChosenWhen] = useState<When | null>(null);
  const [showPromos, setShowPromos] = useState(false);
  const [slot, setSlot] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const attempt = useRef<{ key: string; body: string } | null>(null);
  const form = useForm<z.input<typeof CheckoutAddressSchema>, unknown, CheckoutAddress>({
    resolver: standardSchemaResolver(CheckoutAddressSchema),
    defaultValues: initialAddress,
  });

  const cart =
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
  const quoteRequest = cart ? { ...cart, tipCentavos, ...(promoCode ? { promoCode } : {}) } : null;
  const quote = useQuery({
    queryKey: ["checkout-quote", quoteRequest],
    enabled: quoteRequest !== null,
    placeholderData: (previous) => previous,
    queryFn: async () => {
      const result = await requestJson<CheckoutQuote>(
        "POST",
        "/api/checkout/quote",
        quoteRequest,
        tCart("pricing"),
      );
      if (!result.ok) throw new Error(result.message);
      return result.data;
    },
  });

  if (!hydrated)
    return (
      <div className="flex flex-col gap-4" aria-busy aria-label={tCart("pricing")}>
        <Skeleton className="h-44 w-full" rounded="panel" />
        <Skeleton className="h-28 w-full" rounded="panel" />
        <Skeleton className="h-40 w-full" rounded="panel" />
      </div>
    );
  if (!store || lines.length === 0)
    return (
      <StatePanel
        icon={<ShoppingBag />}
        title={tCartApp("emptyTitle")}
        lead={tCartApp("emptyLead")}
        testId="checkout-empty"
        action={
          <Button asChild>
            <Link href="/">{tCartApp("browse")}</Link>
          </Button>
        }
      />
    );
  if (!dropoff)
    return (
      <StatePanel
        icon={<MapPin />}
        title={tCart("needAddress")}
        lead={tCartApp("needAddressLead")}
        testId="checkout-no-address"
        action={
          <Button asChild>
            <Link href="/address">{tCartApp("setAddress")}</Link>
          </Button>
        }
      />
    );

  const data = quote.data;
  const open = data?.quote.opening.open ?? true;
  const when: When = chosenWhen ?? (open ? "asap" : "schedule");
  const slots = data?.slots ?? [];
  const chosenSlot = slot && slots.includes(slot) ? slot : (slots[0] ?? null);
  const methods = data?.paymentMethods ?? [];
  const method = chosenMethod && methods.includes(chosenMethod) ? chosenMethod : methods[0];
  const timeFormat = new Intl.DateTimeFormat(locale === "fil" ? "fil-PH" : "en-PH", {
    timeZone: "Asia/Manila",
    hour: "numeric",
    minute: "2-digit",
  });
  const canPlace =
    data !== undefined &&
    data.quote.deliverable &&
    data.quote.issues.length === 0 &&
    method !== undefined &&
    (when === "asap" ? open : chosenSlot !== null) &&
    online &&
    !placing;
  const itemCount = lines.reduce((sum, l) => sum + l.quantity, 0);
  const promoChoices = availablePromos({
    featured: featuredPromos,
    vouchers,
    merchantId: store.merchantId,
    now: new Date(),
  });
  /** "Free delivery", "10% off" or "₱50 off" for a listed promo code. */
  const promoTitle = (promo: AvailablePromo): string =>
    promo.type === "free_delivery"
      ? tCustomer("promoFree")
      : promo.type === "percent_off"
        ? tCustomer("promoPercent", { percent: (promo.discountBps ?? 0) / 100 })
        : tCustomer("promoFixed", {
            amount: formatPeso(promo.discountCentavos ?? 0).replace("₱", ""),
          });

  const place = async (address: CheckoutAddress): Promise<void> => {
    if (!cart || !method || !data) return;
    setError(null);
    const payload = {
      ...cart,
      tipCentavos,
      ...(promoCode && data.promo ? { promoCode } : {}),
      paymentMethod: method,
      address: Object.fromEntries(
        Object.entries(address).filter(([, value]) => typeof value === "string" && value.trim()),
      ),
      ...(when === "schedule" && chosenSlot ? { scheduledFor: chosenSlot } : {}),
    };
    const body = JSON.stringify(payload);
    // Same choices → same key (the server answers with the order it already made).
    if (attempt.current?.body !== body) attempt.current = { key: crypto.randomUUID(), body };
    setPlacing(true);
    const result = await requestJson<PlacedOrder>("POST", "/api/orders", payload, t("failed"), {
      "Idempotency-Key": attempt.current.key,
    });
    if (!result.ok) {
      setPlacing(false);
      setError(result.message);
      return;
    }
    clear();
    trackFunnel({ name: "order_placed", orderId: result.data.orderId });
    if (result.data.checkoutUrl) window.location.assign(result.data.checkoutUrl);
    else router.push(`/orders/${result.data.orderId}`);
  };

  // Purple marks the chosen option; it is never a button fill (docs/REDESIGN.md 14.3).
  const chip = (active: boolean): string =>
    cn(
      "min-h-tap text-record inline-flex items-center rounded-full border px-3.5 font-medium transition-colors",
      active
        ? "border-aura-ring bg-aura-wash text-aura-strong"
        : "border-rule bg-sheet text-ink hover:border-aura-ring",
    );
  const card = "bg-sheet border-rule rounded-panel shadow-panel flex flex-col gap-3 border p-4";
  const heading = "text-ink text-body font-semibold";

  return (
    <form
      className="flex flex-col gap-4 pb-28"
      noValidate
      onSubmit={(event) => void form.handleSubmit(place)(event)}
    >
      <p className="text-record text-ink-muted -mt-2" data-testid="checkout-store">
        {tApp("storeLine", { store: store.name, count: itemCount })}
      </p>

      {data ? (
        <ClosedNotice
          store={store.name}
          opening={data.quote.opening}
          firstSlot={data.slots[0] ?? null}
          testId="checkout-closed"
        />
      ) : null}

      {!online ? (
        <div
          role="status"
          className="bg-awaiting-wash border-awaiting/30 rounded-panel text-ink text-record flex items-start gap-3 border px-3 py-3"
          data-testid="checkout-offline"
        >
          <WifiOff aria-hidden className="text-awaiting mt-0.5 size-5 shrink-0" />
          {tApp("offline")}
        </div>
      ) : null}

      <section aria-labelledby="deliver-to" className={card}>
        <div className="flex items-center justify-between gap-2">
          <h2 id="deliver-to" className={cn(heading, "flex items-center gap-2")}>
            <MapPin aria-hidden className="text-action size-5" />
            {t("deliverTo")}
          </h2>
          <Link
            href="/address"
            className="text-link min-h-tap text-record inline-flex items-center font-semibold"
          >
            {t("changePin")}
          </Link>
        </div>
        <TextField
          label={t("label")}
          error={form.formState.errors.label?.message}
          {...form.register("label")}
        />
        <TextField
          label={t("landmark")}
          placeholder={t("landmarkHint")}
          error={form.formState.errors.landmark?.message}
          {...form.register("landmark")}
        />
        <TextField
          label={t("contactPhone")}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          error={form.formState.errors.contactPhone?.message}
          {...form.register("contactPhone")}
        />
        <TextField
          label={t("notes")}
          error={form.formState.errors.notes?.message}
          {...form.register("notes")}
        />
      </section>

      <fieldset className={card}>
        <legend className={cn(heading, "float-left flex w-full items-center gap-2")}>
          <Clock aria-hidden className="text-action size-5" />
          {t("when")}
        </legend>
        <div className="flex flex-wrap gap-2">
          {open ? (
            <button
              type="button"
              className={chip(when === "asap")}
              aria-pressed={when === "asap"}
              onClick={() => setChosenWhen("asap")}
            >
              {t("asap")}
            </button>
          ) : null}
          <button
            type="button"
            className={chip(when === "schedule")}
            aria-pressed={when === "schedule"}
            onClick={() => setChosenWhen("schedule")}
          >
            {t("schedule")}
          </button>
        </div>
        {when === "schedule" ? (
          slots.length > 0 ? (
            <label className="text-ink text-record flex flex-col gap-1 font-semibold">
              {t("slot")}
              <select
                className="border-rule-strong text-ink min-h-tap bg-sheet rounded-control text-body border px-3"
                value={chosenSlot ?? ""}
                onChange={(event) => setSlot(event.target.value)}
              >
                {slots.map((s) => (
                  <option key={s} value={s}>
                    {timeFormat.format(new Date(s))}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="text-record text-ink-muted">{t("noSlots")}</p>
          )
        ) : null}
      </fieldset>

      <fieldset className={card}>
        <legend className={cn(heading, "float-left flex w-full items-center gap-2")}>
          <CreditCard aria-hidden className="text-action size-5" />
          {t("payment")}
        </legend>
        {data?.inviteRequired ? (
          <div
            role="status"
            className="bg-awaiting-wash text-ink text-record rounded-control flex flex-col gap-2 p-3 font-semibold"
          >
            {tPilot("inviteRequired")}
            <Link href="/join?next=%2Fcheckout" className="text-link">
              {tPilot("enterCode")}
            </Link>
          </div>
        ) : null}
        {data?.onlinePaymentsPaused ? (
          <p
            role="status"
            className="bg-awaiting-wash text-ink text-record rounded-control p-3 font-semibold"
          >
            {tFallback("onlinePaused")}
          </p>
        ) : null}
        {data === undefined && quote.isFetching ? (
          <Skeleton className="h-24 w-full" rounded="control" />
        ) : null}
        <div className="flex flex-col gap-2">
          {methods.map((m) => (
            <label
              key={m}
              className="border-rule bg-sheet min-h-tap rounded-control has-[:checked]:border-aura-ring has-[:checked]:bg-aura-wash has-[:focus-visible]:ring-action flex items-center gap-3 border px-3 py-2 has-[:focus-visible]:ring-2"
            >
              <span
                aria-hidden
                className="bg-sheet-alt text-ink rounded-control inline-flex size-9 shrink-0 items-center justify-center"
              >
                {m === "cod" ? (
                  <Banknote className="size-5" />
                ) : m === "card" ? (
                  <CreditCard className="size-5" />
                ) : (
                  <Smartphone className="size-5" />
                )}
              </span>
              <span className="text-body text-ink flex-1 font-semibold">{t(`method.${m}`)}</span>
              <input
                type="radio"
                name="paymentMethod"
                value={m}
                checked={method === m}
                onChange={() => setChosenMethod(m)}
                className="accent-brand-800 size-5"
              />
            </label>
          ))}
        </div>
        {method ? (
          <p className="text-record text-ink-muted">
            {method === "cod" ? t("codNote") : t("onlineNote")}
          </p>
        ) : null}
      </fieldset>

      <section aria-labelledby="promo" className={card}>
        <h2 id="promo" className={heading}>
          {t("promo")}
        </h2>
        {promoCode && data?.promo ? (
          <div className="bg-certified-wash rounded-control flex items-center justify-between px-3">
            <span className="text-ink text-record font-semibold">
              {t("promoApplied", { code: data.promo.code })}
            </span>
            <Button type="button" variant="ghost" size="sm" onClick={() => setPromoCode(null)}>
              {t("removePromo")}
            </Button>
          </div>
        ) : (
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <TextField
                label={t("promo")}
                name="promoCode"
                autoCapitalize="characters"
                value={promoInput}
                onChange={(event) => setPromoInput(event.target.value)}
              />
            </div>
            <Button
              type="button"
              variant="secondary"
              disabled={!PROMO_PATTERN.test(promoInput.trim().toUpperCase())}
              onClick={() => setPromoCode(promoInput.trim().toUpperCase())}
            >
              {t("apply")}
            </Button>
          </div>
        )}
        {promoCode && data?.promoError ? <FormError message={data.promoError} /> : null}
        {promoChoices.length > 0 && !(promoCode && data?.promo) ? (
          <div className="flex flex-col gap-2">
            <button
              type="button"
              className="text-link min-h-tap text-record inline-flex items-center gap-1 self-start font-semibold"
              aria-expanded={showPromos}
              aria-controls="promo-choices"
              onClick={() => setShowPromos((shown) => !shown)}
              data-testid="promo-toggle"
            >
              <Ticket aria-hidden className="size-4" />
              {t("availablePromos", { count: promoChoices.length })}
              <ChevronDown
                aria-hidden
                className={cn("size-4 transition-transform", showPromos && "rotate-180")}
              />
            </button>
            {showPromos ? (
              <ul
                id="promo-choices"
                className="divide-rule border-rule rounded-control divide-y border"
              >
                {promoChoices.map((choice) => (
                  <li key={choice.code} className="flex items-center gap-3 px-3 py-2">
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-record text-ink font-semibold">
                        {promoTitle(choice)}
                      </span>
                      <span className="text-label text-ink-muted flex flex-wrap items-center gap-x-2">
                        <span className="bg-accent text-ink rounded-control px-1.5 font-mono font-semibold">
                          {choice.code}
                        </span>
                        {choice.source === "voucher" ? <span>{t("yourVoucher")}</span> : null}
                        {choice.minSubtotalCentavos > 0 ? (
                          <span>
                            {tCustomer("promoMin", {
                              amount: formatPeso(choice.minSubtotalCentavos),
                            })}
                          </span>
                        ) : null}
                      </span>
                    </span>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      aria-label={t("applyCode", { code: choice.code })}
                      onClick={() => {
                        setPromoInput(choice.code);
                        setPromoCode(choice.code);
                        setShowPromos(false);
                      }}
                    >
                      {t("apply")}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </section>

      <fieldset className={card}>
        <legend className={cn(heading, "float-left w-full")}>{t("tip")}</legend>
        <div className="flex flex-wrap gap-2">
          {[0, ...TIP_PRESETS_CENTAVOS].map((amount) => (
            <button
              key={amount}
              type="button"
              className={chip(tipCentavos === amount)}
              aria-pressed={tipCentavos === amount}
              onClick={() => setTipCentavos(amount)}
            >
              {amount === 0 ? t("noTip") : formatPeso(amount)}
            </button>
          ))}
        </div>
        <p className="text-record text-ink-muted">{t("tipNote")}</p>
      </fieldset>

      {quote.isError ? (
        <StatePanel
          icon={<CreditCard />}
          tone="seal"
          title={tCartApp("quoteFailed")}
          lead={quote.error.message}
          testId="checkout-quote-error"
          action={
            <Button type="button" variant="secondary" onClick={() => void quote.refetch()}>
              {tCartApp("retry")}
            </Button>
          }
        />
      ) : null}
      {data ? (
        <section aria-labelledby="checkout-summary-title" className={card}>
          <h2 id="checkout-summary-title" className="text-label text-ink-muted">
            {tCartApp("summary")}
          </h2>
          <dl
            className="flex flex-col gap-2"
            data-testid="checkout-summary"
            aria-busy={quote.isFetching}
          >
            <Row label={tCart("subtotal")} value={data.quote.subtotalCentavos} />
            <Row label={tCart("delivery")} value={data.quote.deliveryFeeCentavos} />
            {data.quote.smallOrderFeeCentavos > 0 ? (
              <Row label={tCart("smallOrder")} value={data.quote.smallOrderFeeCentavos} />
            ) : null}
            {data.quote.serviceFeeCentavos > 0 ? (
              <Row label={tCart("service")} value={data.quote.serviceFeeCentavos} />
            ) : null}
            {data.promo ? <Row label={t("discount")} value={-data.promo.discountCentavos} /> : null}
            {data.tipCentavos > 0 ? <Row label={t("tipLine")} value={data.tipCentavos} /> : null}
            <Row label={tCart("total")} value={data.totalCentavos} strong />
          </dl>
          <p className="text-label text-ink-muted">{tApp("cancelNote", { store: store.name })}</p>
        </section>
      ) : quote.isFetching ? (
        <Skeleton className="h-40 w-full" rounded="panel" aria-label={tCart("pricing")} />
      ) : null}
      {data && !data.quote.deliverable ? <FormError message={tCart("notDeliverable")} /> : null}
      {error ? <FormError message={error} /> : null}

      <div className="bg-sheet border-rule fixed inset-x-0 bottom-0 z-30 border-t px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <Button
          type="submit"
          size="tap"
          className="shadow-overlay mx-auto flex w-full max-w-screen-sm"
          disabled={!canPlace}
        >
          {placing
            ? t("placing")
            : !open && slots.length === 0
              ? tCartApp("closedCheckout")
              : t("place", { total: data ? formatPeso(data.totalCentavos) : "…" })}
        </Button>
      </div>
    </form>
  );
}

function Row({
  label,
  value,
  strong = false,
}: {
  readonly label: string;
  readonly value: number;
  readonly strong?: boolean;
}): JSX.Element {
  return (
    <div
      className={cn(
        "text-ink flex justify-between",
        strong ? "border-rule text-title mt-1 border-t pt-3 font-semibold" : "text-body",
      )}
    >
      <dt>{label}</dt>
      <dd className="font-mono tabular-nums">
        {value < 0 ? `−${formatPeso(-value)}` : formatPeso(value)}
      </dd>
    </div>
  );
}
