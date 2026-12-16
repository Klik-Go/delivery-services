"use client";

import { standardSchemaResolver } from "@hookform/resolvers/standard-schema";
import { OtpRequestSchema, type OtpRequest } from "@klikgo/types";
import { Button, TextInput } from "@klikgo/ui";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type JSX } from "react";
import { useForm } from "react-hook-form";
import { postJson } from "@/lib/post-json";
import { FormError } from "./form-error";

/** Step 1 of phone sign-in: ask Klik Go to text a code. */
export function PhoneSignInForm({ next }: { readonly next: string | null }): JSX.Element {
  const t = useTranslations("Auth");
  const tApp = useTranslations("CustomerApp.signIn");
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<OtpRequest>({
    resolver: standardSchemaResolver(OtpRequestSchema),
    defaultValues: { phone: "" },
  });

  const onSubmit = form.handleSubmit(async ({ phone }) => {
    setError(null);
    const result = await postJson<{ phone: string }>("/api/auth/otp", { phone }, t("genericError"));
    if (!result.ok) {
      setError(result.message);
      return;
    }
    const query = new URLSearchParams({ phone: result.data.phone });
    if (next) query.set("next", next);
    router.push(`/auth/verify?${query.toString()}`);
  });

  return (
    <form onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-4" noValidate>
      <div className="flex min-w-0 flex-col gap-1.5">
        <label htmlFor="phone" className="text-record text-ink font-medium">
          {t("mobileNumber")}
        </label>
        {/* +63 is shown, not typed: people write 0917…, 917… or +63 917…, and all normalise. */}
        <div className="flex items-stretch gap-2">
          <span
            aria-hidden
            className="border-rule-strong bg-sheet-alt text-ink rounded-control text-body inline-flex items-center border px-3 font-mono tabular-nums"
          >
            +63
          </span>
          <TextInput
            id="phone"
            type="tel"
            autoComplete="tel-national"
            inputMode="tel"
            placeholder={tApp("mobilePlaceholder")}
            invalid={Boolean(form.formState.errors.phone)}
            aria-describedby={form.formState.errors.phone ? "phone-error" : undefined}
            className="font-mono tabular-nums"
            {...form.register("phone")}
          />
        </div>
        {form.formState.errors.phone?.message ? (
          <span id="phone-error" className="text-label text-seal">
            {form.formState.errors.phone.message}
          </span>
        ) : null}
      </div>
      <FormError message={error} />
      <Button type="submit" disabled={form.formState.isSubmitting}>
        {form.formState.isSubmitting ? t("sending") : t("sendCode")}
      </Button>
      <p className="text-record text-ink-muted">
        {tApp.rich("agree", {
          terms: (chunks) => (
            <Link href="/legal/terms" className="text-link font-medium underline">
              {chunks}
            </Link>
          ),
          privacy: (chunks) => (
            <Link href="/legal/privacy" className="text-link font-medium underline">
              {chunks}
            </Link>
          ),
        })}
      </p>
    </form>
  );
}
