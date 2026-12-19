import type {
  AppRole,
  ConsoleModule,
  ConsolePermission,
  ConsoleRoleBase,
  ConsoleRoleCreateInput,
  ConsoleRoleScope,
  ConsoleRolesQuery,
  ConsoleRoleTab,
  ConsoleRoleUpdateInput,
} from "@klikgo/types";
import { CONSOLE_MODULES, CONSOLE_ROLE_TABS } from "@klikgo/types";
import { BUILT_IN_CONSOLE_PERMISSIONS, canHandOut } from "../auth/console-permissions";
import type { SessionUser } from "../auth/session-user";
import type { CsvFile } from "../finance/payout-service";
import type { ConsoleAccess } from "../ops/console-access";
import type { Clock } from "../ports/clock";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
  type AppError,
} from "../shared/errors";
import { err, ok, type Result } from "../shared/result";
import { ACTIVITY_LIMIT, type ActivityEntry, type IEntityActivity } from "./catalog";
import { rolesCsv } from "./exports";
import { auditedExport, pageWindow, type RecordPage } from "./records";

/** The built-in roles the Roles screen lists (customers are not console users). */
export const BUILT_IN_ROLES = [
  "admin",
  "coordinator",
  "merchant_owner",
  "merchant_staff",
  "rider",
] as const satisfies readonly AppRole[];
export type BuiltInRole = (typeof BUILT_IN_ROLES)[number];

/** English names of the built-in roles (search and CSV; the screen translates them). */
export const BUILT_IN_ROLE_NAMES: Readonly<Record<BuiltInRole, string>> = {
  admin: "Admin",
  coordinator: "Area coordinator",
  merchant_owner: "Merchant owner",
  merchant_staff: "Merchant staff",
  rider: "Rider",
};

const BUILT_IN_SCOPES: Readonly<Record<BuiltInRole, ConsoleRoleScope>> = {
  admin: "all_areas",
  coordinator: "one_area",
  merchant_owner: "own_store",
  merchant_staff: "own_store",
  rider: "own_deliveries",
};

/** One row of the Roles screen: a built-in role, a module's ready-made role or a custom role. */
export interface ConsoleRoleRow {
  /** The console role's id, or the built-in role's key ("admin"). */
  readonly id: string;
  /** Set for a built-in role (read-only; the code and RLS define it). */
  readonly builtIn: BuiltInRole | null;
  /** Set for a module's ready-made role ("Riders admin"; read-only, can be given to people). */
  readonly module: ConsoleModule | null;
  readonly name: string;
  readonly description: string | null;
  readonly baseRole: AppRole;
  readonly scope: ConsoleRoleScope;
  readonly permissions: readonly ConsolePermission[];
  /** People who hold it (active accounts). */
  readonly users: number;
  readonly archivedAt: Date | null;
  readonly updatedAt: Date | null;
}

export interface ConsoleRoleStats {
  /** Roles in use: the built-in ones and custom roles not archived. */
  readonly total: number;
  readonly custom: number;
  /** People who can open the console (admins and coordinators). */
  readonly consoleUsers: number;
  /** Roles in use that can delete (cancel, suspend, archive…) something. */
  readonly withDelete: number;
  readonly lastChange: { readonly at: Date; readonly by: string | null } | null;
}

/** A console role as stored: a custom role, or a module's ready-made role (`module` set). */
export interface CustomRoleRecord {
  readonly id: string;
  /** The module of a ready-made role (read-only); null for a custom role. */
  readonly module: ConsoleModule | null;
  readonly name: string;
  readonly description: string | null;
  readonly baseRole: ConsoleRoleBase;
  readonly permissions: readonly ConsolePermission[];
  readonly users: number;
  readonly archivedAt: Date | null;
  readonly updatedAt: Date;
}

export interface CustomRoleFields {
  readonly name: string;
  readonly description: string | null;
  readonly baseRole: ConsoleRoleBase;
  readonly permissions: readonly ConsolePermission[];
}

export type CustomRolePatch = {
  readonly name?: string | undefined;
  readonly description?: string | null | undefined;
  readonly permissions?: readonly ConsolePermission[] | undefined;
};

export interface IConsoleRolesQuery {
  /** Every console role, ready-made and custom (archived ones too), with its active holders. */
  customRoles(): Promise<CustomRoleRecord[]>;
  role(roleId: string): Promise<CustomRoleRecord | null>;
  /** Active people holding each built-in role in full (no custom console role). */
  builtInHolders(): Promise<Readonly<Record<BuiltInRole, number>>>;
  /** Active people with an admin or coordinator grant. */
  consoleUsers(): Promise<number>;
  /** The latest role change in the activity log. */
  lastChange(): Promise<{ readonly at: Date; readonly by: string | null } | null>;
  /** Null when another role already has the name. */
  create(fields: CustomRoleFields, createdBy: string): Promise<string | null>;
  update(roleId: string, patch: CustomRolePatch): Promise<"ok" | "missing" | "name_taken">;
  setArchived(roleId: string, archived: boolean): Promise<boolean>;
}

export type ConsoleRolesPage = RecordPage<ConsoleRoleRow, ConsoleRoleTab, ConsoleRoleStats>;

/** A console role the Users screen offers for an admin or coordinator grant. */
export interface AssignableRole {
  readonly id: string;
  readonly name: string;
  readonly baseRole: ConsoleRoleBase;
  /** Set for a module's ready-made role. */
  readonly module: ConsoleModule | null;
}

const nameTaken = (): ConflictError =>
  new ConflictError("Another role already has this name. Pick another.");

const readyMade = (): ConflictError =>
  new ConflictError("Ready-made roles can't be changed. Add a custom role instead.");

/** True when the role can delete (cancel, suspend, archive, pause…) something. */
const canDelete = (permissions: readonly ConsolePermission[]): boolean =>
  permissions.some((permission) => permission.endsWith(".delete"));

/**
 * The console's Roles and permissions screen (admins). Built-in roles are read-only: the code and
 * the database's row-level security define them. Each module also has a ready-made role ("Riders
 * admin", Phase 14.7): every operation of that module on top of the admin role, read-only, given
 * to people like a custom role. A custom role is built on the admin role (all areas) or the
 * coordinator role (the person's zone) and keeps only some of its base role's console
 * permissions, so it can never grant more. Someone narrowed by a console role (a "Roles admin")
 * can only put permissions they hold themselves into a role. Custom roles are archived, never
 * deleted, and only once nobody holds them; every change needs a reason for the activity log.
 */
export class ConsoleRolesService {
  constructor(
    private readonly deps: {
      readonly access: ConsoleAccess;
      readonly query: IConsoleRolesQuery;
      readonly activity: IEntityActivity;
      readonly clock: Clock;
    },
  ) {}

  async list(
    user: SessionUser | null,
    input: ConsoleRolesQuery,
  ): Promise<Result<ConsoleRolesPage, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const [all, consoleUsers, lastChange] = await Promise.all([
      this.allRows(),
      this.deps.query.consoleUsers(),
      this.deps.query.lastChange(),
    ]);
    const filtered = all.filter((row) => matches(row, input.q, input.scope));
    const counts = Object.fromEntries(
      CONSOLE_ROLE_TABS.map((tab) => [tab, filtered.filter((row) => inTab(row, tab)).length]),
    ) as Record<ConsoleRoleTab, number>;
    const inUse = all.filter((row) => !row.archivedAt);
    const tabRows = filtered.filter((row) => inTab(row, input.tab));
    const window = pageWindow(input.page);
    return ok({
      rows: tabRows.slice(window.offset, window.offset + window.limit),
      total: tabRows.length,
      page: input.page,
      pageSize: window.limit,
      counts,
      stats: {
        total: inUse.length,
        custom: inUse.filter((row) => !row.builtIn && !row.module).length,
        consoleUsers,
        withDelete: inUse.filter((row) => canDelete(row.permissions)).length,
        lastChange,
      },
    });
  }

  async create(
    user: SessionUser | null,
    input: ConsoleRoleCreateInput,
  ): Promise<Result<{ readonly roleId: string }, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const extra = beyondBase(input.baseRole, input.permissions);
    if (extra) return err(extra);
    if (!canHandOut(admin.value, input.permissions)) return err(beyondOwn());
    const roleId = await this.deps.query.create(
      {
        name: input.name,
        description: input.description ?? null,
        baseRole: input.baseRole,
        permissions: input.permissions,
      },
      admin.value.id,
    );
    if (!roleId) return err(nameTaken());
    await this.deps.access.record(
      admin.value,
      "role.create",
      { type: "console_roles", id: roleId },
      { baseRole: input.baseRole, permissions: input.permissions.length },
    );
    return ok({ roleId });
  }

  async update(
    user: SessionUser | null,
    roleId: string,
    input: ConsoleRoleUpdateInput,
  ): Promise<Result<{ readonly roleId: string }, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const role = await this.deps.query.role(roleId);
    if (!role) return err(new NotFoundError("Role", roleId));
    if (role.module) return err(readyMade());
    if (holds(admin.value, roleId)) return err(ownRole());
    if (input.permissions) {
      const extra = beyondBase(role.baseRole, input.permissions);
      if (extra) return err(extra);
      // Changing what a role opens is handing that access out (or taking it away).
      const before = canHandOut(admin.value, role.permissions);
      if (!before || !canHandOut(admin.value, input.permissions)) return err(beyondOwn());
    }
    const patch: CustomRolePatch = {
      name: input.name,
      description: input.description === undefined ? undefined : input.description || null,
      permissions: input.permissions,
    };
    const saved = await this.deps.query.update(roleId, patch);
    if (saved === "missing") return err(new NotFoundError("Role", roleId));
    if (saved === "name_taken") return err(nameTaken());
    const added = input.permissions?.filter((p) => !role.permissions.includes(p)) ?? [];
    const removed = input.permissions
      ? role.permissions.filter((p) => !input.permissions?.includes(p))
      : [];
    await this.deps.access.record(
      admin.value,
      "role.update",
      { type: "console_roles", id: roleId },
      {
        reason: input.reason,
        fields: Object.entries(patch)
          .filter(([, value]) => value !== undefined)
          .map(([key]) => key)
          .join(","),
        ...(added.length > 0 ? { added: added.join(",") } : {}),
        ...(removed.length > 0 ? { removed: removed.join(",") } : {}),
      },
    );
    return ok({ roleId });
  }

  /** Retires a custom role nobody holds; it stays in the activity log and can be restored. */
  archive(
    user: SessionUser | null,
    roleId: string,
    reason: string,
  ): Promise<Result<{ readonly roleId: string }, AppError>> {
    return this.setArchived(user, roleId, reason, true);
  }

  restore(
    user: SessionUser | null,
    roleId: string,
    reason: string,
  ): Promise<Result<{ readonly roleId: string }, AppError>> {
    return this.setArchived(user, roleId, reason, false);
  }

  async activity(
    user: SessionUser | null,
    roleId: string,
  ): Promise<Result<ActivityEntry[], AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    if (!(await this.deps.query.role(roleId))) return err(new NotFoundError("Role", roleId));
    return ok(await this.deps.activity.recent("console_roles", roleId, ACTIVITY_LIMIT));
  }

  /** Console roles people can be given (not archived), ready-made ones first, for the Users screen. */
  async assignable(user: SessionUser | null): Promise<Result<AssignableRole[], AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const roles = await this.deps.query.customRoles();
    return ok(
      sortRoles(roles)
        .filter((role) => !role.archivedAt)
        .map((role) => ({
          id: role.id,
          name: role.name,
          baseRole: role.baseRole,
          module: role.module,
        })),
    );
  }

  async exportCsv(
    user: SessionUser | null,
    input: Omit<ConsoleRolesQuery, "page">,
  ): Promise<Result<CsvFile, AppError>> {
    const admin = this.deps.access.platform(user);
    const rows: Result<ConsoleRoleRow[], AppError> = admin.ok
      ? ok(
          (await this.allRows()).filter(
            (row) => matches(row, input.q, input.scope) && inTab(row, input.tab),
          ),
        )
      : admin;
    return auditedExport(this.deps.access, user, "console_roles", input.tab, rows, (all) =>
      rolesCsv(all, this.deps.clock.now()),
    );
  }

  private async allRows(): Promise<ConsoleRoleRow[]> {
    const [custom, holders] = await Promise.all([
      this.deps.query.customRoles(),
      this.deps.query.builtInHolders(),
    ]);
    const builtIn = BUILT_IN_ROLES.map((role): ConsoleRoleRow => ({
      id: role,
      builtIn: role,
      module: null,
      name: BUILT_IN_ROLE_NAMES[role],
      description: null,
      baseRole: role,
      scope: BUILT_IN_SCOPES[role],
      permissions: BUILT_IN_CONSOLE_PERMISSIONS[role],
      users: holders[role],
      archivedAt: null,
      updatedAt: null,
    }));
    const consoleRows = sortRoles(custom).map((role): ConsoleRoleRow => ({
      id: role.id,
      builtIn: null,
      module: role.module,
      name: role.name,
      description: role.description,
      baseRole: role.baseRole,
      scope: BUILT_IN_SCOPES[role.baseRole],
      permissions: role.permissions,
      users: role.users,
      archivedAt: role.archivedAt,
      // A ready-made role never changes after the migration that made it.
      updatedAt: role.module ? null : role.updatedAt,
    }));
    return [...builtIn, ...consoleRows];
  }

  private async setArchived(
    user: SessionUser | null,
    roleId: string,
    reason: string,
    archived: boolean,
  ): Promise<Result<{ readonly roleId: string }, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const role = await this.deps.query.role(roleId);
    if (!role) return err(new NotFoundError("Role", roleId));
    if (role.module) return err(readyMade());
    if ((role.archivedAt !== null) === archived) {
      return err(
        new ConflictError(
          archived ? "This role is already archived." : "This role is not archived.",
        ),
      );
    }
    if (archived && role.users > 0) {
      return err(
        new ConflictError(
          role.users === 1
            ? "1 person has this role. Give them another role first."
            : `${role.users} people have this role. Give them another role first.`,
        ),
      );
    }
    await this.deps.query.setArchived(roleId, archived);
    await this.deps.access.record(
      admin.value,
      archived ? "role.archive" : "role.restore",
      { type: "console_roles", id: roleId },
      { reason },
    );
    return ok({ roleId });
  }
}

/** True when this person's own grants use the role (they would be editing their own access). */
function holds(user: SessionUser, roleId: string): boolean {
  return user.roles.some((grant) => grant.consoleRole?.id === roleId);
}

const ownRole = (): ConflictError =>
  new ConflictError("You have this role yourself. Ask another admin to change it.");

/** A role someone narrowed by a console role tried to fill with permissions they don't hold. */
const beyondOwn = (): ForbiddenError =>
  new ForbiddenError("Your role can only give permissions it has itself. Ask a full admin.");

/** Ready-made roles in module order, then custom roles by name. */
function sortRoles(roles: readonly CustomRoleRecord[]): CustomRoleRecord[] {
  const rank = (role: CustomRoleRecord): number =>
    role.module ? CONSOLE_MODULES.indexOf(role.module) : CONSOLE_MODULES.length;
  return [...roles].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

/** A validation error naming the permissions the base role does not have, or null. */
function beyondBase(
  base: ConsoleRoleBase,
  permissions: readonly ConsolePermission[],
): ValidationError | null {
  const allowed = BUILT_IN_CONSOLE_PERMISSIONS[base];
  const extra = permissions.filter((permission) => !allowed.includes(permission));
  if (extra.length === 0) return null;
  const message =
    base === "coordinator"
      ? `A role for one area can't include: ${extra.join(", ")}.`
      : `Unknown permissions: ${extra.join(", ")}.`;
  return new ValidationError(message, [{ path: "permissions", message }]);
}

function matches(
  row: ConsoleRoleRow,
  q: string | undefined,
  scope: ConsoleRoleScope | undefined,
): boolean {
  if (scope && row.scope !== scope) return false;
  if (!q) return true;
  const needle = q.toLowerCase();
  return (
    row.name.toLowerCase().includes(needle) ||
    (row.description?.toLowerCase().includes(needle) ?? false) ||
    row.permissions.some((permission) => permission.includes(needle))
  );
}

function inTab(row: ConsoleRoleRow, tab: ConsoleRoleTab): boolean {
  switch (tab) {
    case "all":
      return row.archivedAt === null;
    case "built_in":
      return row.builtIn !== null || row.module !== null;
    case "custom":
      return row.builtIn === null && row.module === null && row.archivedAt === null;
    case "archived":
      return row.archivedAt !== null;
  }
}
