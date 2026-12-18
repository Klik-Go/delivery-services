import { CONSOLE_MODULES, CONSOLE_PERMISSIONS, modulePermissions } from "@klikgo/types";
import { describe, expect, it } from "vitest";
import { AuthorizationService } from "./authorization-service";
import {
  BUILT_IN_CONSOLE_PERMISSIONS,
  canHandOut,
  consolePermissionsOf,
  grantReach,
  isConsoleRoleBase,
  isFullAdmin,
  permission,
} from "./console-permissions";
import type { RoleGrant, SessionUser } from "./session-user";

const authz = new AuthorizationService();

function user(roles: RoleGrant[], aal: "aal1" | "aal2" = "aal2"): SessionUser {
  return { id: "u-1", phone: null, email: null, roles, aal };
}
const admin: RoleGrant = { role: "admin", merchantId: null, zoneId: null };
const coordinator: RoleGrant = { role: "coordinator", merchantId: null, zoneId: "z-1" };
const owner: RoleGrant = { role: "merchant_owner", merchantId: "m-1", zoneId: null };
const marketing: RoleGrant = {
  ...admin,
  consoleRole: {
    id: "cr-1",
    name: "Marketing",
    permissions: ["promos.view", "promos.edit", "tags.view"],
  },
};

describe("console permissions", () => {
  it("gives a full admin every console permission", () => {
    expect([...consolePermissionsOf(user([admin]))]).toEqual([...CONSOLE_PERMISSIONS]);
    expect(isFullAdmin(user([admin]))).toBe(true);
  });

  it("gives a coordinator orders and riders, and read-only stores and areas", () => {
    const held = consolePermissionsOf(user([coordinator]));
    expect(held.has("orders.delete")).toBe(true);
    expect(held.has("riders.create")).toBe(true);
    expect(held.has("merchants.view")).toBe(true);
    expect(held.has("merchants.edit")).toBe(false);
    expect(held.has("sales.view")).toBe(false);
    expect(held.has("users.view")).toBe(false);
  });

  it("gives store and rider roles no console permission", () => {
    expect(consolePermissionsOf(user([owner])).size).toBe(0);
    expect(BUILT_IN_CONSOLE_PERMISSIONS.rider).toEqual([]);
  });

  it("keeps only the custom role's permissions on a narrowed admin", () => {
    const held = consolePermissionsOf(user([marketing]));
    expect([...held].sort()).toEqual(["promos.edit", "promos.view", "tags.view"]);
    expect(isFullAdmin(user([marketing]))).toBe(false);
  });

  it("never lets a custom role add what its coordinator base lacks", () => {
    const areaLead: RoleGrant = {
      ...coordinator,
      consoleRole: { id: "cr-2", name: "Area lead", permissions: ["orders.view", "sales.view"] },
    };
    expect([...consolePermissionsOf(user([areaLead]))]).toEqual(["orders.view"]);
  });

  it("adds up the permissions of every console grant a person holds", () => {
    const held = consolePermissionsOf(user([marketing, coordinator]));
    expect(held.has("tags.view")).toBe(true);
    expect(held.has("riders.edit")).toBe(true);
    expect(held.has("sales.view")).toBe(false);
  });

  it("names the roles a custom role can be built on", () => {
    expect(isConsoleRoleBase("admin")).toBe(true);
    expect(isConsoleRoleBase("coordinator")).toBe(true);
    expect(isConsoleRoleBase("merchant_owner")).toBe(false);
    expect(permission("logs", "view")).toBe("logs.view");
  });

  it("checks one console permission, with the authenticator step for staff", () => {
    const promosEdit = { type: "console.permission", permission: "promos.edit" } as const;
    const ordersView = { type: "console.permission", permission: "orders.view" } as const;
    expect(authz.can(user([marketing]), promosEdit)).toBe(true);
    expect(authz.decide(user([marketing]), ordersView)).toEqual({
      allowed: false,
      reason: "forbidden",
    });
    expect(authz.decide(user([marketing], "aal1"), promosEdit)).toEqual({
      allowed: false,
      reason: "mfa_required",
    });
    expect(authz.decide(user([owner]), ordersView)).toEqual({
      allowed: false,
      reason: "forbidden",
    });
    expect(authz.decide(null, ordersView)).toEqual({ allowed: false, reason: "unauthenticated" });
  });

  it("keeps settings and system tools for full admins", () => {
    const tools = { type: "console.full_admin" } as const;
    expect(authz.can(user([admin]), tools)).toBe(true);
    expect(authz.can(user([marketing]), tools)).toBe(false);
    expect(authz.can(user([coordinator]), tools)).toBe(false);
  });
});

describe("ready-made module roles (Phase 14.7)", () => {
  const moduleRole = (module: (typeof CONSOLE_MODULES)[number]): RoleGrant => ({
    ...admin,
    consoleRole: { id: `module-${module}`, name: module, permissions: modulePermissions(module) },
  });

  it("gives each module role every operation of its own module and nothing else", () => {
    for (const module of CONSOLE_MODULES) {
      const held = [...consolePermissionsOf(user([moduleRole(module)]))];
      expect(held).toEqual(CONSOLE_PERMISSIONS.filter((p) => p.startsWith(`${module}.`)));
      expect(isFullAdmin(user([moduleRole(module)]))).toBe(false);
    }
    expect(modulePermissions("logs")).toEqual(["logs.view"]);
    expect(modulePermissions("riders")).toEqual([
      "riders.view",
      "riders.create",
      "riders.edit",
      "riders.delete",
    ]);
  });

  it("works out what one grant opens in the console", () => {
    expect(grantReach("admin", null)).toBe("full");
    expect(grantReach("coordinator", null)).toEqual(BUILT_IN_CONSOLE_PERMISSIONS.coordinator);
    expect(grantReach("admin", ["promos.view"])).toEqual(["promos.view"]);
    expect(grantReach("coordinator", ["orders.view", "sales.view"])).toEqual(["orders.view"]);
    expect(grantReach("merchant_owner", null)).toEqual([]);
  });

  it("lets a full admin hand out anything", () => {
    expect(canHandOut(user([admin]), "full")).toBe(true);
    expect(canHandOut(user([admin]), CONSOLE_PERMISSIONS)).toBe(true);
  });

  it("lets a narrowed admin hand out only what they hold, and never full admin", () => {
    const usersAdmin = user([moduleRole("users")]);
    expect(canHandOut(usersAdmin, ["users.view", "users.edit"])).toBe(true);
    expect(canHandOut(usersAdmin, [])).toBe(true);
    expect(canHandOut(usersAdmin, ["users.view", "promos.view"])).toBe(false);
    expect(canHandOut(usersAdmin, BUILT_IN_CONSOLE_PERMISSIONS.coordinator)).toBe(false);
    expect(canHandOut(usersAdmin, "full")).toBe(false);
  });
});
