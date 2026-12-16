"use client";

import { useEffect, useRef, type JSX } from "react";
import { cn } from "../lib/cn";
import type { MagicRingsOptions } from "./magic-rings-engine";

/** MagicRings palette per theme: purple inner blending to indigo outer (docs/BRAND.md). */
export const MAGIC_RINGS_COLORS = {
  light: { color: "#9333ea", colorTwo: "#6366f1" },
  dark: { color: "#a855f7", colorTwo: "#6366f1" },
} as const;

export interface MagicRingsProps extends Omit<MagicRingsOptions, "theme" | "color" | "colorTwo"> {
  /**
   * "auto" (default) follows the page: the light theme normally, the dark theme while <html> has
   * the `.dark` class, switching live when the person changes Appearance.
   */
  readonly theme?: "auto" | "light" | "dark";
  readonly className?: string;
}

function pageTheme(): "light" | "dark" {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

/**
 * React Bits MagicRings as a decorative background layer (aria-hidden, pointer-transparent).
 * Place it inside a `relative overflow-hidden` parent; it fills it. The WebGL engine loads only
 * in the browser, after the page is idle, and pauses off screen. Reduced motion draws a still
 * frame. All layout is Tailwind classes, so it works under the nonce CSP.
 */
export function MagicRings({
  theme = "auto",
  className,
  ...options
}: MagicRingsProps): JSX.Element {
  const container = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const optionsKey = JSON.stringify(options);

  useEffect(() => {
    const box = container.current;
    const surface = canvas.current;
    if (!box || !surface || typeof window === "undefined") return undefined;
    let stop: (() => void) | null = null;
    let cancelled = false;
    let mountedTheme: "light" | "dark" | null = null;
    const settings = JSON.parse(optionsKey) as Omit<MagicRingsOptions, "theme">;

    const start = async (): Promise<void> => {
      const wanted = theme === "auto" ? pageTheme() : theme;
      if (wanted === mountedTheme && stop) return;
      const { mountMagicRings } = await import("./magic-rings-engine");
      if (cancelled) return;
      stop?.();
      mountedTheme = wanted;
      stop = mountMagicRings(box, surface, {
        ...settings,
        ...MAGIC_RINGS_COLORS[wanted],
        theme: wanted,
      });
    };

    const idle = window.requestIdleCallback
      ? window.requestIdleCallback(() => void start(), { timeout: 600 })
      : window.setTimeout(() => void start(), 120);
    const observer =
      theme === "auto"
        ? new MutationObserver(() => {
            if (pageTheme() !== mountedTheme) void start();
          })
        : null;
    observer?.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    return () => {
      cancelled = true;
      if (window.cancelIdleCallback && typeof idle === "number") window.cancelIdleCallback(idle);
      window.clearTimeout(idle);
      observer?.disconnect();
      stop?.();
    };
  }, [theme, optionsKey]);

  return (
    <div
      ref={container}
      aria-hidden
      data-magic-rings=""
      className={cn("group pointer-events-none absolute inset-0 overflow-hidden", className)}
    >
      {/* A canvas whose WebGL never started would show Chrome's broken-canvas glyph. */}
      <canvas
        ref={canvas}
        className="absolute inset-0 block size-full group-data-[rings=off]:hidden"
      />
    </div>
  );
}
