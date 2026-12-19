import {
  type AppRole,
  type ConsoleUserInviteInput,
  type ConsoleUsersQuery,
  type ConsoleUserStatus,
  type ConsoleUserTab,
  type ConsoleUserUpdateInput,
} from "@klikgo/types";
import {
  canHandOut,
  grantReach,
  isConsoleRoleBase,
  type ConsoleReach,
} from "../auth/console-permissions";
import { inviteExpiry, type InviteService } from "../auth/invite-service";
import type { IInviteRepository, IStaffAccountGateway } from "../auth/ports";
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
import { usersCsv } from "./exports";
import {
  auditedExport,
  EXPORT_LIMIT,
  pageWindow,
  type PageWindow,
  type RecordPage,
} from "./records";
import type { IConsoleRolesQuery } from "./roles";

/** One role a person holds, as the Users screen shows it. */
export interface ConsoleUserGrant {
  readonly id: string;
  readonly role: AppRole;
  readonly zoneName: string | null;
  readonly merchantName: string | null;
  readonly consoleRoleId: string | null;
  readonly consoleRoleName: string | null;
}

/** One person who can sign in to a KlikGo staff tool (admin, merchant or rider). */
export interface ConsoleUserRow {
  readonly id: string;
  readonly name: string | null;
  readonly email: string | null;
  /** The last four digits of their mobile number (riders), never the whole number. */
  readonly phoneLast4: string | null;
  readonly grants: readonly ConsoleUserGrant[];
  /** Authenticator app set up; null when the person's roles don't use one (riders). */
  readonly twoStep: boolean | null;
  readonly lastActiveAt: Date | null;
  readonly createdAt: Date;
  readonly status: ConsoleUserStatus;
  /** When their open invite link stops working (invited people only). */
  readonly inviteExpiresAt: Date | null;
}

export interface ConsoleUserStats {
  /** Active people with an admin or coordinator role, and those with full admin. */
  readonly admins: number;
  readonly fullAdmins: number;
  readonly merchantStaff: number;
  readonly stores: number;
  /** Active staff (admin, coordinator, merchant) who finished an invite, and those with TOTP. */
  readonly staff: number;
  readonly staffWithTwoStep: number;
  /** Admins and coordinators without an authenticator app. */
  readonly adminsWithoutTwoStep: number;
  readonly invited: number;
  readonly invitedLast7Days: number;
}

export interface ConsoleUserFilter {
  readonly tab: ConsoleUserTab;
  readonly q: string | undefined;
  readonly role: ConsoleUsersQuery["role"];
  readonly twoStep: "on" | "off" | undefined;
}

/** What the services need to know about one person before changing them. */
export interface ConsoleUserRecord {
  readonly id: string;
  readonly email: string | null;
  readonly status: ConsoleUserStatus;
  readonly grants: readonly {
    readonly id: string;
    readonly role: AppRole;
    readonly merchantId: string | null;
    readonly zoneId: string | null;
    readonly consoleRoleId: string | null;
  }[];
}

export interface IConsoleUsersQuery {
  rows(filter: ConsoleUserFilter, window: PageWindow): Promise<ConsoleUserRow[]>;
  counts(filter: Omit<ConsoleUserFilter, "tab">): Promise<Record<ConsoleUserTab, number>>;
  stats(weekAgo: Date): Promise<ConsoleUserStats>;
  user(userId: string): Promise<ConsoleUserRecord | null>;
  /** Active people holding the admin role in full (no custom console role). */
  fullAdmins(): Promise<readonly string[]>;
  setName(userId: string, fullName: string): Promise<void>;
  setConsoleRole(grantId: string, consoleRoleId: string | null): Promise<void>;
  /** Suspends or reactivates the person's account (their roles stay, unused while disabled). */
  setStatus(userId: string, status: "active" | "suspended"): Promise<void>;
  removeGrant(grantId: string): Promise<boolean>;
  /** Who holds a grant (null when it does not exist). */
  ownerOfGrant(grantId: string): Promise<string | null>;
}

export type ConsoleUsersPage = RecordPage<ConsoleUserRow, ConsoleUserTab, ConsoleUserStats>;

const STAFF_ROLES_ON_SCREEN: readonly AppRole[] = [
  "admin",
  "coordinator",
  "merchant_owner",
  "merchant_staff",
];

/**
 * The console's Users screen (admins): everyone who can sign in to KlikGo's admin, merchant and
 * rider tools. New staff join by invite only (InviteService); riders sign up in the rider app.
 * Nobody is deleted: "delete" disables the account, which ends their access on their next request
 * and keeps their history. Changes need a reason; an admin can never lock themself (or the
 * platform) out: they can't disable, narrow or remove their own access, or the last full admin.
 * Someone narrowed by a console role (a "Users admin", Phase 14.7) only gives, changes or takes
 * away access within their own console permissions: full admin access stays with full admins.
 */
export class ConsoleUsersService {
  constructor(
    private readonly deps: {
      readonly access: ConsoleAccess;
      readonly query: IConsoleUsersQuery;
      readonly roles: IConsoleRolesQuery;
      readonly inviter: InviteService;
      readonly invites: IInviteRepository;
      readonly accounts: IStaffAccountGateway;
      readonly activity: IEntityActivity;
      readonly clock: Clock;
    },
  ) {}

  async list(
    user: SessionUser | null,
    input: ConsoleUsersQuery,
  ): Promise<Result<ConsoleUsersPage, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const window = pageWindow(input.page);
    const filter: ConsoleUserFilter = {
      tab: input.tab,
      q: input.q,
      role: input.role,
      twoStep: input.twoStep,
    };
    const weekAgo = new Date(this.deps.clock.now().getTime() - 7 * 86_400_000);
    const [rows, counts, stats] = await Promise.all([
      this.deps.query.rows(filter, window),
      this.deps.query.counts(filter),
      this.deps.query.stats(weekAgo),
    ]);
    return ok({
      rows,
      total: counts[input.tab],
      page: input.page,
      pageSize: window.limit,
      counts,
      stats,
    });
  }

  /**
   * Invites someone to a staff role (account, role and a one-time link the admin shares until an
   * email provider is set up), optionally narrowed by a custom console role.
   */
  async invite(
    user: SessionUser | null,
    input: ConsoleUserInviteInput,
  ): Promise<Result<{ readonly userId: string; readonly invitePath: string }, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    if (input.consoleRoleId) {
      const usable = await this.usableRole(input.consoleRoleId, input.role);
      if (!usable.ok) return usable;
    }
    const reach = await this.reachOf({
      role: input.role,
      consoleRoleId: input.consoleRoleId ?? null,
    });
    if (!canHandOut(admin.value, reach)) return err(cannotGive());
    const invited = await this.deps.inviter.inviteStaff(admin.value, {
      email: input.email,
      role: input.role,
      merchantId: input.merchantId ?? null,
      zoneId: input.zoneId ?? null,
    });
    if (!invited.ok) return invited;
    const { userId, invitePath } = invited.value;
    await this.deps.query.setName(userId, input.fullName);
    if (input.consoleRoleId) {
      const record = await this.deps.query.user(userId);
      const grant = record?.grants.find((g) => g.role === input.role);
      if (grant) await this.deps.query.setConsoleRole(grant.id, input.consoleRoleId);
    }
    await this.deps.access.record(
      admin.value,
      "user.invite",
      { type: "profiles", id: userId },
      { role: input.role, consoleRoleId: input.consoleRoleId ?? null },
    );
    return ok({ userId, invitePath });
  }

  /** Renames the person and picks the console role each admin or coordinator grant uses. */
  async update(
    user: SessionUser | null,
    userId: string,
    input: ConsoleUserUpdateInput,
  ): Promise<Result<{ readonly userId: string }, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const record = await this.deps.query.user(userId);
    if (!record) return err(new NotFoundError("User", userId));
    const changes = Object.entries(input.consoleRoles ?? {});
    if (changes.length > 0 && userId === admin.value.id) return err(ownAccess());
    for (const [grantId, consoleRoleId] of changes) {
      const grant = record.grants.find((g) => g.id === grantId);
      if (!grant) return err(new NotFoundError("Role", grantId));
      if (!isConsoleRoleBase(grant.role)) {
        const message = "Only admin and coordinator roles can use a custom console role.";
        return err(new ValidationError(message, [{ path: "consoleRoles", message }]));
      }
      const before = await this.reachOf(grant);
      const after = await this.reachOf({ role: grant.role, consoleRoleId });
      if (!canHandOut(admin.value, before)) return err(outranks());
      if (!canHandOut(admin.value, after)) return err(cannotGive());
      if (!consoleRoleId) continue;
      const usable = await this.usableRole(consoleRoleId, grant.role);
      if (!usable.ok) return usable;
      // Narrowing a full admin must leave another full admin.
      if (grant.role === "admin" && grant.consoleRoleId === null) {
        const lastAdmin = await this.lastFullAdmin(userId);
        if (lastAdmin) return err(lastAdmin);
      }
    }
    if (input.fullName !== undefined) await this.deps.query.setName(userId, input.fullName);
    for (const [grantId, consoleRoleId] of changes) {
      await this.deps.query.setConsoleRole(grantId, consoleRoleId);
    }
    await this.deps.access.record(
      admin.value,
      "user.update",
      { type: "profiles", id: userId },
      {
        reason: input.reason,
        ...(input.fullName === undefined ? {} : { name: true }),
        ...(changes.length === 0
          ? {}
          : { consoleRoles: changes.map(([g, r]) => `${g}:${r ?? "full"}`).join(",") }),
      },
    );
    return ok({ userId });
  }

  /** Ends the person's access everywhere on their next request; their history stays. */
  async disable(
    user: SessionUser | null,
    userId: string,
    reason: string,
  ): Promise<Result<{ readonly userId: string }, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    if (userId === admin.value.id) return err(ownAccess());
    const record = await this.deps.query.user(userId);
    if (!record) return err(new NotFoundError("User", userId));
    if (record.status === "disabled")
      return err(new ConflictError("This account is already disabled."));
    if (!(await this.covers(admin.value, record))) return err(outranks());
    const lastAdmin = await this.lastFullAdmin(userId);
    if (lastAdmin) return err(lastAdmin);
    await this.deps.query.setStatus(userId, "suspended");
    await this.deps.access.record(
      admin.value,
      "user.disable",
      { type: "profiles", id: userId },
      { reason },
    );
    return ok({ userId });
  }

  async enable(
    user: SessionUser | null,
    userId: string,
    reason: string,
  ): Promise<Result<{ readonly userId: string }, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const record = await this.deps.query.user(userId);
    if (!record) return err(new NotFoundError("User", userId));
    if (record.status !== "disabled")
      return err(new ConflictError("This account is not disabled."));
    if (!(await this.covers(admin.value, record))) return err(outranks());
    await this.deps.query.setStatus(userId, "active");
    await this.deps.access.record(
      admin.value,
      "user.enable",
      { type: "profiles", id: userId },
      { reason },
    );
    return ok({ userId });
  }

  /** Takes one staff role away (riders are suspended on the Riders screen instead). */
  async removeGrant(
    user: SessionUser | null,
    grantId: string,
    reason: string,
  ): Promise<Result<{ readonly userId: string }, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const ownerId = await this.deps.query.ownerOfGrant(grantId);
    const record = ownerId ? await this.deps.query.user(ownerId) : null;
    const grant = record?.grants.find((g) => g.id === grantId);
    if (!record || !grant) return err(new NotFoundError("Role", grantId));
    if (record.id === admin.value.id) return err(ownAccess());
    if (!canHandOut(admin.value, await this.reachOf(grant))) return err(outranks());
    if (!STAFF_ROLES_ON_SCREEN.includes(grant.role)) {
      return err(
        new ConflictError(
          grant.role === "rider"
            ? "Suspend riders on the Riders screen."
            : "This role can't be removed here.",
        ),
      );
    }
    if (grant.role === "admin" && grant.consoleRoleId === null) {
      const lastAdmin = await this.lastFullAdmin(record.id);
      if (lastAdmin) return err(lastAdmin);
    }
    if (!(await this.deps.query.removeGrant(grantId)))
      return err(new NotFoundError("Role", grantId));
    await this.deps.access.record(
      admin.value,
      "user.role_remove",
      { type: "profiles", id: record.id },
      {
        reason,
        role: grant.role,
        zoneId: grant.zoneId,
        merchantId: grant.merchantId,
      },
    );
    return ok({ userId: record.id });
  }

  /** Clears the person's authenticator app, so they set one up at their next sign-in. */
  async resetTwoStep(
    user: SessionUser | null,
    userId: string,
    reason: string,
  ): Promise<Result<{ readonly removed: number }, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    if (userId === admin.value.id) return err(ownAccess());
    const record = await this.deps.query.user(userId);
    if (!record) return err(new NotFoundError("User", userId));
    if (!(await this.covers(admin.value, record))) return err(outranks());
    const removed = await this.deps.accounts.removeTotp(userId);
    if (!removed.ok) return removed;
    await this.deps.access.record(
      admin.value,
      "user.reset_two_step",
      { type: "profiles", id: userId },
      { reason, removed: removed.value.removed },
    );
    return ok(removed.value);
  }

  /** A new invite link for someone who has not finished signing up (the old one stops working). */
  async resendInvite(
    user: SessionUser | null,
    userId: string,
  ): Promise<Result<{ readonly invitePath: string }, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const record = await this.deps.query.user(userId);
    if (!record) return err(new NotFoundError("User", userId));
    if (record.status !== "invited" || !record.email) {
      return err(new ConflictError("This person has already finished signing up."));
    }
    const staffGrant = record.grants.find((g) => STAFF_ROLES_ON_SCREEN.includes(g.role));
    if (!staffGrant) return err(new ConflictError("This person has no staff role to invite to."));
    // A fresh link hands the person's access to whoever opens it.
    if (!(await this.covers(admin.value, record))) return err(outranks());
    const link = await this.deps.accounts.recoveryLink(record.email);
    if (!link.ok) return link;
    await this.deps.invites.record({
      email: record.email,
      role: staffGrant.role,
      merchantId: staffGrant.merchantId,
      zoneId: staffGrant.zoneId,
      invitedBy: admin.value.id,
      tokenHash: link.value.tokenHash,
      expiresAt: inviteExpiry(this.deps.clock.now()),
    });
    await this.deps.access.record(admin.value, "user.invite_resend", {
      type: "profiles",
      id: userId,
    });
    return ok({ invitePath: passwordPathFor(link.value.tokenHash) });
  }

  async activity(
    user: SessionUser | null,
    userId: string,
  ): Promise<Result<ActivityEntry[], AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    if (!(await this.deps.query.user(userId))) return err(new NotFoundError("User", userId));
    return ok(await this.deps.activity.recent("profiles", userId, ACTIVITY_LIMIT));
  }

  async exportCsv(
    user: SessionUser | null,
    input: Omit<ConsoleUsersQuery, "page">,
  ): Promise<Result<CsvFile, AppError>> {
    const admin = this.deps.access.platform(user);
    const rows: Result<ConsoleUserRow[], AppError> = admin.ok
      ? ok(
          await this.deps.query.rows(
            { tab: input.tab, q: input.q, role: input.role, twoStep: input.twoStep },
            { offset: 0, limit: EXPORT_LIMIT },
          ),
        )
      : admin;
    return auditedExport(this.deps.access, user, "users", input.tab, rows, (all) =>
      usersCsv(all, this.deps.clock.now()),
    );
  }

  /** A custom console role that exists, is not archived and is built on this role. */
  private async usableRole(roleId: string, role: AppRole): Promise<Result<void, AppError>> {
    const consoleRole = await this.deps.roles.role(roleId);
    if (!consoleRole || consoleRole.archivedAt) return err(new NotFoundError("Role", roleId));
    if (consoleRole.baseRole !== role) {
      const message =
        role === "admin" || role === "coordinator"
          ? `This role is for ${consoleRole.baseRole === "admin" ? "admins" : "coordinators"}.`
          : "Only admins and coordinators can have a custom console role.";
      return err(new ValidationError(message, [{ path: "consoleRoleId", message }]));
    }
    return ok(undefined);
  }

  /** What one grant opens in the console (its console role's permissions, if it has one). */
  private async reachOf(grant: {
    readonly role: AppRole;
    readonly consoleRoleId: string | null;
  }): Promise<ConsoleReach> {
    if (!grant.consoleRoleId) return grantReach(grant.role, null);
    const consoleRole = await this.deps.roles.role(grant.consoleRoleId);
    return grantReach(grant.role, consoleRole?.permissions ?? []);
  }

  /** True when the actor may change this person's access: all of it is within the actor's own. */
  private async covers(actor: SessionUser, record: ConsoleUserRecord): Promise<boolean> {
    for (const grant of record.grants) {
      if (!canHandOut(actor, await this.reachOf(grant))) return false;
    }
    return true;
  }

  /** Refuses a change that would leave KlikGo without an active full admin. */
  private async lastFullAdmin(userId: string): Promise<ConflictError | null> {
    const admins = await this.deps.query.fullAdmins();
    return admins.length === 1 && admins[0] === userId
      ? new ConflictError("This is the last full admin. Make someone else a full admin first.")
      : null;
  }
}

/** The Klik Go link that verifies a password link and continues to "choose your password". */
export function passwordPathFor(tokenHash: string): string {
  const query = new URLSearchParams({
    token_hash: tokenHash,
    type: "recovery",
    next: "/auth/set-password",
  });
  return `/auth/confirm?${query.toString()}`;
}

const ownAccess = (): ConflictError =>
  new ConflictError("You can't change your own access. Ask another admin.");

/** A console-role holder tried to give access beyond their own. */
const cannotGive = (): ForbiddenError =>
  new ForbiddenError("Your role can only give access it has itself. Ask a full admin.");

/** A console-role holder tried to change someone who has access beyond theirs. */
const outranks = (): ForbiddenError =>
  new ForbiddenError("This person has access your role doesn't include. Ask a full admin.");
