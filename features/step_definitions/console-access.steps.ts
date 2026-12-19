import assert from "node:assert/strict";
import { Given, Then, When } from "@cucumber/cucumber";
import type { ApiClient } from "../support/api-client";
import { signedInStaff } from "../support/staff-session";
import type { KlikWorld } from "../support/world";

/*
 * Phase 14.2d: Users, Roles and permissions, and Activity logs through the console's BFF
 * routes. Roles a scenario adds are removed afterwards (the console-records After hook runs the
 * cleanups); the people it signs in are throwaway accounts.
 */

interface Teammate {
  readonly client: ApiClient;
  readonly userId: string;
  readonly name: string;
}

interface RoleRowWire {
  id: string;
  name: string;
  builtIn: string | null;
  module: string | null;
  permissions: string[];
  archivedAt: string | null;
}

interface UserRowWire {
  id: string;
  status: string;
  grants: { id: string; role: string; consoleRoleId: string | null }[];
}

interface LogRowWire {
  action: string;
  actorId: string | null;
}

const teammates = new WeakMap<KlikWorld, Map<string, Teammate>>();

function teammate(world: KlikWorld, name: string): Teammate {
  const person = teammates.get(world)?.get(name);
  assert.ok(person, `${name} is not signed in`);
  return person;
}

function admin(world: KlikWorld): ApiClient {
  assert.ok(world.ops.admin, "No admin is signed in");
  return world.ops.admin.client;
}

function rows<Row>(world: KlikWorld): Row[] {
  const response = world.response();
  assert.equal(response.status, 200, response.bodyText);
  return (response.json as { data: { rows: Row[] } }).data.rows;
}

async function removeRole(world: KlikWorld, name: string): Promise<void> {
  await world.db.query(
    `update public.user_roles set console_role_id = null
      where console_role_id in (select id from public.console_roles where name = $1)`,
    [name],
  );
  await world.db.query("delete from public.console_roles where name = $1", [name]);
}

async function roleByName(world: KlikWorld, name: string, tab = "all"): Promise<RoleRowWire> {
  world.lastResponse = await admin(world).request(
    "GET",
    `/api/admin/console/roles?tab=${tab}&q=${encodeURIComponent(name)}`,
  );
  const row = rows<RoleRowWire>(world).find((role) => role.name === name);
  assert.ok(row, `The role ${name} is not listed under ${tab}`);
  return row;
}

async function adminGrant(world: KlikWorld, person: Teammate): Promise<string> {
  const [row] = await world.db.query<{ id: string }>(
    "select id from public.user_roles where user_id = $1 and role = 'admin'",
    [person.userId],
  );
  assert.ok(row, `${person.name} has no admin role`);
  return row.id;
}

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

Given("a second admin {string} is signed in", async function (this: KlikWorld, name: string) {
  const person = await signedInStaff(this, "admin");
  await this.db.query("update public.profiles set full_name = $1 where id = $2", [
    name,
    person.userId,
  ]);
  const known = teammates.get(this) ?? new Map<string, Teammate>();
  known.set(name, { ...person, name });
  teammates.set(this, known);
});

When(
  /^the admin (disables|enables) (.+) because "([^"]+)"$/,
  async function (this: KlikWorld, verb: string, name: string, reason: string) {
    const userId =
      name === "their own account" ? (this.ops.admin?.userId ?? "") : teammate(this, name).userId;
    this.lastResponse = await admin(this).post(
      `/api/admin/console/users/${userId}/${verb === "disables" ? "disable" : "enable"}`,
      { reason },
    );
  },
);

Then(
  "the Users list shows {} as {string}",
  async function (this: KlikWorld, name: string, status: string) {
    const person = teammate(this, name);
    this.lastResponse = await admin(this).request(
      "GET",
      `/api/admin/console/users?tab=all&q=${encodeURIComponent(name)}`,
    );
    const row = rows<UserRowWire>(this).find((user) => user.id === person.userId);
    assert.ok(row, `${name} is not listed`);
    assert.equal(row.status, status);
  },
);

// ---------------------------------------------------------------------------
// Roles
// ---------------------------------------------------------------------------

async function addRole(
  world: KlikWorld,
  baseRole: string,
  name: string,
  permissions: string,
): Promise<void> {
  await removeRole(world, name);
  world.consoleRecords.cleanups.push(() => removeRole(world, name));
  world.lastResponse = await admin(world).post("/api/admin/console/roles", {
    name,
    baseRole,
    permissions: permissions.split(",").map((permission) => permission.trim()),
  });
}

When(
  /^the admin adds the (admin|coordinator) role "([^"]+)" with "([^"]+)"$/,
  async function (this: KlikWorld, base: string, name: string, permissions: string) {
    await addRole(this, base, name, permissions);
  },
);

Given(
  /^the admin added the (admin|coordinator) role "([^"]+)" with "([^"]+)"$/,
  async function (this: KlikWorld, base: string, name: string, permissions: string) {
    await addRole(this, base, name, permissions);
    assert.equal(this.lastResponse?.status, 201, this.lastResponse?.bodyText ?? "");
  },
);

Then(
  /^the Roles list shows "([^"]+)" as a custom role with (\d+) permissions?$/,
  async function (this: KlikWorld, name: string, count: string) {
    const role = await roleByName(this, name);
    assert.equal(role.builtIn, null);
    assert.equal(role.archivedAt, null);
    assert.equal(role.permissions.length, Number(count));
  },
);

When(
  /^the admin (?:narrows|narrowed) (.+) to "([^"]+)" because "([^"]+)"$/,
  async function (this: KlikWorld, name: string, roleName: string, reason: string) {
    const person = teammate(this, name);
    const role = await roleByName(this, roleName);
    this.lastResponse = await admin(this).request(
      "PATCH",
      `/api/admin/console/users/${person.userId}`,
      {
        json: { consoleRoles: { [await adminGrant(this, person)]: role.id }, reason },
      },
    );
    assert.equal(this.lastResponse.status, 200, this.lastResponse.bodyText);
  },
);

When(
  /^the admin gives (.+) full admin access back because "([^"]+)"$/,
  async function (this: KlikWorld, name: string, reason: string) {
    const person = teammate(this, name);
    this.lastResponse = await admin(this).request(
      "PATCH",
      `/api/admin/console/users/${person.userId}`,
      {
        json: { consoleRoles: { [await adminGrant(this, person)]: null }, reason },
      },
    );
    assert.equal(this.lastResponse.status, 200, this.lastResponse.bodyText);
  },
);

Then(
  /^the Roles list shows "([^"]+)" as a ready-made role with (\d+) permissions?$/,
  async function (this: KlikWorld, name: string, count: string) {
    const role = await roleByName(this, name, "built_in");
    assert.equal(role.builtIn, null);
    assert.ok(role.module, `${name} is not a ready-made role`);
    assert.equal(role.permissions.length, Number(count));
  },
);

When(
  /^the admin renames the role "([^"]+)" to "([^"]+)" because "([^"]+)"$/,
  async function (this: KlikWorld, name: string, newName: string, reason: string) {
    const role = await roleByName(this, name);
    this.lastResponse = await admin(this).request("PATCH", `/api/admin/console/roles/${role.id}`, {
      json: { name: newName, reason },
    });
  },
);

When(
  /^the admin (archives|restores) the role "([^"]+)" because "([^"]+)"$/,
  async function (this: KlikWorld, verb: string, name: string, reason: string) {
    const role = await roleByName(this, name, verb === "restores" ? "archived" : "all");
    this.lastResponse = await admin(this).post(
      `/api/admin/console/roles/${role.id}/${verb === "archives" ? "archive" : "restore"}`,
      { reason },
    );
  },
);

Then("the archived Roles list shows {string}", async function (this: KlikWorld, name: string) {
  const role = await roleByName(this, name, "archived");
  assert.ok(role.archivedAt, `${name} is not archived`);
});

// ---------------------------------------------------------------------------
// What a narrowed or disabled person can reach
// ---------------------------------------------------------------------------

const LISTS: Record<string, string> = {
  "Promo codes list": "/api/admin/console/promos",
  "Orders list": "/api/admin/console/orders",
  "Riders list": "/api/admin/console/riders",
  "Users list": "/api/admin/console/users",
};

Then(/^(.+) can open the (.+ list)$/, async function (this: KlikWorld, name: string, list: string) {
  const path = LISTS[list];
  assert.ok(path, `Unknown list ${list}`);
  const response = await teammate(this, name).client.request("GET", path);
  assert.equal(response.status, 200, response.bodyText);
});

Then(
  /^(.+) is refused the (.+ list) with code "([^"]+)"$/,
  async function (this: KlikWorld, name: string, list: string, code: string) {
    const path = LISTS[list];
    assert.ok(path, `Unknown list ${list}`);
    this.lastResponse = await teammate(this, name).client.request("GET", path);
    const body = this.lastResponse.json as { error?: { code?: string } };
    assert.equal(body.error?.code, code, this.lastResponse.bodyText);
  },
);

Then(
  /^(.+) is refused creating a promo code with code "([^"]+)"$/,
  async function (this: KlikWorld, name: string, code: string) {
    this.lastResponse = await teammate(this, name).client.post("/api/admin/promos", {});
    const body = this.lastResponse.json as { error?: { code?: string } };
    assert.equal(body.error?.code, code, this.lastResponse.bodyText);
  },
);

When(/^(.+) invites a full admin$/, async function (this: KlikWorld, name: string) {
  this.lastResponse = await teammate(this, name).client.post("/api/admin/console/users", {
    fullName: "Would Be Admin",
    email: `would-be-admin-${String(Date.now())}@example.test`,
    role: "admin",
  });
});

When(
  /^the coordinator opens the (Users list|Roles list|Activity logs)$/,
  async function (this: KlikWorld, screen: string) {
    assert.ok(this.ops.coordinator, "No coordinator is signed in");
    const path = screen === "Users list" ? "users" : screen === "Roles list" ? "roles" : "logs";
    this.lastResponse = await this.ops.coordinator.client.request(
      "GET",
      `/api/admin/console/${path}`,
    );
  },
);

// ---------------------------------------------------------------------------
// Activity logs
// ---------------------------------------------------------------------------

When("the admin opens today's sign-ins in the Activity logs", async function (this: KlikWorld) {
  this.lastResponse = await admin(this).request(
    "GET",
    `/api/admin/console/logs?tab=sign_ins&range=today&actor=${this.ops.admin?.userId ?? ""}`,
  );
});

Then("the admin's own sign-in is listed", function (this: KlikWorld) {
  const listed = rows<LogRowWire>(this);
  assert.ok(
    listed.some((row) => row.action === "auth.sign_in" && row.actorId === this.ops.admin?.userId),
    "The admin's sign-in is not in the activity log",
  );
});
