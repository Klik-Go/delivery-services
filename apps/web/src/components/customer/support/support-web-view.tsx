"use client";

import { Button, Skeleton } from "@klikgo/ui";
import { ExternalLink, LifeBuoy, Phone, WifiOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useSyncExternalStore, type JSX } from "react";
import { StatePanel } from "@/components/customer/states";

function subscribe(onChange: () => void): () => void {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** The browser's online flag, so the web view can say why the page is not loading. */
function useOnline(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}

/**
 * The support page in an in-app web view: a bar with Done, the page's name and "Open in your
 * browser", a line for emergencies, then the page itself. States: loading (until the frame
 * loads), offline (no connection) and "not set up yet" (no support URL configured).
 */
export function SupportWebView({ url }: { readonly url: string | null }): JSX.Element {
  const t = useTranslations("CustomerApp.support");
  const router = useRouter();
  const online = useOnline();
  const [loaded, setLoaded] = useState(false);

  const done = (): void => {
    if (window.history.length > 1) router.back();
    else router.push("/");
  };

  return (
    <div className="bg-canvas flex min-h-dvh flex-col">
      <header className="border-rule bg-sheet/95 sticky top-0 z-30 flex items-center gap-2 border-b px-2 py-2 backdrop-blur">
        <Button variant="ghost" onClick={done} data-testid="support-done">
          {t("done")}
        </Button>
        <div className="flex min-w-0 flex-1 flex-col items-center text-center">
          <h1 className="text-body text-ink truncate font-semibold">{t("title")}</h1>
          {url ? (
            <p className="text-label text-ink-muted truncate font-mono">{new URL(url).host}</p>
          ) : null}
        </div>
        {url ? (
          <Button asChild variant="ghost">
            <a href={url} target="_blank" rel="noopener noreferrer" aria-label={t("openOutside")}>
              <ExternalLink aria-hidden className="size-5" />
            </a>
          </Button>
        ) : (
          <span aria-hidden className="size-tap" />
        )}
      </header>

      <p className="bg-seal-wash text-record text-ink flex items-center justify-center gap-2 px-4 py-2">
        <Phone aria-hidden className="text-seal size-4" />
        <span>
          {t("danger")}{" "}
          <a href="tel:911" className="text-link font-semibold underline underline-offset-2">
            {t("call911")}
          </a>
        </span>
      </p>

      <main className="relative flex flex-1 flex-col">
        {!url ? (
          <div className="mx-auto w-full max-w-screen-sm p-4">
            <StatePanel
              icon={<LifeBuoy />}
              title={t("notSetTitle")}
              lead={t("notSetLead")}
              testId="support-not-set"
              action={<Button onClick={done}>{t("back")}</Button>}
            />
          </div>
        ) : !online ? (
          <div className="mx-auto w-full max-w-screen-sm p-4">
            <StatePanel
              icon={<WifiOff />}
              tone="awaiting"
              title={t("offlineTitle")}
              lead={t("offlineLead")}
              testId="support-offline"
              action={<Button onClick={() => window.location.reload()}>{t("retry")}</Button>}
            />
          </div>
        ) : (
          <>
            {loaded ? null : (
              <div
                role="status"
                aria-busy
                className="bg-canvas absolute inset-0 flex flex-col gap-3 p-4"
                data-testid="support-loading"
              >
                <span className="sr-only">{t("loading")}</span>
                <Skeleton className="h-8 w-2/3" />
                <Skeleton className="h-32 w-full" rounded="panel" />
                <Skeleton className="h-32 w-full" rounded="panel" />
              </div>
            )}
            <iframe
              src={url}
              title={t("frameTitle")}
              onLoad={() => setLoaded(true)}
              referrerPolicy="no-referrer"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
              className="min-h-[70dvh] w-full flex-1 border-0"
              data-testid="support-frame"
            />
          </>
        )}
      </main>
    </div>
  );
}
