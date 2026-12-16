import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { JSX } from "react";
import { OtpVerifyForm } from "@/components/auth/otp-verify-form";
import { getContainer } from "@/server/container";
import { safeNextPath } from "@/server/http/safe-next";

/** +639171234567 → "0917 123 4567": the number the way the customer typed it. */
function nationalNumber(phone: string): string {
  const digits = `0${phone.slice(3)}`;
  return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
}

/** Enter the texted code (canvas: Sign in, step 2). */
export default async function VerifyPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ phone?: string; next?: string }>;
}): Promise<JSX.Element> {
  const t = await getTranslations("Auth");
  const tApp = await getTranslations("CustomerApp.signIn");
  const { phone, next } = await searchParams;
  // Normalised by /api/auth/otp: +63 then a 10-digit mobile number (09xx or 08xx).
  if (!phone || !/^\+63[89]\d{9}$/.test(phone)) redirect("/auth/sign-in");
  const shown = nationalNumber(phone);
  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="text-document text-ink">{t("verifyTitle")}</h1>
        <p className="text-body text-ink-muted">
          {getContainer().placeholderOtp
            ? t("verifyLeadPlaceholder", { phone: shown })
            : tApp("sentTo", { phone: shown })}{" "}
          <Link
            href="/auth/sign-in"
            className="text-link min-h-tap inline-flex items-center font-semibold underline"
          >
            {t("changeNumber")}
          </Link>
        </p>
      </header>
      <OtpVerifyForm phone={phone} next={next ? safeNextPath(next) : null} />
    </>
  );
}
