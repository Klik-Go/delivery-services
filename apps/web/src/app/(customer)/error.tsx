"use client";

import { Button } from "@klikgo/ui";
import { CloudAlert } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, type JSX } from "react";
import { StatePanel } from "@/components/customer/states";
import { currentPath, reportClientError } from "@/lib/telemetry";

/**
 * A customer screen failed to load: the app bar and tabs stay, and the screen says so with a
 * Try again (reported to the error tracker through the BFF, scrubbed).
 */
export default function CustomerScreenError({
  error,
  reset,
}: {
  readonly error: Error & { digest?: string };
  readonly reset: () => void;
}): JSX.Element {
  const t = useTranslations("Hardening.errors");
  useEffect(() => {
    reportClientError({
      kind: "boundary",
      message: error.message || error.name,
      ...(error.stack ? { stack: error.stack } : {}),
      ...(error.digest ? { digest: error.digest } : {}),
      path: currentPath(),
    });
  }, [error]);
  return (
    <div className="mx-auto w-full max-w-screen-sm px-4 py-6">
      <StatePanel
        icon={<CloudAlert />}
        tone="seal"
        title={t("title")}
        lead={t("lead")}
        testId="screen-error"
        action={
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button onClick={reset}>{t("retry")}</Button>
            <Link href="/" className="text-link min-h-tap inline-flex items-center font-semibold">
              {t("home")}
            </Link>
          </div>
        }
      />
    </div>
  );
}
