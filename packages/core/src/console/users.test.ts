import type { AppRole, ConsoleUsersQuery } from "@klikgo/types";
import { describe, expect, it } from "vitest";
import { AuthorizationService } from "../auth/authorization-service";
import { InviteService } from "../auth/invite-service";
import { ConsoleAccess } from "../ops/console-access";
import {
  FakeClock,
  FakeConsoleRoles,
  FakeConsoleUsers,
  FakeStaffAccountGateway,
  InMemoryInviteRepository,
  InMemoryUserRoleRepository,
  MemoryAuditLog,
  MemoryEntityActivity,
  MemoryLogger,
  OpsState,
  sessionUser,
  type FakePerson,
} from "../testing";
import { ConsoleUsersService, passwordPathFor, type ConsoleUserRow } from "./users";

const NOW = new Date("2026-12-18T02:00:00Z");
const DAY = 86_400_000;
const admin = sessionUser("admin-1", [{ role: "admin" }]);
const coordinator = sessionUser("coord-1", [{ role: "coordinator", zoneId: "makati" }]);

interface PersonSpec {
  readonly id: string;
  readonly name?: string;
  readonly email?: string;
  readonly status?: ConsoleUserRow["status"];
  readonly twoStep?: boolean | null;
  readonly createdAt?: Date;
  readonly grants: readonly {
    readonly id: string;
    readonly role: AppRole;
    readonly merchantId?: string;
    readonly zoneId?: string;
    readonly consoleRoleId?: string;
  }[];
}

function person(spec: PersonSpec): FakePerson {
  const status = spec.status ?? "active";
  const grants = spec.grants.map((g) => ({
    id: g.id,
    role: g.role,
    merchantId: g.merchantId ?? null,
    zoneId: g.zoneId ?? null,
    consoleRoleId: g.consoleRoleId ?? null,
  }));
  return {
    row: {
      id: spec.id,
      name: spec.name ?? spec.id,
      email: spec.email ?? `${spec.id}@example.test`,
      phoneLast4: null,
      grants: grants.map((g) => ({
        id: g.id,
        role: g.role,
        zoneName: g.zoneId,
        merchantName: g.merchantId,
        consoleRoleId: g.consoleRoleId,
        consoleRoleName: g.consoleRoleId,
      })),
      twoStep: spec.twoStep === undefined ? true : spec.twoStep,
      lastActiveAt: null,
      createdAt: spec.createdAt ?? new Date(NOW.getTime() - 30 * DAY),
      status,
      inviteExpiresAt: status === "invited" ? new Date(NOW.getTime() + 7 * DAY) : null,
    },
    record: { id: spec.id, email: spec.email ?? `${spec.id}@example.test`, status, grants },
  };
}

function world() {
  const clock = new FakeClock(NOW);
  const state = new OpsState(() => clock.now());
  const access = new ConsoleAccess(new AuthorizationService(), new MemoryAuditLog(state));
  const query = new FakeConsoleUsers();
  const roles = new FakeConsoleRoles(() => clock.now());
  const accounts = new FakeStaffAccountGateway();
  const invites = new InMemoryInviteRepository();
  const inviter = new InviteService({
    accounts,
    roles: new InMemoryUserRoleRepository(),
    invites,
    authz: new AuthorizationService(),
    clock,
    logger: new MemoryLogger(),
  });
  const service = new ConsoleUsersService({
    access,
    query,
    roles,
    inviter,
    invites,
    accounts,
    activity: new MemoryEntityActivity(state),
    clock,
  });
  query.people.push(
    person({ id: "admin-1", name: "Ada", grants: [{ id: "g-ada", role: "admin" }] }),
    person({ id: "admin-2", name: "Ben", grants: [{ id: "g-ben", role: "admin" }] }),
    person({
      id: "coord-1",
      name: "Cora",
      twoStep: false,
      grants: [{ id: "g-cora", role: "coordinator", zoneId: "makati" }],
    }),
    person({
      id: "owner-1",
      name: "Nena",
      grants: [{ id: "g-nena", role: "merchant_owner", merchantId: "store-a" }],
    }),
    person({
      id: "staff-1",
      name: "Oscar",
      status: "invited",
      twoStep: false,
      createdAt: new Date(NOW.getTime() - 2 * DAY),
      grants: [{ id: "g-oscar", role: "merchant_staff", merchantId: "store-b" }],
    }),
    person({
      id: "rider-1",
      name: "Rico",
      twoStep: null,
      grants: [{ id: "g-rico", role: "rider" }],
    }),
  );
  return { state, query, roles, accounts, invites, service };
}

const listQuery = (input: Partial<ConsoleUsersQuery> = {}): ConsoleUsersQuery => ({
  tab: "all",
  q: undefined,
  role: undefined,
  twoStep: undefined,
  page: 1,
  ...input,
});

async function customRole(
  roles: FakeConsoleRoles,
  baseRole: "admin" | "coordinator",
  name = "Marketing",
): Promise<string> {
  const id = await roles.create(
    { name, description: null, baseRole, permissions: ["orders.view"] },
    "x",
  );
  if (!id) throw new Error("role not created");
  return id;
}

describe("ConsoleUsersService.list", () => {
  it("lists everyone with tab counts and the headline figures", async () => {
    const { service } = world();

    const page = await service.list(admin, listQuery());

    expect(page.ok).toBe(true);
    if (!page.ok) return;
    expect(page.value.total).toBe(6);
    expect(page.value.counts).toEqual({
      all: 6,
      admins: 3,
      merchant_staff: 2,
      riders: 1,
      invited: 1,
      disabled: 0,
    });
    expect(page.value.stats).toMatchObject({
      admins: 3,
      fullAdmins: 2,
      merchantStaff: 1,
      stores: 1,
      adminsWithoutTwoStep: 1,
      invited: 1,
      invitedLast7Days: 1,
    });
  });

  it("filters by tab, role, two-step and search", async () => {
    const { service } = world();
    const names = async (input: Partial<ConsoleUsersQuery>) => {
      const page = await service.list(admin, listQuery(input));
      return page.ok ? page.value.rows.map((row) => row.name) : [];
    };

    expect(await names({ tab: "invited" })).toEqual(["Oscar"]);
    expect(await names({ role: "coordinator" })).toEqual(["Cora"]);
    expect(await names({ twoStep: "off" })).toEqual(["Cora", "Oscar"]);
    expect(await names({ q: "ner" })).toEqual(["Nena"]);
  });

  it("is for admins only", async () => {
    const { service } = world();
    const refused = await service.list(coordinator, listQuery());
    expect(!refused.ok && refused.error.code).toBe("FORBIDDEN");
  });
});

describe("ConsoleUsersService.invite", () => {
  it("invites a coordinator with a custom role and returns their one-time link", async () => {
    const { state, query, roles, service } = world();
    const roleId = await customRole(roles, "coordinator", "Night shift");
    // The account the invite creates, as the database would show it afterwards.
    query.people.push(
      person({
        id: "user-lia@example.test",
        status: "invited",
        grants: [{ id: "g-lia", role: "coordinator", zoneId: "zone-1" }],
      }),
    );

    const invited = await service.invite(admin, {
      fullName: "Lia Santos",
      email: "lia@example.test",
      role: "coordinator",
      merchantId: undefined,
      zoneId: "zone-1",
      consoleRoleId: roleId,
    });

    expect(invited.ok && invited.value.userId).toBe("user-lia@example.test");
    expect(invited.ok && invited.value.invitePath).toContain("/auth/confirm?");
    const lia = await query.user("user-lia@example.test");
    expect(lia?.grants[0]?.consoleRoleId).toBe(roleId);
    const listed = await service.list(admin, listQuery({ q: "lia santos" }));
    expect(listed.ok && listed.value.rows.length).toBe(1);
    expect(state.audit.at(-1)).toMatchObject({
      action: "user.invite",
      entityId: "user-lia@example.test",
      meta: { role: "coordinator", consoleRoleId: roleId },
    });
  });

  it("invites someone to a full built-in role", async () => {
    const { state, service } = world();
    const invited = await service.invite(admin, {
      fullName: "Mara Cruz",
      email: "mara@example.test",
      role: "merchant_owner",
      merchantId: "store-c",
      zoneId: undefined,
      consoleRoleId: undefined,
    });
    expect(invited.ok).toBe(true);
    expect(state.audit.at(-1)).toMatchObject({
      action: "user.invite",
      meta: { consoleRoleId: null },
    });
  });

  it("refuses a custom role built on another role, an archived one, or an unknown one", async () => {
    const { roles, service } = world();
    const adminRole = await customRole(roles, "admin");
    const archived = await customRole(roles, "coordinator", "Old");
    await roles.setArchived(archived, true);
    const base = {
      fullName: "Lia Santos",
      email: "lia@example.test",
      role: "coordinator" as const,
      merchantId: undefined,
      zoneId: "zone-1",
    };

    const wrongBase = await service.invite(admin, { ...base, consoleRoleId: adminRole });
    const gone = await service.invite(admin, { ...base, consoleRoleId: archived });
    const owner = await service.invite(admin, {
      ...base,
      role: "merchant_owner",
      merchantId: "store-a",
      zoneId: undefined,
      consoleRoleId: adminRole,
    });

    expect(!wrongBase.ok && wrongBase.error.message).toBe("This role is for admins.");
    expect(!gone.ok && gone.error.code).toBe("NOT_FOUND");
    expect(!owner.ok && owner.error.message).toBe(
      "Only admins and coordinators can have a custom console role.",
    );
  });

  it("passes on what the invite itself refuses", async () => {
    const { accounts, service } = world();
    accounts.existingEmails.add("taken@example.test");
    const refused = await service.invite(admin, {
      fullName: "Taken",
      email: "taken@example.test",
      role: "admin",
      merchantId: undefined,
      zoneId: undefined,
      consoleRoleId: undefined,
    });
    expect(!refused.ok && refused.error.code).toBe("CONFLICT");
    expect(
      (
        await service.invite(coordinator, {
          fullName: "X Y",
          email: "x@example.test",
          role: "admin",
          merchantId: undefined,
          zoneId: undefined,
          consoleRoleId: undefined,
        })
      ).ok,
    ).toBe(false);
  });
});

describe("ConsoleUsersService.update", () => {
  it("renames someone and narrows a coordinator with a custom role, with a reason", async () => {
    const { state, query, roles, service } = world();
    const roleId = await customRole(roles, "coordinator", "Night shift");

    const saved = await service.update(admin, "coord-1", {
      fullName: "Cora Reyes",
      consoleRoles: { "g-cora": roleId },
      reason: "Moved to nights",
    });

    expect(saved.ok).toBe(true);
    expect((await query.user("coord-1"))?.grants[0]?.consoleRoleId).toBe(roleId);
    expect(state.audit.at(-1)).toMatchObject({
      action: "user.update",
      meta: { reason: "Moved to nights", name: true, consoleRoles: `g-cora:${roleId}` },
    });

    const back = await service.update(admin, "coord-1", {
      consoleRoles: { "g-cora": null },
      reason: "Back to days",
    });
    expect(back.ok).toBe(true);
    expect(state.audit.at(-1)?.meta).toEqual({
      reason: "Back to days",
      consoleRoles: "g-cora:full",
    });
  });

  it("renames without touching roles", async () => {
    const { query, service } = world();
    const saved = await service.update(admin, "owner-1", { fullName: "Nena Cruz", reason: "Typo" });
    expect(saved.ok).toBe(true);
    const rows = await query.rows(
      { tab: "all", q: "nena cruz", role: undefined, twoStep: undefined },
      { offset: 0, limit: 10 },
    );
    expect(rows).toHaveLength(1);
  });

  it("refuses to change your own access, unknown people or grants, and roles without console rights", async () => {
    const { roles, service } = world();
    const roleId = await customRole(roles, "admin");

    const own = await service.update(admin, "admin-1", {
      consoleRoles: { "g-ada": roleId },
      reason: "x y",
    });
    const nobody = await service.update(admin, "ghost", { fullName: "Ghost", reason: "x y" });
    const noGrant = await service.update(admin, "admin-2", {
      consoleRoles: { "g-x": roleId },
      reason: "x y",
    });
    const owner = await service.update(admin, "owner-1", {
      consoleRoles: { "g-nena": roleId },
      reason: "x y",
    });
    const wrongBase = await service.update(admin, "coord-1", {
      consoleRoles: { "g-cora": roleId },
      reason: "x y",
    });

    expect(!own.ok && own.error.message).toBe(
      "You can't change your own access. Ask another admin.",
    );
    expect(!nobody.ok && nobody.error.code).toBe("NOT_FOUND");
    expect(!noGrant.ok && noGrant.error.code).toBe("NOT_FOUND");
    expect(!owner.ok && owner.error.message).toBe(
      "Only admin and coordinator roles can use a custom console role.",
    );
    expect(!wrongBase.ok && wrongBase.error.message).toBe("This role is for admins.");
  });

  it("keeps at least one full admin", async () => {
    const { query, roles, service } = world();
    const roleId = await customRole(roles, "admin");
    await query.setStatus("admin-1", "suspended");
    const otherAdmin = sessionUser("admin-3", [{ role: "admin" }]);

    const refused = await service.update(otherAdmin, "admin-2", {
      consoleRoles: { "g-ben": roleId },
      reason: "Marketing only",
    });

    expect(!refused.ok && refused.error.message).toBe(
      "This is the last full admin. Make someone else a full admin first.",
    );
  });

  it("narrows a full admin while another full admin remains", async () => {
    const { roles, service } = world();
    const roleId = await customRole(roles, "admin");
    const saved = await service.update(admin, "admin-2", {
      consoleRoles: { "g-ben": roleId },
      reason: "Marketing only",
    });
    expect(saved.ok).toBe(true);
  });
});

describe("ConsoleUsersService disable and enable", () => {
  it("disables someone with a reason and enables them again", async () => {
    const { state, query, service } = world();

    const disabled = await service.disable(admin, "owner-1", "Left the store");
    const twice = await service.disable(admin, "owner-1", "Again");
    const enabled = await service.enable(admin, "owner-1", "Came back");
    const notDisabled = await service.enable(admin, "owner-1", "Again");

    expect(disabled.ok && enabled.ok).toBe(true);
    expect((await query.user("owner-1"))?.status).toBe("active");
    expect(!twice.ok && twice.error.message).toBe("This account is already disabled.");
    expect(!notDisabled.ok && notDisabled.error.message).toBe("This account is not disabled.");
    expect(state.audit.slice(-2).map((a) => [a.action, a.meta["reason"]])).toEqual([
      ["user.disable", "Left the store"],
      ["user.enable", "Came back"],
    ]);
  });

  it("never disables yourself, an unknown person or the last full admin", async () => {
    const { query, service } = world();
    await query.setStatus("admin-1", "suspended");
    const other = sessionUser("admin-3", [{ role: "admin" }]);

    const self = await service.disable(admin, "admin-1", "x y");
    const nobody = await service.disable(admin, "ghost", "x y");
    const last = await service.disable(other, "admin-2", "x y");
    const enableNobody = await service.enable(admin, "ghost", "x y");

    expect(!self.ok && self.error.code).toBe("CONFLICT");
    expect(!nobody.ok && nobody.error.code).toBe("NOT_FOUND");
    expect(!last.ok && last.error.message).toContain("last full admin");
    expect(!enableNobody.ok && enableNobody.error.code).toBe("NOT_FOUND");
    expect((await service.disable(coordinator, "owner-1", "x y")).ok).toBe(false);
    expect((await service.enable(coordinator, "owner-1", "x y")).ok).toBe(false);
  });
});

describe("ConsoleUsersService.removeGrant", () => {
  it("takes one staff role away and records which", async () => {
    const { state, query, service } = world();

    const removed = await service.removeGrant(admin, "g-cora", "Area closed");

    expect(removed.ok && removed.value.userId).toBe("coord-1");
    expect((await query.user("coord-1"))?.grants).toEqual([]);
    expect(state.audit.at(-1)).toMatchObject({
      action: "user.role_remove",
      entityId: "coord-1",
      meta: { reason: "Area closed", role: "coordinator", zoneId: "makati", merchantId: null },
    });
  });

  it("sends riders to the Riders screen and refuses unknown grants and your own", async () => {
    const { query, service } = world();
    query.people.push(person({ id: "cust-1", grants: [{ id: "g-cust", role: "customer" }] }));

    const rider = await service.removeGrant(admin, "g-rico", "x y");
    const customer = await service.removeGrant(admin, "g-cust", "x y");
    const unknown = await service.removeGrant(admin, "g-none", "x y");
    const own = await service.removeGrant(admin, "g-ada", "x y");

    expect(!rider.ok && rider.error.message).toBe("Suspend riders on the Riders screen.");
    expect(!customer.ok && customer.error.message).toBe("This role can't be removed here.");
    expect(!unknown.ok && unknown.error.code).toBe("NOT_FOUND");
    expect(!own.ok && own.error.code).toBe("CONFLICT");
    expect((await service.removeGrant(coordinator, "g-nena", "x y")).ok).toBe(false);
  });

  it("keeps the last full admin", async () => {
    const { query, service } = world();
    await query.setStatus("admin-1", "suspended");
    const other = sessionUser("admin-3", [{ role: "admin" }]);
    const refused = await service.removeGrant(other, "g-ben", "x y");
    expect(!refused.ok && refused.error.message).toContain("last full admin");
  });
});

describe("ConsoleUsersService two-step and invites", () => {
  it("resets someone's authenticator app with a reason", async () => {
    const { state, accounts, service } = world();
    accounts.totpFactors.set("admin-2", 1);

    const reset = await service.resetTwoStep(admin, "admin-2", "Lost their phone");

    expect(reset.ok && reset.value.removed).toBe(1);
    expect(state.audit.at(-1)).toMatchObject({
      action: "user.reset_two_step",
      meta: { reason: "Lost their phone", removed: 1 },
    });
    expect((await service.resetTwoStep(admin, "admin-1", "x y")).ok).toBe(false);
    expect((await service.resetTwoStep(admin, "ghost", "x y")).ok).toBe(false);
    expect((await service.resetTwoStep(coordinator, "admin-2", "x y")).ok).toBe(false);
  });

  it("sends an invited person a fresh link and records the new invite", async () => {
    const { state, accounts, invites, service } = world();

    const resent = await service.resendInvite(admin, "staff-1");

    expect(resent.ok && resent.value.invitePath).toBe(passwordPathFor("reset-1"));
    expect(accounts.recoveryLinks).toEqual(["staff-1@example.test"]);
    expect(invites.records.at(-1)).toMatchObject({
      email: "staff-1@example.test",
      role: "merchant_staff",
      merchantId: "store-b",
      tokenHash: "reset-1",
      invitedBy: "admin-1",
    });
    expect(state.audit.at(-1)).toMatchObject({ action: "user.invite_resend", entityId: "staff-1" });
  });

  it("only resends to people still invited to a staff role", async () => {
    const { query, service } = world();
    query.people.push(
      person({ id: "rider-2", status: "invited", grants: [{ id: "g-r2", role: "rider" }] }),
    );

    const done = await service.resendInvite(admin, "owner-1");
    const nobody = await service.resendInvite(admin, "ghost");
    const rider = await service.resendInvite(admin, "rider-2");

    expect(!done.ok && done.error.message).toBe("This person has already finished signing up.");
    expect(!nobody.ok && nobody.error.code).toBe("NOT_FOUND");
    expect(!rider.ok && rider.error.message).toBe("This person has no staff role to invite to.");
    expect((await service.resendInvite(coordinator, "staff-1")).ok).toBe(false);
  });

  it("builds the password link from the token", () => {
    expect(passwordPathFor("abc")).toBe(
      "/auth/confirm?token_hash=abc&type=recovery&next=%2Fauth%2Fset-password",
    );
  });
});

describe("ConsoleUsersService activity and export", () => {
  it("shows someone's recent activity", async () => {
    const { service } = world();
    await service.disable(admin, "owner-1", "Left");

    const activity = await service.activity(admin, "owner-1");

    expect(activity.ok && activity.value.map((a) => a.action)).toEqual(["user.disable"]);
    expect((await service.activity(admin, "ghost")).ok).toBe(false);
    expect((await service.activity(coordinator, "owner-1")).ok).toBe(false);
  });

  it("exports the people it lists without phone numbers and audits the download", async () => {
    const { state, service } = world();

    const csv = await service.exportCsv(admin, {
      tab: "admins",
      q: undefined,
      role: undefined,
      twoStep: undefined,
    });

    expect(csv.ok && csv.value.filename).toBe("klikgo-users-2026-12-18.csv");
    expect(csv.ok && csv.value.body.trim().split("\n")).toHaveLength(4);
    expect(state.audit.at(-1)).toMatchObject({ action: "console.export", entityType: "users" });
    expect(
      (
        await service.exportCsv(coordinator, {
          tab: "all",
          q: undefined,
          role: undefined,
          twoStep: undefined,
        })
      ).ok,
    ).toBe(false);
  });
});

describe("ConsoleUsersService with a ready-made role (Phase 14.7)", () => {
  const usersAdmin = sessionUser("admin-9", [
    {
      role: "admin",
      consoleRole: {
        id: "module-users",
        name: "Users admin",
        permissions: ["users.view", "users.create", "users.edit", "users.delete"],
      },
    },
  ]);
  const invite = (role: "admin" | "coordinator" | "merchant_staff", consoleRoleId?: string) => ({
    fullName: "New Person",
    email: `${role}-${consoleRoleId ?? "full"}@example.test`,
    role,
    merchantId: role === "merchant_staff" ? "store-a" : undefined,
    zoneId: role === "coordinator" ? "zone-1" : undefined,
    consoleRoleId,
  });

  it("lets a full admin give anyone a ready-made role", async () => {
    const { roles, query, service } = world();
    roles.seedModuleRoles();

    const narrowed = await service.update(admin, "admin-2", {
      consoleRoles: { "g-ben": "module-riders" },
      reason: "Runs the fleet",
    });

    expect(narrowed.ok).toBe(true);
    expect((await query.user("admin-2"))?.grants[0]?.consoleRoleId).toBe("module-riders");
  });

  it("lets a Users admin invite store staff and other Users admins, and nothing wider", async () => {
    const { roles, service } = world();
    roles.seedModuleRoles();

    const staff = await service.invite(usersAdmin, invite("merchant_staff"));
    const peer = await service.invite(usersAdmin, invite("admin", "module-users"));
    const fullAdmin = await service.invite(usersAdmin, invite("admin"));
    const promos = await service.invite(usersAdmin, invite("admin", "module-promos"));
    const coordinator = await service.invite(usersAdmin, invite("coordinator"));

    expect(staff.ok && peer.ok).toBe(true);
    for (const refused of [fullAdmin, promos, coordinator]) {
      expect(!refused.ok && refused.error.code).toBe("FORBIDDEN");
      expect(!refused.ok && refused.error.message).toBe(
        "Your role can only give access it has itself. Ask a full admin.",
      );
    }
  });

  it("won't let a Users admin change, disable or reset someone with more access", async () => {
    const { roles, service } = world();
    roles.seedModuleRoles();

    const results = [
      await service.update(usersAdmin, "admin-2", {
        consoleRoles: { "g-ben": "module-users" },
        reason: "Take over",
      }),
      await service.disable(usersAdmin, "admin-2", "Take over"),
      await service.resetTwoStep(usersAdmin, "admin-2", "Take over"),
      await service.removeGrant(usersAdmin, "g-ben", "Take over"),
      await service.disable(usersAdmin, "coord-1", "Take over"),
    ];

    for (const refused of results) {
      expect(!refused.ok && refused.error.message).toBe(
        "This person has access your role doesn't include. Ask a full admin.",
      );
    }
    expect((await service.disable(usersAdmin, "owner-1", "Left the store")).ok).toBe(true);
    expect((await service.enable(usersAdmin, "owner-1", "Came back")).ok).toBe(true);
  });

  it("won't let a Users admin give someone full admin access back", async () => {
    const { roles, query, service } = world();
    roles.seedModuleRoles();
    await query.setConsoleRole("g-ben", "module-users");

    const widened = await service.update(usersAdmin, "admin-2", {
      consoleRoles: { "g-ben": null },
      reason: "Back on the full team",
    });
    const resent = await service.resendInvite(usersAdmin, "staff-1");

    expect(!widened.ok && widened.error.code).toBe("FORBIDDEN");
    expect(resent.ok).toBe(true);
  });
});
