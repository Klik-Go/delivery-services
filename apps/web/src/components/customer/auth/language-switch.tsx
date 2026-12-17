"use client";

import { cn } from "@klikgo/ui";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useTransition, type JSX } from "react";
import { LOCALES, resolveLocale, type Locale } from "@/i18n/config";
import { rememberLocale } from "@/lib/locale-cookie";

/**
 * English / Filipino chips (canvas: Sign in). The choice is remembered on this device and the page
 * re-renders on the server in the new language; nothing is sent anywhere else.
 */
export function LanguageSwitch({ className }: { readonly className?: string }): JSX.Element {
  const t = useTranslations("CustomerApp.signIn");
  const current = resolveLocale(useLocale());
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function choose(locale: Locale): void {
    if (locale === current) return;
    rememberLocale(locale);
    startTransition(() => router.refresh());
  }

  return (
    <div
      role="radiogroup"
      aria-label={t("language")}
      aria-busy={pending || undefined}
      className={cn("bg-sheet border-rule inline-flex gap-1 rounded-full border p-1", className)}
    >
      {LOCALES.map((locale) => {
        const selected = locale === current;
        return (
          <button
            key={locale}
            type="button"
            role="radio"
            aria-checked={selected}
            data-testid={`language-${locale}`}
            onClick={() => choose(locale)}
            className={cn(
              "text-label min-h-tap rounded-full px-3 font-semibold transition-colors",
              selected ? "bg-aura-wash text-aura-strong" : "text-ink-muted hover:text-ink",
            )}
          >
            {t(locale === "en" ? "english" : "filipino")}
          </button>
        );
      })}
    </div>
  );
}
