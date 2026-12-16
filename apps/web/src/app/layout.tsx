import { THEME_COLOR } from "@klikgo/config/tokens";
import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import type { JSX, ReactNode } from "react";
import { inter, jetbrainsMono, lilitaOne, spaceGrotesk } from "./fonts";
import { ClientErrorReporter } from "@/components/hardening/telemetry";
import { SpotlightProvider } from "@/components/theme/spotlight-provider";
import { readTheme } from "@/server/theme";
import "./globals.css";

/** Localised title and description. */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Metadata");
  return {
    title: { default: t("title"), template: "%s · Klik Go" },
    description: t("description"),
    applicationName: "Klik Go",
    icons: { icon: "/icon.svg", apple: "/apple-icon.png" },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: THEME_COLOR,
};

/** Root layout shared by every surface (customer, merchant, rider, admin). */
export default async function RootLayout({
  children,
}: {
  readonly children: ReactNode;
}): Promise<JSX.Element> {
  // Render per request: the CSP nonce changes on every response, so pages cannot be prerendered.
  await connection();
  const [locale, theme] = await Promise.all([getLocale(), readTheme()]);
  // The theme class is set on the server from the cookie, so the first paint is already right
  // (no flash and no inline script under the nonce CSP).
  return (
    <html
      lang={locale}
      className={[
        inter.variable,
        spaceGrotesk.variable,
        jetbrainsMono.variable,
        lilitaOne.variable,
        ...(theme === "dark" ? ["dark"] : []),
      ].join(" ")}
    >
      <body className="min-h-dvh">
        <NextIntlClientProvider>
          <ClientErrorReporter />
          <SpotlightProvider />
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
