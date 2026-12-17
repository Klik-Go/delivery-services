import { cn } from "@klikgo/ui";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { JSX } from "react";

/** The two views of the Orders tab: the orders themselves, and the money they moved. */
export async function OrdersTabs({
  current,
}: {
  readonly current: "orders" | "transactions";
}): Promise<JSX.Element> {
  const t = await getTranslations("CustomerApp.ordersTabs");
  const tabs = [
    { key: "orders", href: "/orders" },
    { key: "transactions", href: "/transactions" },
  ] as const;
  return (
    <nav aria-label={t("label")} className="bg-sheet-alt rounded-panel grid grid-cols-2 gap-1 p-1">
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          aria-current={current === tab.key ? "page" : undefined}
          className={cn(
            "text-body rounded-control min-h-tap flex items-center justify-center font-semibold transition-colors",
            current === tab.key
              ? "bg-sheet text-ink shadow-panel"
              : "text-ink-muted hover:text-ink",
          )}
        >
          {t(tab.key)}
        </Link>
      ))}
    </nav>
  );
}
