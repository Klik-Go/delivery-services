"use client";

import { THEME_PREFERENCES, type ThemePreference } from "@klikgo/types";
import { cn } from "@klikgo/ui";
import { Moon, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSyncExternalStore, type JSX } from "react";
import { applyTheme, currentTheme, subscribeTheme } from "@/lib/theme";

const ICONS = { light: Sun, dark: Moon } as const;

/** The theme on <html>, kept in step with every switch on the page. The server render reads light. */
function useTheme(): ThemePreference {
  return useSyncExternalStore(
    subscribeTheme,
    () => currentTheme(),
    () => "light",
  );
}

/**
 * Account → Appearance: Light (the default, listed first) or Dark. The choice applies at once and
 * is remembered on this device (cookie), so the next page load renders in it from the server.
 */
export function ThemeSwitch({ className }: { readonly className?: string }): JSX.Element {
  const t = useTranslations("Appearance");
  const theme = useTheme();

  return (
    <fieldset className={cn("flex flex-col gap-2", className)}>
      <legend className="text-label text-ink-muted mb-2">{t("theme")}</legend>
      <div role="radiogroup" aria-label={t("theme")} className="grid grid-cols-2 gap-2">
        {THEME_PREFERENCES.map((option) => {
          const Icon = ICONS[option];
          const selected = theme === option;
          return (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={selected}
              data-testid={`theme-${option}`}
              onClick={() => applyTheme(option)}
              className={cn(
                "min-h-tap rounded-control flex items-center justify-center gap-2 border px-3 font-medium transition-colors",
                selected
                  ? "border-aura-ring bg-aura-wash text-aura-strong"
                  : "border-rule bg-sheet text-ink hover:border-aura-ring",
              )}
            >
              <Icon aria-hidden className="size-4" />
              {t(option)}
            </button>
          );
        })}
      </div>
      <p className="text-record text-ink-muted">{t("note")}</p>
    </fieldset>
  );
}

/** A compact one-tap toggle for app bars (admin, merchant, rider): shows the theme it switches to. */
export function ThemeToggleButton({ className }: { readonly className?: string }): JSX.Element {
  const t = useTranslations("Appearance");
  const theme = useTheme();
  const next: ThemePreference = theme === "dark" ? "light" : "dark";
  const Icon = ICONS[next];
  return (
    <button
      type="button"
      data-testid="theme-toggle"
      aria-label={t(next === "dark" ? "switchToDark" : "switchToLight")}
      title={t(next === "dark" ? "switchToDark" : "switchToLight")}
      onClick={() => applyTheme(next)}
      className={cn(
        "rounded-control border-rule bg-sheet text-ink-muted hover:border-aura-ring hover:text-aura-strong size-tap inline-flex items-center justify-center border transition-colors",
        className,
      )}
    >
      <Icon aria-hidden className="size-[18px]" />
    </button>
  );
}
