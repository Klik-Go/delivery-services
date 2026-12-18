"use client";

import { useEffect } from "react";

/** How far (px) outside a card the pointer still lights its edge. */
const REACH_PX = 180;

/**
 * Drives the `.spotlight` cards (globals.css): one passive pointer listener for the whole page
 * sets --mx / --my / --spot on each card through the CSSOM (allowed by the CSP; no style
 * attributes in markup). Nothing runs on touch-only devices or under reduced motion.
 */
export function SpotlightProvider(): null {
  useEffect(() => {
    if (!window.matchMedia("(hover: hover)").matches) return undefined;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    let frame = 0;
    let x = -9999;
    let y = -9999;
    const paint = (): void => {
      frame = 0;
      for (const card of document.querySelectorAll<HTMLElement>(".spotlight")) {
        const r = card.getBoundingClientRect();
        const dx = Math.max(r.left - x, 0, x - r.right);
        const dy = Math.max(r.top - y, 0, y - r.bottom);
        const strength = Math.max(0, 1 - Math.hypot(dx, dy) / REACH_PX);
        card.style.setProperty("--mx", `${String(x - r.left)}px`);
        card.style.setProperty("--my", `${String(y - r.top)}px`);
        card.style.setProperty("--spot", strength.toFixed(3));
      }
    };
    const schedule = (): void => {
      if (!frame) frame = window.requestAnimationFrame(paint);
    };
    const onMove = (event: PointerEvent): void => {
      x = event.clientX;
      y = event.clientY;
      schedule();
    };
    const onLeave = (): void => {
      x = -9999;
      y = -9999;
      schedule();
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);
  return null;
}
