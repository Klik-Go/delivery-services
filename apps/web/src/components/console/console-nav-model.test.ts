import { BUILT_IN_CONSOLE_PERMISSIONS } from "@klikgo/core";
import { describe, expect, it } from "vitest";
import { consoleNav, initials, isCurrent } from "./console-nav-model";

const ADMIN = { fullAdmin: true, permissions: BUILT_IN_CONSOLE_PERMISSIONS.admin };
const COORDINATOR = { fullAdmin: false, permissions: BUILT_IN_CONSOLE_PERMISSIONS.coordinator };
const keysOf = (groups: ReturnType<typeof consoleNav>): string[] =>
  groups.flatMap((g) => g.entries.map((e) => e.key));

describe("console navigation", () => {
  it("gives admins every section in the canvas order", () => {
    const groups = consoleNav(ADMIN);
    expect(groups.map((g) => g.key)).toEqual([
      "overview",
      "operations",
      "catalog",
      "coverage",
      "finance",
      "people",
      "insight",
      "tools",
    ]);
    expect(groups.find((g) => g.key === "people")?.entries.map((e) => [e.key, e.href])).toEqual([
      ["users", "/admin/users"],
      ["roles", "/admin/roles"],
      ["betaTesters", "/admin/beta-testers"],
    ]);
    expect(groups.find((g) => g.key === "insight")?.entries.map((e) => e.key)).toEqual([
      "reports",
      "logs",
    ]);
  });

  it("lists Product tags before Promo codes under catalog and marketing, for admins only", () => {
    const catalog = consoleNav(ADMIN).find((g) => g.key === "catalog");
    expect(catalog?.entries.map((e) => [e.key, e.href])).toEqual([
      ["tags", "/admin/tags"],
      ["promos", "/admin/promos"],
    ]);
    expect(consoleNav(COORDINATOR).map((g) => g.key)).not.toContain("catalog");
  });

  it("hides platform-wide sections from area coordinators", () => {
    const keys = keysOf(consoleNav(COORDINATOR));
    expect(keys).toEqual([
      "dashboard",
      "orders",
      "riders",
      "merchants",
      "areas",
      "payouts",
      "support",
      "tickets",
    ]);
    expect(consoleNav(COORDINATOR).map((g) => g.key)).not.toContain("people");
  });

  it("lists only what a custom console role keeps, plus the dashboard", () => {
    const marketing = {
      fullAdmin: false,
      permissions: ["promos.view", "tags.view", "logs.view"] as const,
    };
    expect(keysOf(consoleNav({ ...marketing, permissions: [...marketing.permissions] }))).toEqual([
      "dashboard",
      "tags",
      "promos",
      "logs",
    ]);
  });

  it("marks the dashboard only on its own page and sections on their sub-pages", () => {
    expect(isCurrent("/admin", "/admin")).toBe(true);
    expect(isCurrent("/admin", "/admin/orders")).toBe(false);
    expect(isCurrent("/admin/orders", "/admin/orders/abc")).toBe(true);
    expect(isCurrent("/admin/stores", "/admin/storesque")).toBe(false);
  });

  it("makes initials for the avatar", () => {
    expect(initials("Jha Reyes")).toBe("JR");
    expect(initials("  maria clara de la cruz ")).toBe("MC");
    expect(initials("Jha")).toBe("J");
    expect(initials(null)).toBe("KG");
  });
});
