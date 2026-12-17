import type { AppRole, ConsolePermission } from "@klikgo/types";

/** A custom console role narrowing an admin or coordinator grant (Phase 14.2d). */
export interface ConsoleRoleGrant {
  readonly id: string;
  readonly name: string;
  /** The console permissions the person keeps; never more than the base role's. */
  readonly permissions: readonly ConsolePermission[];
}

/** A role the user holds, with the merchant or zone it is scoped to. */
export interface RoleGrant {
  readonly role: AppRole;
  readonly merchantId: string | null;
  readonly zoneId: string | null;
  /** Present when a custom console role narrows this admin or coordinator grant. */
  readonly consoleRole?: ConsoleRoleGrant;
}

/** Supabase Auth assurance level: aal2 means the second factor (TOTP) was verified this session. */
export type AssuranceLevel = "aal1" | "aal2";

/**
 * The signed-in person as the server sees them. Roles are always read from the database
 * (user_roles), never from the browser or JWT claims.
 */
export interface SessionUser {
  readonly id: string;
  readonly phone: string | null;
  readonly email: string | null;
  readonly roles: readonly RoleGrant[];
  readonly aal: AssuranceLevel;
}

/** Roles that work in staff surfaces and therefore must use TOTP (docs/BUILD_PLAN.md §5). */
export const STAFF_ROLES: readonly AppRole[] = [
  "merchant_owner",
  "merchant_staff",
  "coordinator",
  "admin",
];
