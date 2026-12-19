import {
  CONSOLE_MODULES,
  ConsoleRoleCreateSchema,
  ConsoleRolesQuerySchema,
  ConsoleRoleUpdateSchema,
} from "@klikgo/types";
import { describe, expect, it } from "vitest";
import { AuthorizationService } from "../auth/authorization-service";
import { ConsoleAccess } from "../ops/console-access";
import {
  FakeClock,
  FakeConsoleRoles,
  MemoryAuditLog,
  MemoryEntityActivity,
  OpsState,
  sessionUser,
} from "../testing";
import { ConsoleRolesService } from "./roles";

const NOW = new Date("2026-12-18T02:00:00Z");
const admin = sessionUser("admin-1", [{ role: "admin" }]);
const coordinator = sessionUser("coord-1", [{ role: "coordinator", zoneId: "makati" }]);

function world() {
  const clock = new FakeClock(NOW);
  const state = new OpsState(() => clock.now());
  const access = new ConsoleAccess(new AuthorizationService(), new MemoryAuditLog(state));
  const query = new FakeConsoleRoles(() => clock.now());
  const activity = new MemoryEntityActivity(state);
  const service = new ConsoleRolesService({ access, query, activity, clock });
  return { state, query, service };
}

const parse = (input: Record<string, unknown> = {}) => ConsoleRolesQuerySchema.parse(input);
const newRole = (input: Record<string, unknown>) =>
  ConsoleRoleCreateSchema.parse({ baseRole: "admin", permissions: ["promos.view"], ...input });
const change = (input: Record<string, unknown>) =>
  ConsoleRoleUpdateSchema.parse({ reason: "Marketing asked for tags", ...input });

async function marketing(service: ConsoleRolesService): Promise<string> {
  const created = await service.create(
    admin,
    newRole({ name: "Marketing", permissions: ["promos.view", "promos.edit", "tags.view"] }),
  );
  if (!created.ok) throw new Error(created.error.message);
  return created.value.roleId;
}

describe("ConsoleRolesService.list", () => {
  it("lists the built-in roles first, then custom ones, with tab counts and the headline figures", async () => {
    const { query, service } = world();
    query.holders = { admin: 3, coordinator: 2, merchant_owner: 40, merchant_staff: 12, rider: 80 };
    query.consoleUserCount = 6;
    query.latest = { at: NOW, by: "Jha" };
    const roleId = await marketing(service);
    await service.create(admin, newRole({ name: "Old team", permissions: ["orders.view"] }));
    await service.archive(admin, "role-2", "Team merged");

    const all = await service.list(admin, parse());

    expect(all.ok).toBe(true);
    if (!all.ok) return;
    expect(all.value.rows.map((row) => row.id)).toEqual([
      "admin",
      "coordinator",
      "merchant_owner",
      "merchant_staff",
      "rider",
      roleId,
    ]);
    expect(all.value.counts).toEqual({ all: 6, built_in: 5, custom: 1, archived: 1 });
    expect(all.value.stats).toEqual({
      total: 6,
      custom: 1,
      consoleUsers: 6,
      withDelete: 2,
      lastChange: { at: NOW, by: "Jha" },
    });
    const owners = all.value.rows.find((row) => row.id === "merchant_owner");
    expect(owners).toMatchObject({
      users: 40,
      scope: "own_store",
      permissions: [],
      builtIn: "merchant_owner",
    });
  });

  it("finds roles by name or permission and filters by scope", async () => {
    const { service } = world();
    await marketing(service);
    await service.create(
      admin,
      newRole({ name: "Area lead", baseRole: "coordinator", permissions: ["orders.view"] }),
    );

    const byName = await service.list(admin, parse({ q: "market" }));
    const byPermission = await service.list(admin, parse({ q: "tags.view" }));
    const oneArea = await service.list(admin, parse({ scope: "one_area" }));
    const archived = await service.list(admin, parse({ tab: "archived" }));

    expect(byName.ok && byName.value.rows.map((r) => r.name)).toEqual(["Marketing"]);
    expect(byPermission.ok && byPermission.value.rows.map((r) => r.name)).toEqual([
      "Admin",
      "Marketing",
    ]);
    expect(oneArea.ok && oneArea.value.rows.map((r) => r.name)).toEqual([
      "Area coordinator",
      "Area lead",
    ]);
    expect(archived.ok && archived.value.total).toBe(0);
  });

  it("is for admins only", async () => {
    const { service } = world();
    const refused = await service.list(coordinator, parse());
    expect(!refused.ok && refused.error.code).toBe("FORBIDDEN");
  });
});

describe("ConsoleRolesService changes", () => {
  it("creates a custom role and records who made it", async () => {
    const { state, service } = world();
    const roleId = await marketing(service);
    expect(state.audit.at(-1)).toMatchObject({
      action: "role.create",
      entityType: "console_roles",
      entityId: roleId,
      meta: { baseRole: "admin", permissions: 3 },
    });
  });

  it("refuses a second role with the same name", async () => {
    const { service } = world();
    await marketing(service);
    const again = await service.create(admin, newRole({ name: "  marketing " }));
    expect(!again.ok && again.error.code).toBe("CONFLICT");
  });

  it("never lets a one-area role include what coordinators can't do", async () => {
    const { service } = world();
    const refused = await service.create(
      admin,
      newRole({
        name: "Area money",
        baseRole: "coordinator",
        permissions: ["orders.view", "sales.view"],
      }),
    );
    expect(!refused.ok && refused.error.message).toBe(
      "A role for one area can't include: sales.view.",
    );
  });

  it("edits a role with a reason, noting the permissions added and removed", async () => {
    const { state, service } = world();
    const roleId = await marketing(service);

    const saved = await service.update(
      admin,
      roleId,
      change({ permissions: ["promos.view", "tags.view", "tags.edit"], description: "" }),
    );

    expect(saved.ok).toBe(true);
    expect(state.audit.at(-1)).toMatchObject({
      action: "role.update",
      meta: {
        reason: "Marketing asked for tags",
        fields: "description,permissions",
        added: "tags.edit",
        removed: "promos.edit",
      },
    });
    const listed = await service.list(admin, parse({ tab: "custom" }));
    expect(listed.ok && listed.value.rows[0]).toMatchObject({
      description: null,
      permissions: ["promos.view", "tags.view", "tags.edit"],
    });
  });

  it("refuses a rename onto another role's name, an unknown role and a one-area overreach", async () => {
    const { service } = world();
    const roleId = await marketing(service);
    const lead = await service.create(
      admin,
      newRole({ name: "Area lead", baseRole: "coordinator", permissions: ["orders.view"] }),
    );
    const leadId = lead.ok ? lead.value.roleId : "";

    const clash = await service.update(admin, roleId, change({ name: "Area lead" }));
    const missing = await service.update(admin, "role-404", change({ name: "Ghost" }));
    const overreach = await service.update(admin, leadId, change({ permissions: ["roles.view"] }));

    expect(!clash.ok && clash.error.code).toBe("CONFLICT");
    expect(!missing.ok && missing.error.code).toBe("NOT_FOUND");
    expect(!overreach.ok && overreach.error.code).toBe("VALIDATION_FAILED");
  });

  it("won't let an admin change a role they hold themselves", async () => {
    const { service } = world();
    const roleId = await marketing(service);
    const narrowed = sessionUser("admin-2", [
      {
        role: "admin",
        consoleRole: { id: roleId, name: "Marketing", permissions: ["roles.edit"] },
      },
    ]);
    const refused = await service.update(narrowed, roleId, change({ name: "Growth" }));
    expect(!refused.ok && refused.error.message).toBe(
      "You have this role yourself. Ask another admin to change it.",
    );
  });

  it("archives a role nobody holds and restores it, each with a reason", async () => {
    const { state, service } = world();
    const roleId = await marketing(service);

    const archived = await service.archive(admin, roleId, "Campaign over");
    const twice = await service.archive(admin, roleId, "Campaign over");
    const restored = await service.restore(admin, roleId, "Campaign is back");
    const notArchived = await service.restore(admin, roleId, "Again");

    expect(archived.ok && restored.ok).toBe(true);
    expect(!twice.ok && twice.error.message).toBe("This role is already archived.");
    expect(!notArchived.ok && notArchived.error.message).toBe("This role is not archived.");
    expect(state.audit.slice(-2).map((a) => [a.action, a.meta["reason"]])).toEqual([
      ["role.archive", "Campaign over"],
      ["role.restore", "Campaign is back"],
    ]);
  });

  it("refuses to archive a role people still hold, or one that does not exist", async () => {
    const { query, service } = world();
    const roleId = await marketing(service);
    const index = query.roles.findIndex((role) => role.id === roleId);
    const role = query.roles[index];
    if (role) query.roles[index] = { ...role, users: 2 };

    const held = await service.archive(admin, roleId, "Tidy up");
    const missing = await service.archive(admin, "role-404", "Tidy up");
    if (role) query.roles[index] = { ...role, users: 1 };
    const one = await service.archive(admin, roleId, "Tidy up");

    expect(!held.ok && held.error.message).toBe(
      "2 people have this role. Give them another role first.",
    );
    expect(!one.ok && one.error.message).toBe(
      "1 person has this role. Give them another role first.",
    );
    expect(!missing.ok && missing.error.code).toBe("NOT_FOUND");
  });

  it("shows a custom role's recent activity", async () => {
    const { service } = world();
    const roleId = await marketing(service);
    await service.archive(admin, roleId, "Campaign over");

    const activity = await service.activity(admin, roleId);
    const missing = await service.activity(admin, "role-404");

    expect(activity.ok && activity.value.map((a) => a.action)).toEqual([
      "role.archive",
      "role.create",
    ]);
    expect(!missing.ok && missing.error.code).toBe("NOT_FOUND");
  });

  it("offers only roles in use to the Users screen", async () => {
    const { service } = world();
    const roleId = await marketing(service);
    await service.create(admin, newRole({ name: "Old team" }));
    await service.archive(admin, "role-2", "Merged");

    const assignable = await service.assignable(admin);

    expect(assignable.ok && assignable.value).toEqual([
      { id: roleId, name: "Marketing", baseRole: "admin", module: null },
    ]);
    expect((await service.assignable(coordinator)).ok).toBe(false);
  });

  it("exports the roles it lists and audits the download", async () => {
    const { state, service } = world();
    await marketing(service);

    const csv = await service.exportCsv(admin, { tab: "custom", q: undefined, scope: undefined });

    expect(csv.ok && csv.value.filename).toBe("klikgo-roles-2026-12-18.csv");
    expect(csv.ok && csv.value.body.split("\n")[1]).toContain(
      '"Marketing","custom","admin","all_areas",0',
    );
    expect(state.audit.at(-1)).toMatchObject({
      action: "console.export",
      entityType: "console_roles",
    });
    expect(
      (await service.exportCsv(coordinator, { tab: "all", q: undefined, scope: undefined })).ok,
    ).toBe(false);
  });
});

describe("ready-made module roles (Phase 14.7)", () => {
  const rolesAdmin = sessionUser("admin-3", [
    {
      role: "admin",
      consoleRole: {
        id: "module-roles",
        name: "Roles admin",
        permissions: ["roles.view", "roles.create", "roles.edit", "roles.delete"],
      },
    },
  ]);

  it("lists one ready-made role per module with the built-in roles, in module order", async () => {
    const { query, service } = world();
    query.seedModuleRoles();
    await marketing(service);

    const builtIn = await service.list(admin, parse({ tab: "built_in" }));
    const custom = await service.list(admin, parse({ tab: "custom" }));

    expect(builtIn.ok && builtIn.value.rows.map((row) => row.module ?? row.builtIn)).toEqual([
      "admin",
      "coordinator",
      "merchant_owner",
      "merchant_staff",
      "rider",
      ...CONSOLE_MODULES,
    ]);
    expect(builtIn.ok && builtIn.value.counts).toEqual({
      all: 18,
      built_in: 17,
      custom: 1,
      archived: 0,
    });
    expect(builtIn.ok && builtIn.value.stats.custom).toBe(1);
    expect(custom.ok && custom.value.rows.map((row) => row.name)).toEqual(["Marketing"]);
    const riders = builtIn.ok ? builtIn.value.rows.find((row) => row.module === "riders") : null;
    expect(riders).toMatchObject({
      id: "module-riders",
      builtIn: null,
      name: "Riders admin",
      baseRole: "admin",
      scope: "all_areas",
      permissions: ["riders.view", "riders.create", "riders.edit", "riders.delete"],
      updatedAt: null,
    });
  });

  it("can't be edited, archived or restored", async () => {
    const { query, service } = world();
    query.seedModuleRoles();

    const edited = await service.update(admin, "module-riders", change({ name: "Fleet" }));
    const archived = await service.archive(admin, "module-riders", "Not needed");
    const restored = await service.restore(admin, "module-riders", "Back");

    for (const result of [edited, archived, restored]) {
      expect(!result.ok && result.error.message).toBe(
        "Ready-made roles can't be changed. Add a custom role instead.",
      );
    }
  });

  it("is offered to the Users screen before custom roles", async () => {
    const { query, service } = world();
    query.seedModuleRoles();
    await marketing(service);

    const assignable = await service.assignable(admin);

    expect(assignable.ok && assignable.value.map((role) => role.module)).toEqual([
      ...CONSOLE_MODULES,
      null,
    ]);
    expect(assignable.ok && assignable.value[2]).toEqual({
      id: "module-riders",
      name: "Riders admin",
      baseRole: "admin",
      module: "riders",
    });
  });

  it("exports ready-made roles as such", async () => {
    const { query, service } = world();
    query.seedModuleRoles();

    const csv = await service.exportCsv(admin, {
      tab: "built_in",
      q: "riders admin",
      scope: undefined,
    });

    expect(csv.ok && csv.value.body.split("\n")[1]).toContain(
      '"Riders admin","ready-made","admin","all_areas",0',
    );
  });

  it("lets a Roles admin build a role only from permissions they hold", async () => {
    const { service } = world();
    const own = await service.create(
      rolesAdmin,
      newRole({ name: "Role reviewer", permissions: ["roles.view"] }),
    );
    const beyond = await service.create(
      rolesAdmin,
      newRole({ name: "Promo team", permissions: ["promos.view"] }),
    );

    expect(own.ok).toBe(true);
    expect(!beyond.ok && beyond.error.code).toBe("FORBIDDEN");
    expect(!beyond.ok && beyond.error.message).toBe(
      "Your role can only give permissions it has itself. Ask a full admin.",
    );
  });

  it("lets a Roles admin rename any custom role but not change permissions beyond their own", async () => {
    const { service } = world();
    const roleId = await marketing(service);
    const reviewer = await service.create(
      admin,
      newRole({ name: "Role reviewer", permissions: ["roles.view"] }),
    );
    const reviewerId = reviewer.ok ? reviewer.value.roleId : "";

    const renamed = await service.update(rolesAdmin, roleId, change({ name: "Growth" }));
    const narrowed = await service.update(
      rolesAdmin,
      roleId,
      change({ permissions: ["promos.view"] }),
    );
    const widened = await service.update(
      rolesAdmin,
      reviewerId,
      change({ permissions: ["roles.view", "sales.view"] }),
    );
    const within = await service.update(
      rolesAdmin,
      reviewerId,
      change({ permissions: ["roles.view", "roles.edit"] }),
    );

    expect(renamed.ok).toBe(true);
    expect(!narrowed.ok && narrowed.error.code).toBe("FORBIDDEN");
    expect(!widened.ok && widened.error.code).toBe("FORBIDDEN");
    expect(within.ok).toBe(true);
  });
});
