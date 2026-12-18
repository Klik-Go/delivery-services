import type {
  BuiltInRole,
  CustomRoleFields,
  CustomRolePatch,
  CustomRoleRecord,
  IConsoleRolesQuery,
} from "@klikgo/core";
import { Prisma, type PrismaClient } from "@klikgo/db";
import {
  CONSOLE_MODULES,
  CONSOLE_PERMISSIONS,
  type ConsoleModule,
  type ConsolePermission,
  type ConsoleRoleBase,
} from "@klikgo/types";
import { num } from "./console-sql";

const KNOWN = new Set<string>(CONSOLE_PERMISSIONS);
const known = (values: readonly string[]): ConsolePermission[] =>
  values.filter((value): value is ConsolePermission => KNOWN.has(value));
const moduleOf = (value: string | null): ConsoleModule | null =>
  CONSOLE_MODULES.find((module) => module === value) ?? null;

interface RoleRow {
  id: string;
  name: string;
  description: string | null;
  base_role: ConsoleRoleBase;
  permissions: string[];
  module: string | null;
  archived_at: Date | null;
  updated_at: Date;
  users: bigint;
}

const isUniqueViolation = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

/**
 * Console roles: custom ones and each module's ready-made role (Phase 14.7). Holder counts include active accounts only, matching who the role
 * actually narrows (a disabled person holds no role). Unique names come from the database index
 * on lower(btrim(name)), so two admins racing on one name get a clean "taken".
 */
export class PrismaConsoleRoles implements IConsoleRolesQuery {
  constructor(private readonly prisma: PrismaClient) {}

  private async select(where: Prisma.Sql): Promise<CustomRoleRecord[]> {
    const rows = await this.prisma.$queryRaw<RoleRow[]>`
      select cr.id, cr.name, cr.description, cr.base_role::text as base_role, cr.permissions,
             cr.module, cr.archived_at, cr.updated_at,
             (select count(distinct ur.user_id)
                from public.user_roles ur
                join public.profiles p on p.id = ur.user_id and p.status = 'active'
               where ur.console_role_id = cr.id) as users
        from public.console_roles cr
       where ${where}
       order by lower(cr.name), cr.id`;
    return rows.map((row) => ({
      id: row.id,
      module: moduleOf(row.module),
      name: row.name,
      description: row.description,
      baseRole: row.base_role,
      permissions: known(row.permissions),
      users: num(row.users),
      archivedAt: row.archived_at,
      updatedAt: row.updated_at,
    }));
  }

  customRoles(): Promise<CustomRoleRecord[]> {
    return this.select(Prisma.sql`true`);
  }

  async role(roleId: string): Promise<CustomRoleRecord | null> {
    const [row] = await this.select(Prisma.sql`cr.id = ${roleId}::uuid`);
    return row ?? null;
  }

  async builtInHolders(): Promise<Record<BuiltInRole, number>> {
    const rows = await this.prisma.$queryRaw<{ role: string; users: bigint }[]>`
      select ur.role::text as role, count(distinct ur.user_id) as users
        from public.user_roles ur
        join public.profiles p on p.id = ur.user_id and p.status = 'active'
       where ur.console_role_id is null
       group by ur.role`;
    const count = (role: BuiltInRole): number => num(rows.find((r) => r.role === role)?.users);
    return {
      admin: count("admin"),
      coordinator: count("coordinator"),
      merchant_owner: count("merchant_owner"),
      merchant_staff: count("merchant_staff"),
      rider: count("rider"),
    };
  }

  async consoleUsers(): Promise<number> {
    const [row] = await this.prisma.$queryRaw<{ users: bigint }[]>`
      select count(distinct ur.user_id) as users
        from public.user_roles ur
        join public.profiles p on p.id = ur.user_id and p.status = 'active'
       where ur.role in ('admin', 'coordinator')`;
    return num(row?.users);
  }

  async lastChange(): Promise<{ at: Date; by: string | null } | null> {
    const [row] = await this.prisma.$queryRaw<{ at: Date; by: string | null }[]>`
      select a.created_at as at, coalesce(p.full_name, p.email) as by
        from public.audit_logs a
        left join public.profiles p on p.id = a.actor_id
       where a.entity_type = 'console_roles'
       order by a.created_at desc, a.id desc
       limit 1`;
    return row ?? null;
  }

  async create(fields: CustomRoleFields, createdBy: string): Promise<string | null> {
    try {
      const row = await this.prisma.console_roles.create({
        data: {
          name: fields.name,
          description: fields.description,
          base_role: fields.baseRole,
          permissions: [...fields.permissions],
          created_by: createdBy,
        },
        select: { id: true },
      });
      return row.id;
    } catch (error) {
      if (isUniqueViolation(error)) return null;
      throw error;
    }
  }

  async update(roleId: string, patch: CustomRolePatch): Promise<"ok" | "missing" | "name_taken"> {
    try {
      const updated = await this.prisma.console_roles.updateMany({
        where: { id: roleId },
        data: {
          ...(patch.name === undefined ? {} : { name: patch.name }),
          ...(patch.description === undefined ? {} : { description: patch.description }),
          ...(patch.permissions === undefined ? {} : { permissions: [...patch.permissions] }),
        },
      });
      return updated.count === 0 ? "missing" : "ok";
    } catch (error) {
      if (isUniqueViolation(error)) return "name_taken";
      throw error;
    }
  }

  async setArchived(roleId: string, archived: boolean): Promise<boolean> {
    const updated = await this.prisma.console_roles.updateMany({
      where: { id: roleId },
      data: { archived_at: archived ? new Date() : null },
    });
    return updated.count > 0;
  }
}
