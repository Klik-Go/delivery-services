import {
  Bike,
  History,
  LifeBuoy,
  ShieldCheck,
  ChartColumn,
  FlaskConical,
  FileText,
  LayoutGrid,
  Mail,
  Map,
  ServerCog,
  Settings,
  ShoppingBag,
  Star,
  Store,
  Tags,
  TicketPercent,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { allows, pageRuleFor, type ConsoleAccessView } from "@/lib/console-rules";

export type ConsoleGroupKey =
  "overview" | "operations" | "catalog" | "coverage" | "finance" | "people" | "insight" | "tools";

export type ConsoleNavKey =
  | "dashboard"
  | "orders"
  | "sales"
  | "riders"
  | "merchants"
  | "tags"
  | "promos"
  | "areas"
  | "payouts"
  | "users"
  | "roles"
  | "betaTesters"
  | "reports"
  | "logs"
  | "applications"
  | "support"
  | "tickets"
  | "settings"
  | "invites"
  | "system";

export interface ConsoleNavEntry {
  readonly key: ConsoleNavKey;
  readonly href: string;
  readonly icon: LucideIcon;
}

export interface ConsoleNavGroup {
  readonly key: ConsoleGroupKey;
  readonly entries: readonly ConsoleNavEntry[];
}

/**
 * The console's sections in the admin canvas order; pages the canvas has no slot for stay
 * reachable under "More tools". Who sees a section comes from its page rule (console-rules.ts),
 * so the rail never lists a page its viewer cannot open.
 */
const GROUPS: readonly ConsoleNavGroup[] = [
  { key: "overview", entries: [{ key: "dashboard", href: "/admin", icon: LayoutGrid }] },
  {
    key: "operations",
    entries: [
      { key: "orders", href: "/admin/orders", icon: ShoppingBag },
      { key: "sales", href: "/admin/sales", icon: ChartColumn },
      { key: "riders", href: "/admin/riders", icon: Bike },
      { key: "merchants", href: "/admin/stores", icon: Store },
    ],
  },
  {
    key: "catalog",
    entries: [
      { key: "tags", href: "/admin/tags", icon: Tags },
      { key: "promos", href: "/admin/promos", icon: TicketPercent },
    ],
  },
  { key: "coverage", entries: [{ key: "areas", href: "/admin/zones", icon: Map }] },
  { key: "finance", entries: [{ key: "payouts", href: "/admin/finance", icon: Wallet }] },
  {
    key: "people",
    entries: [
      { key: "users", href: "/admin/users", icon: Users },
      { key: "roles", href: "/admin/roles", icon: ShieldCheck },
      { key: "betaTesters", href: "/admin/beta-testers", icon: FlaskConical },
    ],
  },
  {
    key: "insight",
    entries: [
      { key: "reports", href: "/admin/reports", icon: FileText },
      { key: "logs", href: "/admin/logs", icon: History },
    ],
  },
  {
    key: "tools",
    entries: [
      { key: "support", href: "/admin/support", icon: LifeBuoy },
      { key: "tickets", href: "/admin/tickets", icon: Star },
      { key: "settings", href: "/admin/settings", icon: Settings },
      { key: "invites", href: "/admin/invites", icon: Mail },
      { key: "system", href: "/admin/system", icon: ServerCog },
    ],
  },
];

/** The groups this person may open (empty groups are dropped). */
export function consoleNav(access: ConsoleAccessView): ConsoleNavGroup[] {
  return GROUPS.map((group) => ({
    ...group,
    entries: group.entries.filter((entry) =>
      allows(access, pageRuleFor(entry.href) ?? "full_admin"),
    ),
  })).filter((group) => group.entries.length > 0);
}

/** The phone's bottom tabs: home and the three busiest sections (More opens the rest). */
export const MOBILE_TABS: readonly ConsoleNavKey[] = ["dashboard", "orders", "riders", "merchants"];

/** Whether `href` is the section the person is in (the dashboard only on its own path). */
export function isCurrent(href: string, pathname: string): boolean {
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Up to two initials for the avatar ("Jha Reyes" → "JR"). */
export function initials(name: string | null): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? [parts[0], parts.at(-1)] : [parts[0]];
  return (
    letters
      .map((part) => part?.charAt(0) ?? "")
      .join("")
      .toUpperCase() || "KG"
  );
}
