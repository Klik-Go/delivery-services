"use client";

import { BrandLogo, BottomNav, Button, SkipLink } from "@klikgo/ui";
import {
  Bell,
  ChevronDown,
  Home,
  MessagesSquare,
  Receipt,
  Search,
  ShoppingBag,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import type { JSX, ReactNode } from "react";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { useCart } from "@/lib/cart-store";
import { useHydrated } from "@/lib/use-hydrated";

const TAB_PATHS = {
  home: "/",
  search: "/search",
  orders: "/orders",
  chats: "/chats",
  account: "/account",
} as const;

function isCurrent(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/" || pathname.startsWith("/s/");
  if (href === "/orders") return pathname.startsWith("/orders") || pathname === "/transactions";
  if (href === "/account")
    return pathname.startsWith("/account") || pathname.startsWith("/rewards");
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Screens that bring their own top bar (full-screen flows) and so hide the app chrome. */
function hidesChrome(pathname: string): boolean {
  return (
    pathname.startsWith("/checkout") ||
    pathname.startsWith("/address") ||
    pathname.startsWith("/pabili") ||
    pathname.startsWith("/auth") ||
    pathname.startsWith("/join") ||
    pathname.startsWith("/consent") ||
    pathname.startsWith("/support") ||
    /^\/orders\/[^/]+\/chat\//.test(pathname)
  );
}

const ICON_BUTTON =
  "text-ink hover:bg-sheet-alt focus-visible:outline-aura-ring rounded-control relative inline-flex size-tap items-center justify-center transition-colors";

/**
 * Customer app chrome (Phase 14.3): a light app bar with the logo lockup, the delivery address,
 * the inbox bell and the cart, and a bottom tab bar whose current tab sits in a soft purple pill.
 * Purple marks state only; every button stays action blue (docs/REDESIGN.md).
 */
export function CustomerChrome({
  children,
  locationLabel,
  signedIn = false,
  who = null,
  unread = 0,
  chatUnread = 0,
}: {
  readonly children: ReactNode;
  readonly locationLabel?: string | null | undefined;
  readonly signedIn?: boolean;
  readonly who?: string | null | undefined;
  /** Unread in-app messages, for the dot on the bell. */
  readonly unread?: number;
  /** Unread chat messages from stores and riders, for the count on the Chats tab. */
  readonly chatUnread?: number;
}): JSX.Element {
  const t = useTranslations("Customer.tabs");
  const tHome = useTranslations("Home");
  const tApp = useTranslations("CustomerApp.chrome");
  const pathname = usePathname() ?? "/";
  const hydrated = useHydrated();
  const { lines } = useCart();
  const cartCount = hydrated ? lines.reduce((sum, line) => sum + line.quantity, 0) : 0;

  const items = [
    { href: TAB_PATHS.home, label: t("home"), Icon: Home, count: 0 },
    { href: TAB_PATHS.search, label: t("search"), Icon: Search, count: 0 },
    { href: TAB_PATHS.orders, label: t("orders"), Icon: Receipt, count: 0 },
    ...(signedIn
      ? [{ href: TAB_PATHS.chats, label: t("chats"), Icon: MessagesSquare, count: chatUnread }]
      : []),
    { href: TAB_PATHS.account, label: t("account"), Icon: UserRound, count: 0 },
  ].map(({ href, label, Icon, count }) => ({
    href,
    label: count > 0 ? t("chatsUnread", { count }) : label,
    shortLabel: label,
    icon: (
      <span className="relative inline-flex">
        <Icon aria-hidden className="size-5" />
        {count > 0 ? (
          <span
            className="bg-action ring-sheet absolute -top-1.5 -right-2.5 inline-flex min-w-4 items-center justify-center rounded-full px-1 font-mono text-[10px] font-semibold text-white tabular-nums ring-2"
            data-testid="chats-badge"
          >
            {count > 9 ? "9+" : count}
          </span>
        ) : null}
      </span>
    ),
    current: isCurrent(pathname, href),
  }));

  if (hidesChrome(pathname)) return <>{children}</>;

  return (
    <div className="bg-canvas text-ink min-h-dvh">
      <SkipLink label={t("skip")} />
      <header className="border-rule bg-sheet sticky top-0 z-30 border-b print:static">
        <div className="mx-auto flex max-w-screen-lg items-center gap-2 px-4 pt-2 pb-1">
          <Link href="/" className="flex min-w-0 items-center gap-2">
            {/* Named logo for health/a11y; the h1 Lilita wordmark is the lockup exception. */}
            <BrandLogo size={36} />
            <h1 className="font-display text-wordmark text-2xl leading-none tracking-wide">
              {tHome("brand")}
            </h1>
          </Link>
          <div className="ml-auto flex items-center gap-1">
            {signedIn ? (
              <Link
                href="/notifications"
                className={ICON_BUTTON}
                aria-label={unread > 0 ? tApp("inboxUnread", { count: unread }) : tApp("inbox")}
                aria-current={pathname === "/notifications" ? "page" : undefined}
                data-testid="inbox-bell"
              >
                <Bell aria-hidden className="size-5" />
                {unread > 0 ? (
                  <span
                    aria-hidden
                    className="bg-aura-ring ring-sheet absolute top-2.5 right-2.5 size-2.5 rounded-full ring-2"
                  />
                ) : null}
              </Link>
            ) : null}
            <Link href="/cart" className={ICON_BUTTON} aria-label={t("cart", { count: cartCount })}>
              <ShoppingBag aria-hidden className="size-5" />
              {cartCount > 0 ? (
                <span className="bg-accent text-ink rounded-control absolute top-1.5 right-1 inline-flex min-w-4 items-center justify-center px-1 font-mono text-[10px] font-semibold tabular-nums">
                  {cartCount}
                </span>
              ) : null}
            </Link>
            {signedIn ? null : (
              <Button asChild variant="ghost">
                <Link href="/auth/sign-in">{tHome("signIn")}</Link>
              </Button>
            )}
          </div>
        </div>
        <div className="mx-auto flex max-w-screen-lg items-center gap-3 px-4 pb-2">
          <Link
            href="/address"
            className="hover:bg-sheet-alt rounded-control min-h-tap -ml-2 flex min-w-0 flex-col justify-center px-2"
            data-testid="deliver-to"
          >
            <span className="text-mark text-aura font-semibold tracking-wider uppercase">
              {tApp("deliverTo")}
            </span>
            <span className="text-body text-ink flex min-w-0 items-center gap-1 font-semibold">
              <span className="truncate">{locationLabel ?? tApp("setAddress")}</span>
              <ChevronDown aria-hidden className="text-ink-muted size-4 shrink-0" />
            </span>
          </Link>
          {signedIn ? (
            <SignOutButton label={tHome("signOut")} variant="ghost" className="ml-auto shrink-0" />
          ) : null}
        </div>
        {signedIn && who ? (
          <p className="text-record text-ink-muted mx-auto max-w-screen-lg truncate px-4 pb-2">
            {tHome("signedInAs", { who })}
          </p>
        ) : null}
      </header>
      <div id="main" className="pb-[calc(5rem+env(safe-area-inset-bottom))]">
        {children}
      </div>
      <BottomNav
        tone="aura"
        items={items}
        renderLink={(item, className) => (
          <Link
            href={item.href}
            className={className}
            title={item.label}
            aria-label={item.label}
            aria-current={item.current ? "page" : undefined}
          >
            <span aria-hidden>{item.icon}</span>
            <span className="truncate">
              {items.find((tab) => tab.href === item.href)?.shortLabel ?? item.label}
            </span>
          </Link>
        )}
      />
    </div>
  );
}
