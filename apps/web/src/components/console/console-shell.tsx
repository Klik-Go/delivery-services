"use client";

import { BrandLogo, cn } from "@klikgo/ui";
import { LogOut, Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState, type JSX, type ReactNode } from "react";
import { ThemeToggleButton } from "@/components/theme/theme-switch";
import type { ConsoleAccessView } from "@/lib/console-rules";
import { postJson } from "@/lib/post-json";
import { AttentionBell } from "./attention-bell";
import { ConsoleAccessProvider } from "./console-access";
import {
  MOBILE_TABS,
  consoleNav,
  initials,
  isCurrent,
  type ConsoleNavEntry,
  type ConsoleNavGroup,
} from "./console-nav-model";
import { GlobalSearch } from "./global-search";

export interface ConsoleViewer {
  readonly name: string | null;
  readonly role: "admin" | "coordinator";
}

const ICON_BUTTON =
  "rounded-control border-rule bg-sheet text-ink-muted hover:border-aura-ring hover:text-aura-strong size-tap inline-flex shrink-0 items-center justify-center border transition-colors";

/**
 * The admin canvas's console frame. From lg up: a 248px white rail (logo + ADMIN chip, grouped
 * sections, user card) beside a top bar with the breadcrumb, global search, theme and bell. On
 * phones: a top bar with the page title, bottom tabs for the busiest sections, and More, which
 * opens a sheet with the user card and every section.
 */
export function ConsoleShell({
  title,
  access,
  viewer,
  children,
}: {
  readonly title: string;
  /** What the viewer may open and change (sections, buttons). */
  readonly access: ConsoleAccessView;
  readonly viewer: ConsoleViewer;
  readonly children: ReactNode;
}): JSX.Element {
  const t = useTranslations("Console");
  const pathname = usePathname() ?? "/admin";
  const groups = consoleNav(access);
  const more = useRef<HTMLDialogElement>(null);
  const entries = groups.flatMap((group) => group.entries);
  const tabs = MOBILE_TABS.map((key) => entries.find((entry) => entry.key === key)).filter(
    (entry): entry is ConsoleNavEntry => entry !== undefined,
  );

  return (
    <div className="bg-canvas text-ink min-h-dvh lg:flex">
      <a
        href="#main"
        className="bg-sheet text-link rounded-control sr-only z-50 px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        {t("skip")}
      </a>

      <aside
        aria-label={t("menu")}
        className="border-rule bg-sheet hidden w-62 shrink-0 border-r lg:block"
      >
        <div className="sticky top-0 flex h-dvh flex-col">
          <div className="flex items-center gap-2 px-6 pt-6 pb-4">
            <Link href="/admin" className="flex items-center gap-2">
              <BrandLogo size={32} decorative />
              <span className="font-heading text-title text-ink font-bold">{t("brand")}</span>
            </Link>
            <span className="bg-aura-wash text-aura-strong text-mark rounded-control px-2 py-0.5 font-semibold tracking-wider uppercase">
              {t("chip")}
            </span>
          </div>
          <nav aria-label={t("menu")} className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
            <NavGroups groups={groups} pathname={pathname} />
          </nav>
          <div className="p-4">
            <UserCard viewer={viewer} />
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-rule bg-canvas/95 sticky top-0 z-30 flex items-center gap-3 border-b px-4 py-3 backdrop-blur lg:px-8 lg:py-4">
          <div className="flex min-w-0 flex-1 items-center gap-3 lg:hidden">
            <Link href="/admin" aria-label={t("brand")} className="shrink-0">
              <BrandLogo size={32} decorative />
            </Link>
            <div className="min-w-0">
              <p className="text-mark text-aura font-semibold tracking-wider uppercase">
                {t("mobileEyebrow")}
              </p>
              <p className="font-heading text-title text-ink truncate font-bold">{title}</p>
            </div>
          </div>
          <nav aria-label="Breadcrumb" className="hidden min-w-0 flex-1 lg:block">
            <ol className="text-body flex items-center gap-2">
              <li className="text-ink-muted">
                <Link href="/admin" className="hover:text-ink">
                  {t("crumb")}
                </Link>
              </li>
              <li aria-hidden className="text-ink-faint">
                /
              </li>
              <li className="text-ink truncate font-medium" aria-current="page">
                {title}
              </li>
            </ol>
          </nav>
          <GlobalSearch />
          <ThemeToggleButton />
          <AttentionBell className={ICON_BUTTON} />
        </header>

        <main id="main" className="min-w-0 flex-1 px-4 pt-4 pb-28 lg:px-8 lg:pt-6 lg:pb-10">
          <ConsoleAccessProvider access={access}>{children}</ConsoleAccessProvider>
        </main>
      </div>

      <nav
        aria-label={t("menu")}
        className="border-rule bg-sheet fixed inset-x-0 bottom-0 z-40 border-t pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden"
      >
        <ul className="mx-auto flex max-w-screen-md items-stretch px-2 py-1">
          {tabs.map((entry) => {
            const current = isCurrent(entry.href, pathname);
            const Icon = entry.icon;
            return (
              <li key={entry.key} className="flex min-w-0 flex-1">
                <Link
                  href={entry.href}
                  aria-current={current ? "page" : undefined}
                  className={cn(
                    "text-label rounded-control min-h-tap flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-1 py-1 font-medium",
                    current ? "bg-aura-wash text-aura-strong" : "text-ink-muted hover:text-ink",
                  )}
                >
                  <Icon aria-hidden className="size-5" />
                  <span className="truncate">
                    {entry.key === "dashboard" ? t("nav.home") : t(`nav.${entry.key}`)}
                  </span>
                </Link>
              </li>
            );
          })}
          <li className="flex min-w-0 flex-1">
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => more.current?.showModal()}
              className="text-label text-ink-muted hover:text-ink rounded-control min-h-tap flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-1 py-1 font-medium"
            >
              <Menu aria-hidden className="size-5" />
              <span>{t("more")}</span>
            </button>
          </li>
        </ul>
      </nav>

      <dialog
        ref={more}
        aria-label={t("menu")}
        className="bg-sheet text-ink rounded-t-panel shadow-overlay backdrop:bg-ink/40 fixed inset-x-0 top-auto bottom-0 m-0 max-h-[85dvh] w-full max-w-full overflow-y-auto p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] lg:hidden"
        onClick={(event) => {
          // A tap on the backdrop (the dialog element itself) or on a link closes the sheet.
          const target = event.target as HTMLElement;
          if (target === event.currentTarget || target.closest("a")) event.currentTarget.close();
        }}
      >
        <div className="mb-3 flex items-center justify-between">
          <span aria-hidden className="bg-rule-strong mx-auto h-1 w-10 rounded-full" />
        </div>
        <div className="mb-2 flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <UserCard viewer={viewer} />
          </div>
          <button
            type="button"
            className={ICON_BUTTON}
            aria-label={t("close")}
            onClick={() => more.current?.close()}
          >
            <X aria-hidden className="size-5" />
          </button>
        </div>
        <nav aria-label={t("menu")}>
          <NavGroups groups={groups} pathname={pathname} />
        </nav>
      </dialog>
    </div>
  );
}

function NavGroups({
  groups,
  pathname,
}: {
  readonly groups: readonly ConsoleNavGroup[];
  readonly pathname: string;
}): JSX.Element {
  const t = useTranslations("Console");
  return (
    <div className="flex flex-col gap-4">
      {groups.map((group) => (
        <section key={group.key} aria-labelledby={`console-group-${group.key}`}>
          <h2
            id={`console-group-${group.key}`}
            className="text-mark text-ink-muted mb-1 px-3 font-semibold tracking-wider uppercase"
          >
            {t(`groups.${group.key}`)}
          </h2>
          <ul className="flex flex-col gap-0.5">
            {group.entries.map((entry) => {
              const current = isCurrent(entry.href, pathname);
              const Icon = entry.icon;
              return (
                <li key={entry.key}>
                  <Link
                    href={entry.href}
                    aria-current={current ? "page" : undefined}
                    className={cn(
                      "text-body rounded-control min-h-tap lg:min-h-control flex items-center gap-3 px-3",
                      current
                        ? "bg-aura-wash text-aura-strong ring-aura-ring/40 font-semibold ring-1 ring-inset"
                        : "text-ink hover:bg-sheet-alt",
                    )}
                  >
                    <Icon aria-hidden className="size-[18px] shrink-0" />
                    <span className="truncate">{t(`nav.${entry.key}`)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

function UserCard({ viewer }: { readonly viewer: ConsoleViewer }): JSX.Element {
  const t = useTranslations("Console");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <div className="border-rule rounded-panel bg-sheet flex items-center gap-3 border p-3">
      <span
        aria-hidden
        className="bg-aura-wash text-aura-strong ring-aura-ring/40 text-label flex size-10 shrink-0 items-center justify-center rounded-full font-semibold ring-1"
      >
        {initials(viewer.name)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-body text-ink truncate font-semibold">{viewer.name ?? t("you")}</p>
        <p className="text-label text-ink-muted truncate">{t(`roles.${viewer.role}`)}</p>
      </div>
      <button
        type="button"
        className={ICON_BUTTON}
        aria-label={t("signOut")}
        title={t("signOut")}
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void postJson("/api/auth/sign-out", {}, "").then(() => {
            router.replace("/");
            router.refresh();
          });
        }}
      >
        <LogOut aria-hidden className="size-[18px]" />
      </button>
    </div>
  );
}
