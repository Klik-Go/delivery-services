"use client";

import { useEffect, useRef, useState, type JSX } from "react";

/** Eases a number from 0 to its value once when shown (instant under reduced motion). */
export function useCountUp(value: number, durationMs = 1100): number {
  const [shown, setShown] = useState(value);
  const from = useRef(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || durationMs <= 0) {
      setShown(value);
      return undefined;
    }
    const start = performance.now();
    const origin = from.current;
    let frame = window.requestAnimationFrame(function step(now) {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - (1 - t) ** 3;
      setShown(origin + (value - origin) * eased);
      if (t < 1) frame = window.requestAnimationFrame(step);
      else from.current = value;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [value, durationMs]);
  return shown;
}

const GROUPED = new Intl.NumberFormat("en-PH", { maximumFractionDigits: 0 });

/** Default figure format: whole numbers with thousands separators. */
function grouped(n: number): string {
  return GROUPED.format(n);
}

/**
 * A figure that counts up to its value (dashboards, totals). The exact formatted value is in the
 * accessible name throughout, so screen readers never hear the in-between numbers. Pass `format`
 * from a client component (e.g. `formatPeso` for centavos); server components get grouped counts.
 */
export function CountUp({
  value,
  format = grouped,
  className,
  durationMs,
}: {
  readonly value: number;
  readonly format?: (n: number) => string;
  readonly className?: string;
  readonly durationMs?: number;
}): JSX.Element {
  const shown = useCountUp(value, durationMs);
  return (
    <span className={className}>
      <span aria-hidden>{format(Math.round(shown))}</span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}
