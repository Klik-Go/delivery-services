import { formatPeso, maskPhone } from "@klikgo/core";
import { Sheet, SheetSection } from "@klikgo/ui";
import {
  Bell,
  ChevronRight,
  FileText,
  Gift,
  LifeBuoy,
  MapPin,
  Receipt,
  ShoppingBasket,
  UserRound,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { JSX, ReactNode } from "react";
import { AccountPanel } from "@/components/hardening/account-panel";
import { ThemeSwitch } from "@/components/theme/theme-switch";
import { getContainer } from "@/server/container";
import { getSessionUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("Hardening.account"))("title") };
}

/** One row of an account list: icon, label, one line of detail, chevron. */
function AccountRow({
  href,
  icon,
  label,
  detail,
  testId,
}: {
  readonly href: string;
  readonly icon: ReactNode;
  readonly label: string;
  readonly detail: string;
  readonly testId?: string;
}): JSX.Element {
  return (
    <li>
      <Link
        href={href}
        data-testid={testId}
        className="min-h-tap hover:bg-sheet-alt flex items-center gap-3 px-4 py-3 transition-colors"
      >
        <span
          aria-hidden
          className="bg-aura-wash text-aura rounded-control grid size-9 shrink-0 place-items-center [&_svg]:size-5"
        >
          {icon}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-body text-ink font-semibold">{label}</span>
          <span className="text-label text-ink-muted truncate">{detail}</span>
        </span>
        <ChevronRight aria-hidden className="text-ink-faint size-5" />
      </Link>
    </li>
  );
}

/**
 * Account (Phase 14.3): profile, rewards and referral, the ordering shortcuts, preferences with
 * Appearance (Light first), support and legal, then download or delete the account (RA 10173).
 */
export default async function AccountPage(): Promise<JSX.Element> {
  const user = await getSessionUser();
  if (!user) redirect("/auth/sign-in?next=/account");
  const container = getContainer();
  const [t, tApp, tAppearance, tRewards, rewards, pabili, points] = await Promise.all([
    getTranslations("Hardening.account"),
    getTranslations("CustomerApp.account"),
    getTranslations("Appearance"),
    getTranslations("Retention.rewards"),
    container.rewards.summary(user),
    container.pabili.options(),
    // Missing until an admin launches points (Phase 14.10): then nothing is shown.
    container.points.forCustomer(user),
  ]);
  const who = maskPhone(user.phone) ?? user.email ?? tApp("you");
  const summary = rewards.ok ? rewards.value : null;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-screen-sm flex-col gap-4 px-4 py-4">
      <h1 className="text-document text-ink">{t("title")}</h1>

      <section
        aria-labelledby="profile-heading"
        className="rounded-panel border-rule bg-sheet shadow-panel flex items-center gap-3 border p-4"
      >
        <span
          aria-hidden
          className="bg-aura-wash text-aura-strong grid size-12 shrink-0 place-items-center rounded-full"
        >
          <UserRound className="size-6" />
        </span>
        <div className="flex min-w-0 flex-col">
          <h2 id="profile-heading" className="sr-only">
            {tApp("profile")}
          </h2>
          <p className="text-body text-ink truncate font-mono font-semibold" data-testid="profile">
            {who}
          </p>
          <p className="text-label text-ink-muted">{tApp("customer")}</p>
        </div>
      </section>

      {summary ? (
        <Link
          href="/rewards"
          className="spotlight lift rounded-panel border-rule bg-sheet shadow-aura flex flex-col gap-2 border p-4"
          data-testid="account-rewards"
        >
          <span className="text-mark text-aura font-semibold tracking-wider uppercase">
            {tApp("rewards")}
          </span>
          {points.ok ? (
            <span className="text-body text-ink font-semibold" data-testid="account-points">
              {tApp("points", {
                tier: tRewards(`tiers.${points.value.tier}`),
                points: points.value.points,
              })}
            </span>
          ) : null}
          <span className="text-body text-ink">
            {tApp("stamps", { count: summary.stamps.count, goal: summary.stamps.goal })}
          </span>
          <span className="text-record text-ink-muted">
            {tApp("referral", { amount: formatPeso(summary.rewardCentavos) })}{" "}
            <span className="bg-accent text-ink rounded-control px-1.5 py-0.5 font-mono font-semibold">
              {summary.referralCode}
            </span>
          </span>
        </Link>
      ) : null}

      <section aria-labelledby="ordering-heading" className="flex flex-col gap-2">
        <h2 id="ordering-heading" className="text-title text-ink">
          {tApp("ordering")}
        </h2>
        <ul className="rounded-panel border-rule bg-sheet shadow-panel divide-rule divide-y overflow-hidden border">
          <AccountRow
            href="/address"
            icon={<MapPin />}
            label={tApp("addresses")}
            detail={tApp("addressesDetail")}
          />
          {pabili.enabled ? (
            <AccountRow
              href="/pabili"
              icon={<ShoppingBasket />}
              label={tApp("pabili")}
              detail={tApp("pabiliDetail")}
            />
          ) : null}
          <AccountRow
            href="/transactions"
            icon={<Receipt />}
            label={tApp("money")}
            detail={tApp("moneyDetail")}
          />
          <AccountRow
            href="/rewards"
            icon={<Gift />}
            label={tApp("rewardsRow")}
            detail={tApp("rewardsDetail")}
          />
        </ul>
      </section>

      <Sheet aria-labelledby="preferences-heading">
        <SheetSection first className="flex flex-col gap-3">
          <h2 id="preferences-heading" className="text-title text-ink">
            {tApp("preferences")}
          </h2>
          <h3 id="appearance-heading" className="text-body text-ink font-semibold">
            {tAppearance("title")}
          </h3>
          <ThemeSwitch />
        </SheetSection>
        <ul>
          <AccountRow
            href="/notifications"
            icon={<Bell />}
            label={tApp("notifications")}
            detail={tApp("notificationsDetail")}
          />
        </ul>
      </Sheet>

      <section aria-labelledby="support-heading" className="flex flex-col gap-2">
        <h2 id="support-heading" className="text-title text-ink">
          {tApp("supportLegal")}
        </h2>
        <ul className="rounded-panel border-rule bg-sheet shadow-panel divide-rule divide-y overflow-hidden border">
          <AccountRow
            href="/support"
            icon={<LifeBuoy />}
            label={tApp("help")}
            detail={tApp("helpDetail")}
            testId="account-help"
          />
          <AccountRow
            href="/legal/terms"
            icon={<FileText />}
            label={tApp("terms")}
            detail={tApp("termsDetail")}
          />
          <AccountRow
            href="/legal/privacy"
            icon={<FileText />}
            label={tApp("privacy")}
            detail={tApp("privacyDetail")}
          />
        </ul>
      </section>

      <AccountPanel />
    </main>
  );
}
