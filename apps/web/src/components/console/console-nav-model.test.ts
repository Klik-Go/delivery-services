import { describe, expect, it } from "vitest";
import { consoleNav, initials, isCurrent } from "./console-nav-model";

describe("console navigation", () => {
  it("gives admins every section in the canvas order", () => {
    const groups = consoleNav(true);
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
    expect(groups.flatMap((g) => g.entries.map((e) => e.key))).toContain("users");
  });

  it("hides platform-wide sections from area coordinators", () => {
    const keys = consoleNav(false).flatMap((g) => g.entries.map((e) => e.key));
    expect(keys).toEqual([
      "dashboard",
      "orders",
      "riders",
      "merchants",
      "areas",
      "payouts",
      "applications",
      "tickets",
    ]);
    expect(consoleNav(false).map((g) => g.key)).not.toContain("people");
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
