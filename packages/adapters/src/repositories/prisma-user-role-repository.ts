import type { IUserRoleRepository, RoleGrant } from "@klikgo/core";
import type { PrismaClient } from "@klikgo/db";
import { CONSOLE_PERMISSIONS, type AppRole, type ConsolePermission } from "@klikgo/types";

const KNOWN = new Set<string>(CONSOLE_PERMISSIONS);

/** user_roles through Prisma (server connection; RLS is for clients). */
export class PrismaUserRoleRepository implements IUserRoleRepository {
  constructor(private readonly prisma: PrismaClient) {}

  /**
   * All roles of a user, as the server's source of truth for authorization, with the custom
   * console role that narrows an admin or coordinator grant. A disabled (or deleted) person holds
   * no role at all, so disabling someone ends their access on their next request.
   */
  async rolesFor(userId: string): Promise<RoleGrant[]> {
    const rows = await this.prisma.$queryRaw<
      {
        role: AppRole;
        merchant_id: string | null;
        zone_id: string | null;
        console_role_id: string | null;
        console_role_name: string | null;
        console_role_permissions: string[] | null;
      }[]
    >`
      select ur.role, ur.merchant_id, ur.zone_id, cr.id as console_role_id,
             cr.name as console_role_name, cr.permissions as console_role_permissions
        from public.user_roles ur
        join public.profiles p on p.id = ur.user_id and p.status = 'active'
        left join public.console_roles cr on cr.id = ur.console_role_id
       where ur.user_id = ${userId}::uuid
       order by ur.created_at, ur.id`;
    return rows.map((row) => {
      const grant: RoleGrant = { role: row.role, merchantId: row.merchant_id, zoneId: row.zone_id };
      if (!row.console_role_id) return grant;
      return {
        ...grant,
        consoleRole: {
          id: row.console_role_id,
          name: row.console_role_name ?? "",
          permissions: (row.console_role_permissions ?? []).filter(
            (value): value is ConsolePermission => KNOWN.has(value),
          ),
        },
      };
    });
  }

  /** Grants a role; granting the same scoped role twice is a no-op. */
  async grant(userId: string, grant: RoleGrant, grantedBy: string): Promise<void> {
    await this.prisma.user_roles.createMany({
      data: [
        {
          user_id: userId,
          role: grant.role,
          merchant_id: grant.merchantId,
          zone_id: grant.zoneId,
          granted_by: grantedBy,
        },
      ],
      skipDuplicates: true,
    });
  }
}
