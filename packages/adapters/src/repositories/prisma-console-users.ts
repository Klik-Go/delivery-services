import type {
  ConsoleUserFilter,
  ConsoleUserGrant,
  ConsoleUserRecord,
  ConsoleUserRow,
  ConsoleUserStats,
  IConsoleUsersQuery,
  PageWindow,
} from "@klikgo/core";
import { Prisma, type PrismaClient } from "@klikgo/db";
import type { AppRole, ConsoleUserStatus, ConsoleUserTab } from "@klikgo/types";
import { num, searchFilter } from "./console-sql";

/**
 * Everyone who can sign in to a staff tool (any role but customer), one row each, with the status
 * the Users screen shows: disabled (account suspended), invited (an invite was sent to their
 * email and none was ever accepted) or active. Two-step sign-in is a verified TOTP factor; riders
 * sign in by phone and don't use one (null). Deleted (erased) accounts are not listed.
 */
const PEOPLE = Prisma.sql`
  people as (
    select p.id, p.full_name, u.email, p.phone, p.created_at, u.last_sign_in_at,
           case
             when p.status <> 'active' then 'disabled'
             when exists (select 1 from public.invites i where lower(i.email) = lower(u.email))
              and not exists (select 1 from public.invites i
                               where lower(i.email) = lower(u.email) and i.accepted_at is not null)
               then 'invited'
             else 'active'
           end as status,
           (select max(i.expires_at) from public.invites i
             where lower(i.email) = lower(u.email) and i.accepted_at is null) as invite_expires_at,
           array(select ur.role::text from public.user_roles ur where ur.user_id = p.id) as roles,
           case
             when exists (select 1 from public.user_roles ur
                           where ur.user_id = p.id
                             and ur.role in ('admin', 'coordinator', 'merchant_owner', 'merchant_staff'))
               then exists (select 1 from auth.mfa_factors f
                             where f.user_id = p.id and f.factor_type = 'totp'
                               and f.status = 'verified')
             else null
           end as two_step
      from public.profiles p
      join auth.users u on u.id = p.id
     where p.status <> 'deleted'
       and exists (select 1 from public.user_roles ur
                    where ur.user_id = p.id and ur.role <> 'customer'))`;

function tabFilter(tab: ConsoleUserTab): Prisma.Sql {
  switch (tab) {
    case "all":
      return Prisma.sql`true`;
    case "admins":
      return Prisma.sql`x.roles && array['admin', 'coordinator']`;
    case "merchant_staff":
      return Prisma.sql`x.roles && array['merchant_owner', 'merchant_staff']`;
    case "riders":
      return Prisma.sql`'rider' = any(x.roles)`;
    case "invited":
      return Prisma.sql`x.status = 'invited'`;
    case "disabled":
      return Prisma.sql`x.status = 'disabled'`;
  }
}

function where(filter: Omit<ConsoleUserFilter, "tab">): Prisma.Sql {
  const role = filter.role ? Prisma.sql`${filter.role} = any(x.roles)` : Prisma.sql`true`;
  const twoStep =
    filter.twoStep === undefined
      ? Prisma.sql`true`
      : Prisma.sql`x.two_step is not distinct from ${filter.twoStep === "on"}`;
  // Name or email; never phone numbers.
  const search = searchFilter(filter.q, [Prisma.sql`x.full_name`, Prisma.sql`x.email`]);
  return Prisma.sql`${role} and ${twoStep} and ${search}`;
}

interface PersonRow {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  created_at: Date;
  last_sign_in_at: Date | null;
  status: ConsoleUserStatus;
  invite_expires_at: Date | null;
  two_step: boolean | null;
}

interface GrantRow {
  id: string;
  user_id: string;
  role: AppRole;
  merchant_id: string | null;
  merchant_name: string | null;
  zone_id: string | null;
  zone_name: string | null;
  console_role_id: string | null;
  console_role_name: string | null;
}

export class PrismaConsoleUsers implements IConsoleUsersQuery {
  constructor(private readonly prisma: PrismaClient) {}

  private grants(userIds: readonly string[]): Promise<GrantRow[]> {
    if (userIds.length === 0) return Promise.resolve([]);
    return this.prisma.$queryRaw<GrantRow[]>`
      select ur.id, ur.user_id, ur.role::text as role, ur.merchant_id, m.name as merchant_name,
             ur.zone_id, z.name as zone_name, ur.console_role_id, cr.name as console_role_name
        from public.user_roles ur
        left join public.merchants m on m.id = ur.merchant_id
        left join public.zones z on z.id = ur.zone_id
        left join public.console_roles cr on cr.id = ur.console_role_id
       where ur.user_id = any(${[...userIds]}::uuid[]) and ur.role <> 'customer'
       order by ur.created_at, ur.id`;
  }

  async rows(filter: ConsoleUserFilter, window: PageWindow): Promise<ConsoleUserRow[]> {
    const people = await this.prisma.$queryRaw<PersonRow[]>`
      with ${PEOPLE}
      select x.id, x.full_name, x.email, x.phone, x.created_at, x.last_sign_in_at, x.status,
             x.invite_expires_at, x.two_step
        from people x
       where ${where(filter)} and ${tabFilter(filter.tab)}
       order by x.last_sign_in_at desc nulls last, x.created_at desc, x.id
       limit ${window.limit} offset ${window.offset}`;
    const grants = await this.grants(people.map((p) => p.id));
    return people.map((p) => ({
      id: p.id,
      name: p.full_name,
      email: p.email,
      phoneLast4: p.phone ? p.phone.slice(-4) : null,
      grants: grants
        .filter((g) => g.user_id === p.id)
        .map((g): ConsoleUserGrant => ({
          id: g.id,
          role: g.role,
          zoneName: g.zone_name,
          merchantName: g.merchant_name,
          consoleRoleId: g.console_role_id,
          consoleRoleName: g.console_role_name,
        })),
      twoStep: p.two_step,
      lastActiveAt: p.last_sign_in_at,
      createdAt: p.created_at,
      status: p.status,
      inviteExpiresAt: p.status === "invited" ? p.invite_expires_at : null,
    }));
  }

  async counts(filter: Omit<ConsoleUserFilter, "tab">): Promise<Record<ConsoleUserTab, number>> {
    const [row] = await this.prisma.$queryRaw<Record<ConsoleUserTab, bigint>[]>`
      with ${PEOPLE}
      select count(*) as all,
             count(*) filter (where ${tabFilter("admins")}) as admins,
             count(*) filter (where ${tabFilter("merchant_staff")}) as merchant_staff,
             count(*) filter (where ${tabFilter("riders")}) as riders,
             count(*) filter (where ${tabFilter("invited")}) as invited,
             count(*) filter (where ${tabFilter("disabled")}) as disabled
        from people x
       where ${where(filter)}`;
    return {
      all: num(row?.all),
      admins: num(row?.admins),
      merchant_staff: num(row?.merchant_staff),
      riders: num(row?.riders),
      invited: num(row?.invited),
      disabled: num(row?.disabled),
    };
  }

  async stats(weekAgo: Date): Promise<ConsoleUserStats> {
    const [row] = await this.prisma.$queryRaw<
      {
        admins: bigint;
        full_admins: bigint;
        merchant_staff: bigint;
        stores: bigint;
        staff: bigint;
        staff_two_step: bigint;
        admins_without: bigint;
        invited: bigint;
        invited_week: bigint;
      }[]
    >`
      with ${PEOPLE},
           active as (select * from people where status = 'active')
      select (select count(*) from active x where ${tabFilter("admins")}) as admins,
             (select count(distinct ur.user_id) from public.user_roles ur join active x on x.id = ur.user_id
               where ur.role = 'admin' and ur.console_role_id is null) as full_admins,
             (select count(*) from active x where ${tabFilter("merchant_staff")}) as merchant_staff,
             (select count(distinct ur.merchant_id) from public.user_roles ur join active x on x.id = ur.user_id
               where ur.merchant_id is not null) as stores,
             (select count(*) from active x where x.two_step is not null) as staff,
             (select count(*) from active x where x.two_step) as staff_two_step,
             (select count(*) from active x where ${tabFilter("admins")} and not x.two_step) as admins_without,
             (select count(*) from people x where x.status = 'invited') as invited,
             (select count(*) from people x where x.status = 'invited' and x.created_at >= ${weekAgo})
               as invited_week`;
    return {
      admins: num(row?.admins),
      fullAdmins: num(row?.full_admins),
      merchantStaff: num(row?.merchant_staff),
      stores: num(row?.stores),
      staff: num(row?.staff),
      staffWithTwoStep: num(row?.staff_two_step),
      adminsWithoutTwoStep: num(row?.admins_without),
      invited: num(row?.invited),
      invitedLast7Days: num(row?.invited_week),
    };
  }

  async user(userId: string): Promise<ConsoleUserRecord | null> {
    const [person] = await this.prisma.$queryRaw<
      { id: string; email: string | null; status: ConsoleUserStatus }[]
    >`
      with ${PEOPLE}
      select x.id, x.email, x.status from people x where x.id = ${userId}::uuid`;
    if (!person) return null;
    const grants = await this.grants([userId]);
    return {
      id: person.id,
      email: person.email,
      status: person.status,
      grants: grants.map((g) => ({
        id: g.id,
        role: g.role,
        merchantId: g.merchant_id,
        zoneId: g.zone_id,
        consoleRoleId: g.console_role_id,
      })),
    };
  }

  async fullAdmins(): Promise<string[]> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      with ${PEOPLE}
      select distinct x.id
        from people x join public.user_roles ur on ur.user_id = x.id
       where x.status = 'active' and ur.role = 'admin' and ur.console_role_id is null
       order by x.id`;
    return rows.map((row) => row.id);
  }

  async setName(userId: string, fullName: string): Promise<void> {
    await this.prisma.profiles.update({ where: { id: userId }, data: { full_name: fullName } });
  }

  async setConsoleRole(grantId: string, consoleRoleId: string | null): Promise<void> {
    await this.prisma.user_roles.update({
      where: { id: grantId },
      data: { console_role_id: consoleRoleId },
    });
  }

  async setStatus(userId: string, status: "active" | "suspended"): Promise<void> {
    await this.prisma.profiles.update({ where: { id: userId }, data: { status } });
  }

  async removeGrant(grantId: string): Promise<boolean> {
    const removed = await this.prisma.user_roles.deleteMany({ where: { id: grantId } });
    return removed.count > 0;
  }

  async ownerOfGrant(grantId: string): Promise<string | null> {
    const grant = await this.prisma.user_roles.findUnique({
      where: { id: grantId },
      select: { user_id: true },
    });
    return grant?.user_id ?? null;
  }
}
