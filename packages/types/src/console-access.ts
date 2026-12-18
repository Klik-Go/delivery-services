import { z } from "zod";
import { INVITABLE_ROLES } from "./auth";
import { ConsoleReasonSchema } from "./console-catalog";
import {
  optionalEnum,
  OptionalIdSchema,
  RecordPageSchema,
  RecordSearchSchema,
} from "./console-records";
import type { AppRole } from "./domain";
import { OpsReasonSchema } from "./ops";

/*
 * Admin console, Phase 14.2d: Users, Roles and permissions, Activity logs. A custom console role
 * narrows an admin or coordinator grant to some modules; it never adds rights to its base role.
 */

// ---------------------------------------------------------------------------
// Console permissions (module × operation)
// ---------------------------------------------------------------------------

/** The console's modules, in canvas order (the rows of the permission matrix). */
export const CONSOLE_MODULES = [
  "orders",
  "sales",
  "riders",
  "merchants",
  "tags",
  "promos",
  "areas",
  "payouts",
  "users",
  "roles",
  "reports",
  "logs",
] as const;
export type ConsoleModule = (typeof CONSOLE_MODULES)[number];

/** What a permission lets someone do in a module (the matrix columns). */
export const CONSOLE_OPERATIONS = ["view", "create", "edit", "delete"] as const;
export type ConsoleOperation = (typeof CONSOLE_OPERATIONS)[number];

/** Operations each module has; activity logs can only be read. */
export function operationsOf(module: ConsoleModule): readonly ConsoleOperation[] {
  return module === "logs" ? ["view"] : CONSOLE_OPERATIONS;
}

/** "orders.view", "promos.delete"… */
export type ConsolePermission = `${ConsoleModule}.${ConsoleOperation}`;

/**
 * Every console permission, in module order. Mirrors private.console_permissions() in
 * supabase/migrations/20261218100000_console_roles.sql (a DB test checks they match).
 */
export const CONSOLE_PERMISSIONS: readonly ConsolePermission[] = CONSOLE_MODULES.flatMap((module) =>
  operationsOf(module).map((op): ConsolePermission => `${module}.${op}`),
);

export const ConsolePermissionSchema = z.custom<ConsolePermission>(
  (value) =>
    typeof value === "string" && (CONSOLE_PERMISSIONS as readonly string[]).includes(value),
  "Unknown permission.",
);

/** Every permission of one module, in matrix order ("riders" → riders.view … riders.delete). */
export function modulePermissions(module: ConsoleModule): ConsolePermission[] {
  return operationsOf(module).map((op): ConsolePermission => `${module}.${op}`);
}

/**
 * Phase 14.7: the ready-made role of each module, built on the admin role with every operation of
 * that module and nothing else. They are console_roles rows (column `module`) seeded by
 * supabase/migrations/20261219100000_module_roles.sql with these names (a DB test checks), and
 * they can't be edited or archived.
 */
export const MODULE_ROLE_NAMES: Readonly<Record<ConsoleModule, string>> = {
  orders: "Orders admin",
  sales: "Sales admin",
  riders: "Riders admin",
  merchants: "Merchants admin",
  tags: "Product tags admin",
  promos: "Promo codes admin",
  areas: "Allowed areas admin",
  payouts: "Payouts admin",
  users: "Users admin",
  roles: "Roles admin",
  reports: "Reports admin",
  logs: "Activity logs admin",
};

/** The roles a custom console role can be built on: all areas (admin) or one area (coordinator). */
export const CONSOLE_ROLE_BASES = ["admin", "coordinator"] as const;
export type ConsoleRoleBase = (typeof CONSOLE_ROLE_BASES)[number];

// ---------------------------------------------------------------------------
// Roles and permissions
// ---------------------------------------------------------------------------

export const CONSOLE_ROLE_TABS = ["all", "built_in", "custom", "archived"] as const;
export type ConsoleRoleTab = (typeof CONSOLE_ROLE_TABS)[number];

/** Where a role works: every area, one area, the person's own store, their own deliveries. */
export const CONSOLE_ROLE_SCOPES = [
  "all_areas",
  "one_area",
  "own_store",
  "own_deliveries",
] as const;
export type ConsoleRoleScope = (typeof CONSOLE_ROLE_SCOPES)[number];

/** GET /api/admin/console/roles */
export const ConsoleRolesQuerySchema = z.object({
  tab: z.enum(CONSOLE_ROLE_TABS).default("all"),
  q: RecordSearchSchema,
  scope: optionalEnum(CONSOLE_ROLE_SCOPES),
  page: RecordPageSchema,
});
export type ConsoleRolesQuery = z.infer<typeof ConsoleRolesQuerySchema>;

const RoleNameSchema = z.string().trim().min(2, "Name the role.").max(40);
const PermissionListSchema = z
  .array(ConsolePermissionSchema)
  .max(CONSOLE_PERMISSIONS.length)
  .transform((list) => [...new Set(list)]);

/** POST /api/admin/console/roles */
export const ConsoleRoleCreateSchema = z.object({
  name: RoleNameSchema,
  baseRole: z.enum(CONSOLE_ROLE_BASES),
  description: z
    .string()
    .trim()
    .max(200)
    .optional()
    .transform((value) => (value ? value : undefined)),
  permissions: PermissionListSchema.refine(
    (list) => list.length > 0,
    "Turn on at least one permission.",
  ),
});
export type ConsoleRoleCreateInput = z.infer<typeof ConsoleRoleCreateSchema>;

/** PATCH /api/admin/console/roles/:id — the base role is fixed once people may hold the role. */
export const ConsoleRoleUpdateSchema = z
  .object({
    name: RoleNameSchema.optional(),
    /** Empty clears it. */
    description: z.string().trim().max(200).nullable().optional(),
    permissions: PermissionListSchema.refine(
      (list) => list.length > 0,
      "Turn on at least one permission.",
    ).optional(),
    reason: OpsReasonSchema,
  })
  .refine(
    (patch) =>
      patch.name !== undefined ||
      patch.description !== undefined ||
      patch.permissions !== undefined,
    "Nothing to change.",
  );
export type ConsoleRoleUpdateInput = z.infer<typeof ConsoleRoleUpdateSchema>;

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

export const CONSOLE_USER_TABS = [
  "all",
  "admins",
  "merchant_staff",
  "riders",
  "invited",
  "disabled",
] as const;
export type ConsoleUserTab = (typeof CONSOLE_USER_TABS)[number];

/** Account states on the Users list. */
export const CONSOLE_USER_STATUSES = ["active", "invited", "disabled"] as const;
export type ConsoleUserStatus = (typeof CONSOLE_USER_STATUSES)[number];

/** Roles shown on the Users list (customers are not console users). */
export const CONSOLE_USER_ROLES = [
  "admin",
  "coordinator",
  "merchant_owner",
  "merchant_staff",
  "rider",
] as const satisfies readonly AppRole[];
export type ConsoleUserRole = (typeof CONSOLE_USER_ROLES)[number];

/** GET /api/admin/console/users */
export const ConsoleUsersQuerySchema = z.object({
  tab: z.enum(CONSOLE_USER_TABS).default("all"),
  q: RecordSearchSchema,
  role: optionalEnum(CONSOLE_USER_ROLES),
  twoStep: optionalEnum(["on", "off"] as const),
  page: RecordPageSchema,
});
export type ConsoleUsersQuery = z.infer<typeof ConsoleUsersQuerySchema>;

/** POST /api/admin/console/users — invite someone to a staff role (riders sign up themselves). */
export const ConsoleUserInviteSchema = z.object({
  fullName: z.string().trim().min(2, "Enter their name.").max(120),
  email: z.email("Enter a valid email address.").max(254),
  role: z.enum(INVITABLE_ROLES),
  merchantId: OptionalIdSchema,
  zoneId: OptionalIdSchema,
  /** A custom console role for an admin or coordinator; empty = the full built-in role. */
  consoleRoleId: OptionalIdSchema,
});
export type ConsoleUserInviteInput = z.infer<typeof ConsoleUserInviteSchema>;

/** PATCH /api/admin/console/users/:id — the name, and which console role each grant uses. */
export const ConsoleUserUpdateSchema = z
  .object({
    fullName: z.string().trim().min(2, "Enter their name.").max(120).optional(),
    /** Grant id → custom console role id, or null for the full built-in role. */
    consoleRoles: z.record(z.uuid(), z.uuid().nullable()).optional(),
    reason: OpsReasonSchema,
  })
  .refine(
    (patch) =>
      patch.fullName !== undefined ||
      (patch.consoleRoles !== undefined && Object.keys(patch.consoleRoles).length > 0),
    "Nothing to change.",
  );
export type ConsoleUserUpdateInput = z.infer<typeof ConsoleUserUpdateSchema>;

/** Disable, enable, remove a role, reset two-step sign-in, revoke an invite: each needs a reason. */
export const ConsoleUserReasonSchema = ConsoleReasonSchema;

// ---------------------------------------------------------------------------
// Activity logs
// ---------------------------------------------------------------------------

export const CONSOLE_LOG_TABS = ["all", "changes", "sign_ins", "warnings", "critical"] as const;
export type ConsoleLogTab = (typeof CONSOLE_LOG_TABS)[number];

/** How serious a log entry is (worked out from its action). */
export const LOG_LEVELS = ["info", "warning", "critical"] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export const CONSOLE_LOG_RANGES = ["today", "7d", "30d", "custom"] as const;
export type ConsoleLogRange = (typeof CONSOLE_LOG_RANGES)[number];

const DaySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-17.")
  .optional()
  .or(z.literal("").transform(() => undefined));

/** GET /api/admin/console/logs — dates are Manila days; a custom range needs at least one end. */
export const ConsoleLogsQuerySchema = z
  .object({
    tab: z.enum(CONSOLE_LOG_TABS).default("all"),
    q: RecordSearchSchema,
    /** A person's id, or "system" for changes no person made. */
    actor: z
      .union([z.uuid(), z.literal("system"), z.literal("")])
      .optional()
      .transform((value) => (value ? value : undefined)),
    range: z.enum(CONSOLE_LOG_RANGES).default("today"),
    from: DaySchema,
    to: DaySchema,
    page: RecordPageSchema,
  })
  .refine(
    (query) => query.range !== "custom" || query.from !== undefined || query.to !== undefined,
    { message: "Choose a start or end date.", path: ["from"] },
  )
  .refine((query) => query.from === undefined || query.to === undefined || query.from <= query.to, {
    message: "The start date is after the end date.",
    path: ["to"],
  });
export type ConsoleLogsQuery = z.infer<typeof ConsoleLogsQuerySchema>;
