import { BrandLogo, MagicRings, Sheet, SheetSection, SkipLink } from "@klikgo/ui";
import Link from "next/link";
import type { JSX, ReactNode } from "react";
import { LegalFooter } from "@/components/hardening/legal-footer";

/** Centered sheet for every sign-in screen (mobile-first portal), over the MagicRings field. */
export default function AuthLayout({ children }: { readonly children: ReactNode }): JSX.Element {
  return (
    <div className="bg-canvas relative isolate min-h-dvh overflow-hidden">
      {/* Decorative only: the sheet stays opaque, so text contrast never depends on the rings. */}
      <MagicRings
        className="-z-10"
        ringCount={7}
        motion="ripple"
        lineThickness={2}
        glow={1.2}
        hoverScale={1.2}
        clickBurst
        radiusStep={0.09}
        baseRadius={0.16}
        tilt={0}
        parallax={0.06}
      />
      <SkipLink label="Skip to content" />
      <main
        id="main"
        className="relative mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-6 px-4 py-8"
      >
        {/* Masthead chip keeps the wordmark token on its own ground in both themes. */}
        <Link
          href="/"
          className="bg-masthead border-rule rounded-panel inline-flex items-center gap-3 self-start border px-3 py-2"
        >
          <BrandLogo size={44} decorative />
          <span className="font-display text-wordmark text-3xl tracking-wide">Klik Go</span>
        </Link>
        <Sheet>
          <SheetSection first className="flex flex-col gap-5">
            {children}
          </SheetSection>
        </Sheet>
        <LegalFooter />
      </main>
    </div>
  );
}
