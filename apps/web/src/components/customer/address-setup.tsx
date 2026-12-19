"use client";

import { firstIssueByField } from "@klikgo/types";
import { Button } from "@klikgo/ui";
import { LocateFixed, MapPinOff, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState, type JSX } from "react";
import { FormError } from "@/components/auth/form-error";
import { TextField } from "@/components/auth/text-field";
import { PinMap, type Pin } from "@/components/map/pin-map";
import {
  checkAddressForm,
  firstErrorField,
  toFieldErrors,
  type AddressFieldErrors,
  type AddressFormFields,
} from "@/lib/address-form";
import { postJson, requestJson } from "@/lib/post-json";
import { Chip } from "./chips";

interface Suggestion {
  readonly id: string;
  readonly primary: string;
  readonly secondary: string | null;
}

/** Ayala Avenue, Makati: where the map starts when we know nothing yet. */
const DEFAULT_PIN: Pin = { lat: 14.5547, lng: 121.0244 };

/**
 * Address setup: GPS, autocomplete (when configured) and a pin to drag; signed-in customers also
 * save the address with a landmark and contact number. Out of zone → the waitlist.
 */
export function AddressSetup({
  signedIn,
  placesEnabled,
  initial,
}: {
  readonly signedIn: boolean;
  readonly placesEnabled: boolean;
  readonly initial: Pin | null;
}): JSX.Element {
  const t = useTranslations("Customer.address");
  const tCustomer = useTranslations("Customer");
  const tFallback = useTranslations("Hardening.fallback");
  const tApp = useTranslations("CustomerApp.address");
  const router = useRouter();
  const [pin, setPin] = useState<Pin>(initial ?? DEFAULT_PIN);
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const session = useMemo(() => crypto.randomUUID(), []);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [outOfArea, setOutOfArea] = useState(false);
  // The maps provider is down: say so and let the customer drop the pin (docs/BUSINESS.md §12).
  const [searchDown, setSearchDown] = useState(!placesEnabled);
  const [labelKind, setLabelKind] = useState<"home" | "work" | "other">("home");
  const [isDefault, setIsDefault] = useState(true);
  const [fieldErrors, setFieldErrors] = useState<AddressFieldErrors>({});
  const [form, setForm] = useState<AddressFormFields>({
    label: tApp("labels.home"),
    landmark: "",
    street: "",
    barangay: "",
    city: "",
    notes: "",
    contactPhone: "",
  });

  useEffect(() => {
    if (!placesEnabled || query.trim().length < 2) return;
    const timer = setTimeout(() => {
      const params = new URLSearchParams({
        q: query,
        session,
        lat: String(pin.lat),
        lng: String(pin.lng),
      });
      void requestJson<Suggestion[]>(
        "GET",
        `/api/geo/autocomplete?${params.toString()}`,
        undefined,
        "",
      ).then((r) => {
        setSuggestions(r.ok ? r.data : []);
        setSearchDown(!r.ok && r.code === "UNAVAILABLE");
      });
    }, 300);
    return () => clearTimeout(timer);
    // Only re-query when the text changes; the pin is just a bias.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, placesEnabled, session]);

  async function choose(suggestion: Suggestion): Promise<void> {
    setSuggestions([]);
    setQuery(suggestion.primary);
    const params = new URLSearchParams({ id: suggestion.id, session });
    const place = await requestJson<{ location: Pin }>(
      "GET",
      `/api/geo/place?${params.toString()}`,
      undefined,
      t("noResults"),
    );
    if (place.ok) setPin(place.data.location);
    else if (place.code === "UNAVAILABLE") setSearchDown(true);
    else setError(place.message);
  }

  function locate(): void {
    if (!("geolocation" in navigator)) {
      setError(t("locationDenied"));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        setPin({
          lat: Number(position.coords.latitude.toFixed(6)),
          lng: Number(position.coords.longitude.toFixed(6)),
        });
      },
      () => {
        setLocating(false);
        setError(t("locationDenied"));
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  /** Shows each field's message beside it and moves focus to the first one. */
  function showFieldErrors(errors: AddressFieldErrors): void {
    setFieldErrors(errors);
    setError(t("fixFields"));
    const first = firstErrorField(errors);
    if (first) document.getElementById(first)?.focus();
  }

  async function save(): Promise<void> {
    setError(null);
    setFieldErrors({});
    // Check the details first: a form that can't save shouldn't move the delivery pin either.
    const checked = signedIn ? checkAddressForm(form, pin, isDefault) : null;
    if (checked && !checked.ok) {
      showFieldErrors(checked.errors);
      return;
    }
    setSaving(true);
    const label = form.street || form.landmark || form.label;
    const located = await requestJson<{ zone: { name: string } | null }>(
      "PUT",
      "/api/location",
      { location: pin, label: label.slice(0, 60) || undefined },
      t("failed"),
    );
    if (!located.ok) {
      setSaving(false);
      setError(located.message);
      return;
    }
    if (!located.data.zone) {
      setSaving(false);
      setOutOfArea(true);
      return;
    }
    if (checked) {
      const saved = await postJson("/api/addresses", checked.value, t("failed"));
      if (!saved.ok) {
        setSaving(false);
        const errors = toFieldErrors(firstIssueByField(saved.issues ?? []));
        if (Object.keys(errors).length > 0) showFieldErrors(errors);
        else setError(saved.message);
        return;
      }
    }
    router.push("/");
    router.refresh();
  }

  if (outOfArea)
    return (
      <WaitlistForm
        pin={pin}
        message={tCustomer("notInArea")}
        onPickAnother={() => setOutOfArea(false)}
      />
    );
  const pickLabel = (kind: "home" | "work" | "other"): void => {
    setLabelKind(kind);
    setForm((current) => ({ ...current, label: kind === "other" ? "" : tApp(`labels.${kind}`) }));
    setFieldErrors((current) => {
      if (current.label === undefined) return current;
      const next = { ...current };
      delete next.label;
      return next;
    });
  };

  const set = (field: keyof AddressFormFields) => (event: { target: { value: string } }) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
    // Typing in a flagged field clears its message; the rest stay until the next try.
    setFieldErrors((current) => {
      if (current[field] === undefined) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  };
  return (
    <div className="flex flex-col gap-4 pb-24">
      {placesEnabled ? (
        <div className="relative">
          <label className="relative block">
            <span className="sr-only">{t("search")}</span>
            <Search
              aria-hidden
              className="text-ink-muted absolute top-1/2 left-4 size-5 -translate-y-1/2"
            />
            <input
              type="search"
              value={query}
              placeholder={tApp("searchPlaceholder")}
              onChange={(event) => setQuery(event.target.value)}
              className="border-rule-strong bg-sheet focus:border-action text-ink text-body min-h-tap placeholder:text-ink-faint w-full rounded-full border pr-4 pl-11"
              autoComplete="off"
            />
          </label>
          {suggestions.length > 0 ? (
            <ul className="rounded-panel border-rule bg-sheet shadow-overlay absolute z-[1100] mt-1 w-full overflow-hidden border">
              {suggestions.map((s) => (
                <li key={s.id} className="border-rule border-b last:border-b-0">
                  <button
                    type="button"
                    onClick={() => void choose(s)}
                    className="min-h-tap hover:bg-sheet-alt w-full px-4 py-2 text-left"
                  >
                    <span className="text-ink text-body block font-semibold">{s.primary}</span>
                    {s.secondary ? (
                      <span className="text-ink-muted text-record block">{s.secondary}</span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {searchDown ? (
        <p
          role="status"
          className="bg-awaiting-wash border-awaiting/30 text-ink text-record rounded-panel border p-3 font-semibold"
        >
          {tFallback("addressSearchDown")}
        </p>
      ) : null}
      <div className="rounded-panel border-rule shadow-panel overflow-hidden border">
        <PinMap value={pin} onChange={setPin} label={t("mapLabel")} />
      </div>
      <div className="flex flex-col gap-1">
        <Button variant="secondary" onClick={locate} disabled={locating} className="w-full">
          <LocateFixed aria-hidden className="size-5" />
          {locating ? t("locating") : tApp("useCurrent")}
        </Button>
        <p className="text-label text-ink-muted text-center">{tApp("dragHint")}</p>
      </div>
      {signedIn ? (
        <section
          aria-labelledby="address-details"
          className="bg-sheet border-rule rounded-panel shadow-panel flex flex-col gap-3 border p-4"
        >
          <h2 id="address-details" className="text-body text-ink font-semibold">
            {tApp("details")}
          </h2>
          <div role="radiogroup" aria-label={tApp("labelGroup")} className="flex flex-wrap gap-2">
            {(["home", "work", "other"] as const).map((kind) => (
              <Chip
                key={kind}
                selected={labelKind === kind}
                onClick={() => pickLabel(kind)}
                testId={`address-label-${kind}`}
              >
                {tApp(`labels.${kind}`)}
              </Chip>
            ))}
          </div>
          {labelKind === "other" ? (
            <TextField
              label={t("label")}
              name="label"
              required
              value={form.label}
              error={fieldErrors.label}
              onChange={set("label")}
            />
          ) : null}
          <TextField
            label={t("street")}
            name="street"
            value={form.street}
            error={fieldErrors.street}
            onChange={set("street")}
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextField
              label={t("barangay")}
              name="barangay"
              required
              value={form.barangay}
              error={fieldErrors.barangay}
              onChange={set("barangay")}
            />
            <TextField
              label={t("city")}
              name="city"
              required
              value={form.city}
              error={fieldErrors.city}
              onChange={set("city")}
            />
          </div>
          <TextField
            label={t("landmark")}
            name="landmark"
            required
            value={form.landmark}
            error={fieldErrors.landmark}
            onChange={set("landmark")}
          />
          <TextField
            label={t("notes")}
            name="notes"
            value={form.notes}
            error={fieldErrors.notes}
            onChange={set("notes")}
          />
          <TextField
            label={t("contactPhone")}
            name="contactPhone"
            type="tel"
            inputMode="tel"
            required
            placeholder="0917 123 4567"
            value={form.contactPhone}
            error={fieldErrors.contactPhone}
            onChange={set("contactPhone")}
          />
          <label className="min-h-tap flex items-center justify-between gap-3">
            <span className="text-body text-ink">{tApp("makeDefault")}</span>
            <input
              type="checkbox"
              role="switch"
              checked={isDefault}
              onChange={(event) => setIsDefault(event.target.checked)}
              className="accent-brand-800 size-5"
            />
          </label>
        </section>
      ) : (
        <p className="text-ink-muted text-record">
          {t("guestNote")}{" "}
          <a
            href="/auth/sign-in?next=%2Faddress"
            className="text-ink decoration-link font-semibold underline underline-offset-2"
          >
            {t("signIn")}
          </a>
        </p>
      )}
      <FormError message={error} />
      <div className="bg-sheet border-rule fixed inset-x-0 bottom-0 z-[1000] border-t px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <Button
          size="tap"
          onClick={() => void save()}
          disabled={saving}
          className="mx-auto flex w-full max-w-screen-sm"
        >
          {saving ? t("saving") : t("save")}
        </Button>
      </div>
    </div>
  );
}

/** "Bring Klik Go to your area": name, number and barangay for expansion planning. */
export function WaitlistForm({
  pin,
  message,
  onPickAnother,
}: {
  readonly pin: Pin;
  readonly message: string;
  /** Back to the map to drop the pin somewhere else (shown inside the address screen). */
  readonly onPickAnother?: (() => void) | undefined;
}): JSX.Element {
  const t = useTranslations("Customer.waitlist");
  const tApp = useTranslations("CustomerApp.address");
  const [form, setForm] = useState({ name: "", phone: "", email: "", barangay: "", city: "" });
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const set = (field: keyof typeof form) => (event: { target: { value: string } }) =>
    setForm((current) => ({ ...current, [field]: event.target.value }));

  async function submit(): Promise<void> {
    setState("sending");
    setError(null);
    const result = await postJson("/api/waitlist", { ...form, location: pin }, t("submit"));
    if (result.ok) setState("done");
    else {
      setState("idle");
      setError(result.message);
    }
  }

  return (
    <section
      aria-labelledby="waitlist-heading"
      className="bg-sheet border-rule rounded-panel shadow-panel flex flex-col gap-3 border p-4"
    >
      <p
        role="status"
        className="bg-awaiting-wash border-awaiting/30 text-ink text-record rounded-control flex items-start gap-2 border p-3 font-semibold"
      >
        <MapPinOff aria-hidden className="text-awaiting mt-0.5 size-5 shrink-0" />
        {message}
      </p>
      <h2 id="waitlist-heading" className="text-title text-ink">
        {t("title")}
      </h2>
      {state === "done" ? (
        <p aria-live="polite" className="text-ink">
          {t("thanks")}
        </p>
      ) : (
        <>
          <p className="text-ink-muted text-record">{t("lead")}</p>
          <TextField label={t("name")} name="name" value={form.name} onChange={set("name")} />
          <TextField
            label={t("phone")}
            name="phone"
            type="tel"
            inputMode="tel"
            value={form.phone}
            onChange={set("phone")}
          />
          <TextField
            label={t("email")}
            name="email"
            type="email"
            value={form.email}
            onChange={set("email")}
          />
          <TextField
            label={t("barangay")}
            name="waitlistBarangay"
            value={form.barangay}
            onChange={set("barangay")}
          />
          <TextField
            label={t("city")}
            name="waitlistCity"
            value={form.city}
            onChange={set("city")}
          />
          <FormError message={error} />
          <Button onClick={() => void submit()} disabled={state === "sending"}>
            {state === "sending" ? t("submitting") : t("submit")}
          </Button>
        </>
      )}
      {onPickAnother ? (
        <Button variant="ghost" onClick={onPickAnother}>
          {tApp("pickAnother")}
        </Button>
      ) : null}
    </section>
  );
}
