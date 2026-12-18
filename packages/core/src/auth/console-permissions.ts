import {
  CONSOLE_PERMISSIONS,
  type AppRole,
  type ConsoleModule,
  type ConsoleOperation,
  type ConsolePermission,
} from "@klikgo/types";
import type { SessionUser } from "./session-user";

const all = (module: ConsoleModule): ConsolePermission[] =>
  (["view", "create", "edit", "delete"] as const).map((op): ConsolePermission => `${module}.${op}`);

/**
 * What each built-in role may do in the admin console. This mirrors the services' own checks
 * (ConsoleAccess.platform / scope / inZone): admins run everything; a coordinator runs orders and
 * riders in their zone, looks at its stores and area, and records the cash its riders hand in (the
 * Payouts page's cash count). Merchant and rider roles work in their own apps and have no console
 * access.
 */
export const BUILT_IN_CONSOLE_PERMISSIONS: Readonly<Record<AppRole, readonly ConsolePermission[]>> =
  {
    admin: CONSOLE_PERMISSIONS,
    coordinator: [
      ...all("orders"),
      ...all("riders"),
      "merchants.view",
      "areas.view",
      "payouts.view",
      "payouts.edit",
    ],
    merchant_owner: [],
    merchant_staff: [],
    rider: [],
    customer: [],
  };

/** True for the roles a custom console role can narrow. */
export function isConsoleRoleBase(role: AppRole): role is "admin" | "coordinator" {
  return role === "admin" || role === "coordinator";
}

/**
 * The console permissions this person holds: for each admin or coordinator grant, the built-in
 * role's permissions, or (with a custom console role) only those the custom role keeps. A custom
 * role can never add a permission its base role lacks.
 */
export function consolePermissionsOf(user: SessionUser): ReadonlySet<ConsolePermission> {
  const granted = new Set<ConsolePermission>();
  for (const grant of user.roles) {
    if (!isConsoleRoleBase(grant.role)) continue;
    const builtIn = BUILT_IN_CONSOLE_PERMISSIONS[grant.role];
    const kept = grant.consoleRole
      ? builtIn.filter((permission) => grant.consoleRole?.permissions.includes(permission))
      : builtIn;
    for (const permission of kept) granted.add(permission);
  }
  return granted;
}

/** True when this person holds the built-in admin role without a custom console role. */
export function isFullAdmin(user: SessionUser): boolean {
  return user.roles.some((grant) => grant.role === "admin" && grant.consoleRole === undefined);
}

/** "orders.view" from its parts. */
export function permission(module: ConsoleModule, op: ConsoleOperation): ConsolePermission {
  return `${module}.${op}`;
}

/** What a grant opens in the console: "full" for the admin role in full, otherwise its permissions. */
export type ConsoleReach = "full" | readonly ConsolePermission[];

/**
 * The reach of one grant: the admin role in full is "full" (every permission and the platform
 * tools); a coordinator in full has the coordinator's permissions; a console role keeps only what
 * its base role has; merchant, rider and customer grants reach nothing in the console.
 * `consoleRolePermissions` is null when the grant has no console role.
 */
export function grantReach(
  role: AppRole,
  consoleRolePermissions: readonly ConsolePermission[] | null,
): ConsoleReach {
  if (!isConsoleRoleBase(role)) return [];
  const builtIn = BUILT_IN_CONSOLE_PERMISSIONS[role];
  if (consoleRolePermissions === null) return role === "admin" ? "full" : builtIn;
  return builtIn.filter((permission) => consoleRolePermissions.includes(permission));
}

/**
 * True when this person may give, change or take away access of this reach. A full admin may;
 * anyone narrowed by a console role (a "Users admin", say) only within their own console
 * permissions, so nobody can hand out, or take from someone else, more than they hold.
 */
export function canHandOut(user: SessionUser, reach: ConsoleReach): boolean {
  if (isFullAdmin(user)) return true;
  if (reach === "full") return false;
  const mine = consolePermissionsOf(user);
  return reach.every((permission) => mine.has(permission));
}
