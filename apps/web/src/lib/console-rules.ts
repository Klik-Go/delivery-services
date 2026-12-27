import type { ConsolePermission } from "@klikgo/types";

/**
 * What a console route or page needs:
 * - a console permission ("orders.view"), which a custom console role may have switched off;
 * - "console": anyone who may open the console (the overview, global search);
 * - "full_admin": tools outside the permission matrix (settings, system, pilot invites).
 */
export type ConsoleRule = ConsolePermission | "console" | "full_admin";

/**
 * Every /api/admin route and method, with what it needs. The BFF checks this before the handler
 * runs (runRoute), so a custom console role is enforced everywhere in one place; the services
 * still check the base role. console-rules.test.ts fails when a route is missing from this list.
 */
export const API_RULES: Readonly<Record<string, ConsoleRule>> = {
  "GET /api/admin/board": "orders.view",
  "GET /api/admin/live": "orders.view",
  "GET /api/admin/overview": "console",
  "GET /api/admin/search": "console",

  // Orders and support tickets
  "GET /api/admin/console/orders": "orders.view",
  "GET /api/admin/console/orders/export": "orders.view",
  "POST /api/admin/orders": "orders.create",
  "GET /api/admin/orders/customer": "orders.create",
  "GET /api/admin/orders/[orderId]": "orders.view",
  "POST /api/admin/orders/[orderId]/assign": "orders.edit",
  "POST /api/admin/orders/[orderId]/notes": "orders.edit",
  "POST /api/admin/orders/[orderId]/refunds": "orders.edit",
  "POST /api/admin/orders/[orderId]/cancel": "orders.delete",
  "GET /api/admin/tickets": "orders.view",
  "POST /api/admin/tickets/[ticketId]/resolve": "orders.edit",
  // Support messages from the in-app Get help form (Phase 14.5)
  "GET /api/admin/support": "orders.view",
  "POST /api/admin/support/[messageId]/resolve": "orders.edit",
  "POST /api/admin/support/[messageId]/copy-again": "orders.edit",

  // Sales and ledger adjustments
  "GET /api/admin/console/sales": "sales.view",
  "GET /api/admin/console/sales/export": "sales.view",
  "GET /api/admin/sales/parties": "sales.view",
  "POST /api/admin/sales/adjustments": "sales.create",
  "POST /api/admin/sales/adjustments/[adjustmentId]/reverse": "sales.delete",

  // Riders and KYC
  "GET /api/admin/console/riders": "riders.view",
  "GET /api/admin/console/riders/export": "riders.view",
  "GET /api/admin/riders": "riders.view",
  "POST /api/admin/riders": "riders.create",
  "GET /api/admin/riders/[riderId]": "riders.view",
  "PATCH /api/admin/riders/[riderId]": "riders.edit",
  "POST /api/admin/riders/[riderId]/status": "riders.delete",
  "GET /api/admin/kyc/[documentId]": "riders.view",
  "POST /api/admin/kyc/[documentId]": "riders.edit",

  // Merchants and partner applications
  "GET /api/admin/console/merchants": "merchants.view",
  "GET /api/admin/console/merchants/export": "merchants.view",
  "GET /api/admin/stores": "merchants.view",
  "PATCH /api/admin/stores/[merchantId]": "merchants.edit",
  "POST /api/admin/stores/[merchantId]/commission": "merchants.edit",
  "POST /api/admin/stores/[merchantId]/status": "merchants.delete",
  "GET /api/admin/merchant-applications": "merchants.view",
  "POST /api/admin/merchant-applications": "merchants.create",
  "POST /api/admin/merchant-applications/[applicationId]/approve": "merchants.edit",
  "POST /api/admin/merchant-applications/[applicationId]/reject": "merchants.edit",

  // Product tags
  "GET /api/admin/console/tags": "tags.view",
  "POST /api/admin/console/tags": "tags.create",
  "GET /api/admin/console/tags/export": "tags.view",
  "PATCH /api/admin/console/tags/[tagId]": "tags.edit",
  "POST /api/admin/console/tags/[tagId]/archive": "tags.delete",
  "POST /api/admin/console/tags/[tagId]/restore": "tags.delete",

  // Promo codes
  "GET /api/admin/console/promos": "promos.view",
  "GET /api/admin/console/promos/export": "promos.view",
  "PATCH /api/admin/console/promos/[promoId]": "promos.edit",
  "GET /api/admin/console/promos/[promoId]/activity": "promos.view",
  "POST /api/admin/console/promos/[promoId]/pause": "promos.delete",
  "POST /api/admin/console/promos/[promoId]/resume": "promos.delete",
  "GET /api/admin/promos": "promos.view",
  "POST /api/admin/promos": "promos.create",
  "POST /api/admin/promos/[promoId]": "promos.delete",

  // Allowed areas, zones and fee rules
  "GET /api/admin/console/areas": "areas.view",
  "POST /api/admin/console/areas": "areas.create",
  "GET /api/admin/console/areas/export": "areas.view",
  "GET /api/admin/console/areas/map": "areas.view",
  "PATCH /api/admin/console/areas/[zoneId]": "areas.edit",
  "GET /api/admin/console/areas/[zoneId]/activity": "areas.view",
  "POST /api/admin/console/areas/[zoneId]/pause": "areas.delete",
  "POST /api/admin/console/areas/[zoneId]/resume": "areas.delete",
  "GET /api/admin/zones": "areas.view",
  "PATCH /api/admin/zones/[zoneId]": "areas.edit",
  "PUT /api/admin/zones/[zoneId]/area": "areas.edit",
  "PUT /api/admin/zones/[zoneId]/coordinator": "areas.edit",
  "POST /api/admin/zones/[zoneId]/fee-rules": "areas.edit",
  "PATCH /api/admin/fee-rules/[ruleId]": "areas.edit",

  // Payouts and finance
  "GET /api/admin/console/payouts": "payouts.view",
  "GET /api/admin/console/payouts/export": "payouts.view",
  "GET /api/admin/finance/payouts": "payouts.view",
  "GET /api/admin/finance/payouts/export": "payouts.view",
  "POST /api/admin/finance/payouts/[payoutId]/paid": "payouts.edit",
  "POST /api/admin/finance/payouts/[payoutId]/failed": "payouts.edit",
  "GET /api/admin/finance/cash": "payouts.view",
  "POST /api/admin/finance/cash": "payouts.edit",
  "GET /api/admin/finance/ledger/export": "payouts.view",
  "GET /api/admin/finance/report": "payouts.view",
  "GET /api/admin/finance/report/export": "payouts.view",
  "POST /api/admin/finance/settle": "payouts.create",

  // Users (staff accounts, invites)
  "GET /api/admin/console/users": "users.view",
  "POST /api/admin/console/users": "users.create",
  "GET /api/admin/console/users/export": "users.view",
  "PATCH /api/admin/console/users/[userId]": "users.edit",
  "GET /api/admin/console/users/[userId]/activity": "users.view",
  "POST /api/admin/console/users/[userId]/reset-two-step": "users.edit",
  "POST /api/admin/console/users/[userId]/disable": "users.delete",
  "POST /api/admin/console/users/[userId]/enable": "users.delete",
  "POST /api/admin/console/users/grants/[grantId]/remove": "users.delete",
  "POST /api/admin/console/users/[userId]/resend-invite": "users.create",
  "GET /api/admin/console/users/console-roles": "users.view",
  "GET /api/admin/staff": "users.view",
  "DELETE /api/admin/staff/[grantId]": "users.delete",
  "POST /api/admin/invites": "users.create",

  // Roles and permissions
  "GET /api/admin/console/roles": "roles.view",
  "POST /api/admin/console/roles": "roles.create",
  "GET /api/admin/console/roles/export": "roles.view",
  "PATCH /api/admin/console/roles/[roleId]": "roles.edit",
  "GET /api/admin/console/roles/[roleId]/activity": "roles.view",
  "POST /api/admin/console/roles/[roleId]/archive": "roles.delete",
  "POST /api/admin/console/roles/[roleId]/restore": "roles.delete",

  // Activity logs (read-only)
  "GET /api/admin/console/logs": "logs.view",
  "GET /api/admin/console/logs/export": "logs.view",

  // Reports (scheduled reports and Run now; the pilot KPIs page)
  "GET /api/admin/kpis": "reports.view",
  "GET /api/admin/console/reports": "reports.view",
  "POST /api/admin/console/reports": "reports.create",
  "GET /api/admin/console/reports/export": "reports.view",
  "GET /api/admin/console/reports/recipients": "reports.view",
  "POST /api/admin/console/reports/run": "reports.view",
  "GET /api/admin/console/reports/runs/[runId]/download": "reports.view",
  "PATCH /api/admin/console/reports/[scheduleId]": "reports.edit",
  "GET /api/admin/console/reports/[scheduleId]/runs": "reports.view",
  "POST /api/admin/console/reports/[scheduleId]/stop": "reports.delete",
  "POST /api/admin/console/reports/[scheduleId]/restore": "reports.delete",

  // Tools outside the permission matrix
  "GET /api/admin/settings/flags": "full_admin",
  "PUT /api/admin/settings/flags/[key]": "full_admin",
  // Points totals next to the points settings (Phase 14.10)
  "GET /api/admin/settings/points": "full_admin",
  "GET /api/admin/system": "full_admin",
  "GET /api/admin/pilot-invites": "full_admin",
  "POST /api/admin/pilot-invites": "full_admin",
  "POST /api/admin/pilot-invites/waitlist": "full_admin",
  // Beta testers: the numbers that may use the test code while SMS is off (Phase 14.11)
  "GET /api/admin/beta-testers": "full_admin",
  "POST /api/admin/beta-testers": "full_admin",
  "DELETE /api/admin/beta-testers/[testerId]": "full_admin",
  "PUT /api/admin/beta-testers/switch": "full_admin",
};

/**
 * Console pages by path prefix (the longest match wins). The console nav and OpsPage read this,
 * so a section someone may not open is neither listed nor rendered.
 */
export const PAGE_RULES: ReadonlyArray<readonly [prefix: string, rule: ConsoleRule]> = [
  ["/admin", "console"],
  ["/admin/orders", "orders.view"],
  ["/admin/tickets", "orders.view"],
  ["/admin/support", "orders.view"],
  ["/admin/sales", "sales.view"],
  ["/admin/riders", "riders.view"],
  ["/admin/stores", "merchants.view"],
  ["/admin/merchants", "merchants.view"],
  ["/admin/tags", "tags.view"],
  ["/admin/promos", "promos.view"],
  ["/admin/zones", "areas.view"],
  ["/admin/finance", "payouts.view"],
  ["/admin/users", "users.view"],
  ["/admin/staff", "users.view"],
  ["/admin/roles", "roles.view"],
  ["/admin/logs", "logs.view"],
  ["/admin/kpis", "reports.view"],
  ["/admin/reports", "reports.view"],
  ["/admin/invites", "full_admin"],
  ["/admin/beta-testers", "full_admin"],
  ["/admin/settings", "full_admin"],
  ["/admin/system", "full_admin"],
];

interface CompiledRule {
  readonly method: string;
  readonly segments: readonly string[];
  readonly literals: number;
  readonly rule: ConsoleRule;
}

const COMPILED: readonly CompiledRule[] = Object.entries(API_RULES)
  .map(([key, rule]) => {
    const [method = "", path = ""] = key.split(" ");
    const segments = path.split("/").filter(Boolean);
    return {
      method,
      segments,
      literals: segments.filter((segment) => !segment.startsWith("[")).length,
      rule,
    };
  })
  // A literal segment ("/orders/customer") wins over a dynamic one ("/orders/[orderId]").
  .sort((a, b) => b.literals - a.literals);

/** What an /api/admin request needs, or undefined when the route is not listed (refused). */
export function apiRuleFor(method: string, pathname: string): ConsoleRule | undefined {
  const verb = method.toUpperCase() === "HEAD" ? "GET" : method.toUpperCase();
  const parts = pathname.split("/").filter(Boolean);
  const match = COMPILED.find(
    (candidate) =>
      candidate.method === verb &&
      candidate.segments.length === parts.length &&
      candidate.segments.every(
        (segment, index) => segment.startsWith("[") || segment === parts[index],
      ),
  );
  return match?.rule;
}

/** What a console page needs (by the longest matching prefix); undefined outside /admin. */
export function pageRuleFor(pathname: string): ConsoleRule | undefined {
  let best: readonly [string, ConsoleRule] | undefined;
  for (const entry of PAGE_RULES) {
    const [prefix] = entry;
    const matches = pathname === prefix || pathname.startsWith(`${prefix}/`);
    if (matches && (!best || prefix.length > best[0].length)) best = entry;
  }
  return best?.[1];
}

/** What this viewer may do in the console, as the client sees it (from the server). */
export interface ConsoleAccessView {
  /** A full admin: every permission and the tools outside the matrix. */
  readonly fullAdmin: boolean;
  readonly permissions: readonly ConsolePermission[];
}

/** True when the viewer meets a rule (anyone who sees the console meets "console"). */
export function allows(access: ConsoleAccessView, rule: ConsoleRule): boolean {
  if (rule === "console") return true;
  if (rule === "full_admin") return access.fullAdmin;
  return access.permissions.includes(rule);
}
