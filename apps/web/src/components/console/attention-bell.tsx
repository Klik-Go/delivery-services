"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { JSX } from "react";
import { useConsoleOverview } from "./overview-query";

/** The top bar's bell: a dot when something needs the person, linking to that list. */
export function AttentionBell({ className }: { readonly className: string }): JSX.Element {
  const t = useTranslations("Console");
  const overview = useConsoleOverview(t("attention"));
  const count = overview.data?.attention.length ?? 0;
  const label = `${t("attention")}: ${t("attentionCount", { count })}`;
  return (
    <Link
      href="/admin#attention"
      aria-label={label}
      title={label}
      data-testid="attention-bell"
      data-count={count}
      className={`${className} relative`}
    >
      <Bell aria-hidden className="size-[18px]" />
      {count > 0 ? (
        <span
          aria-hidden
          className="bg-aura ring-sheet absolute top-2 right-2 size-2 rounded-full ring-2"
        />
      ) : null}
    </Link>
  );
}
