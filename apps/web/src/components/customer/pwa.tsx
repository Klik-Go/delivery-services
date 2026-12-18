"use client";

import { WifiOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useSyncExternalStore, type JSX } from "react";

function subscribe(callback: () => void): () => void {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

/**
 * An amber notice while the phone is offline (pages and the feed then come from the service
 * worker). It floats above the tab bar on every customer screen, with a Try again that reloads.
 */
export function OfflineBanner(): JSX.Element | null {
  const t = useTranslations("Customer");
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  if (online) return null;
  return (
    <div
      role="status"
      className="animate-rise border-awaiting/40 bg-awaiting-wash text-ink rounded-panel shadow-overlay fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-screen-sm items-center gap-3 border px-3 py-2"
      data-testid="offline-notice"
    >
      <WifiOff aria-hidden className="text-awaiting size-5 shrink-0" />
      <p className="text-record flex-1">{t("offline")}</p>
      <button
        type="button"
        className="text-link text-record min-h-tap rounded-control px-2 font-semibold"
        onClick={() => window.location.reload()}
      >
        {t("retry")}
      </button>
    </div>
  );
}

/** Registers /sw.js in production builds (development stays cache-free). */
export function ServiceWorkerRegister(): null {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
  }, []);
  return null;
}
