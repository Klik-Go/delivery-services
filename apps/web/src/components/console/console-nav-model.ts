import {
  Bike,
  ChartColumn,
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
  | "reports"
  | "applications"
  | "tickets"
  | "settings"
  | "invites"
  | "system";

export interface ConsoleNavEntry {
  readonly key: ConsoleNavKey;
  readonly href: string;
  readonly icon: LucideIcon;
  /** Platform-wide pages; coordinators never see them. */
  readonly adminOnly?: boolean;
}

export interface ConsoleNavGroup {
  readonly key: ConsoleGroupKey;
  readonly entries: readonly ConsoleNavEntry[];
}

/**
 * The console's sections in the admin canvas order. Sections the canvas adds later (Roles,
 * Activity logs) join their groups in the PR that builds them; pages the
 * canvas has no slot for yet stay reachable under "More tools".
 */
const GROUPS: readonly ConsoleNavGroup[] = [
  { key: "overview", entries: [{ key: "dashboard", href: "/admin", icon: LayoutGrid }] },
  {
    key: "operations",
    entries: [
      { key: "orders", href: "/admin/orders", icon: ShoppingBag },
      { key: "sales", href: "/admin/sales", icon: ChartColumn, adminOnly: true },
      { key: "riders", href: "/admin/riders", icon: Bike },
      { key: "merchants", href: "/admin/stores", icon: Store },
    ],
  },
  {
    key: "catalog",
    entries: [
      { key: "tags", href: "/admin/tags", icon: Tags, adminOnly: true },
      { key: "promos", href: "/admin/promos", icon: TicketPercent, adminOnly: true },
    ],
  },
  { key: "coverage", entries: [{ key: "areas", href: "/admin/zones", icon: Map }] },
  { key: "finance", entries: [{ key: "payouts", href: "/admin/finance", icon: Wallet }] },
  {
    key: "people",
    entries: [{ key: "users", href: "/admin/staff", icon: Users, adminOnly: true }],
  },
  {
    key: "insight",
    entries: [{ key: "reports", href: "/admin/kpis", icon: FileText, adminOnly: true }],
  },
  {
    key: "tools",
    entries: [
      { key: "tickets", href: "/admin/tickets", icon: Star },
      { key: "settings", href: "/admin/settings", icon: Settings, adminOnly: true },
      { key: "invites", href: "/admin/invites", icon: Mail, adminOnly: true },
      { key: "system", href: "/admin/system", icon: ServerCog, adminOnly: true },
    ],
  },
];

/** The groups this person may open (empty groups are dropped). */
export function consoleNav(isAdmin: boolean): ConsoleNavGroup[] {
  return GROUPS.map((group) => ({
    ...group,
    entries: group.entries.filter((entry) => isAdmin || !entry.adminOnly),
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
