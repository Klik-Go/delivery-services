import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { CONSOLE_PERMISSIONS } from "@klikgo/types";
import { describe, expect, it } from "vitest";
import { allows, API_RULES, apiRuleFor, pageRuleFor, PAGE_RULES } from "./console-rules";

const APP = fileURLToPath(new URL("../app/", import.meta.url));

function filesNamed(dir: string, name: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return filesNamed(path, name);
    return entry.name === name ? [path] : [];
  });
}

/** "GET /api/admin/orders/[orderId]" for each method each admin route file exports. */
function adminRouteKeys(): string[] {
  return filesNamed(join(APP, "api", "admin"), "route.ts").flatMap((file) => {
    const path = `/${relative(APP, file).split(sep).slice(0, -1).join("/")}`;
    const methods = [
      ...readFileSync(file, "utf8").matchAll(
        /export async function (GET|POST|PATCH|PUT|DELETE)\b/g,
      ),
    ].map((match) => match[1]);
    return methods.map((method) => `${method} ${path}`);
  });
}

describe("console rules", () => {
  it("lists every /api/admin route and method, and nothing that no longer exists", () => {
    expect(adminRouteKeys().sort()).toEqual(Object.keys(API_RULES).sort());
  });

  it("only uses known console permissions", () => {
    const rules = [...Object.values(API_RULES), ...PAGE_RULES.map(([, rule]) => rule)];
    for (const rule of rules) {
      if (rule === "console" || rule === "full_admin") continue;
      expect(CONSOLE_PERMISSIONS).toContain(rule);
    }
  });

  it("covers every console page", () => {
    for (const file of filesNamed(join(APP, "admin"), "page.tsx")) {
      const path = `/${relative(APP, file).split(sep).slice(0, -1).join("/")}`;
      expect(pageRuleFor(path), path).toBeDefined();
    }
  });

  it("matches ids in a path, preferring literal segments", () => {
    expect(apiRuleFor("GET", "/api/admin/orders/customer")).toBe("orders.create");
    expect(apiRuleFor("GET", "/api/admin/orders/0b9c2a4e-0000-4000-8000-000000000000")).toBe(
      "orders.view",
    );
    expect(apiRuleFor("POST", "/api/admin/console/tags/abc/archive")).toBe("tags.delete");
    expect(apiRuleFor("HEAD", "/api/admin/console/users")).toBe("users.view");
    expect(apiRuleFor("DELETE", "/api/admin/console/users")).toBeUndefined();
    expect(apiRuleFor("GET", "/api/admin/unknown")).toBeUndefined();
  });

  it("picks the longest page prefix", () => {
    expect(pageRuleFor("/admin")).toBe("console");
    expect(pageRuleFor("/admin/zones/manage")).toBe("areas.view");
    expect(pageRuleFor("/admin/settings")).toBe("full_admin");
    expect(pageRuleFor("/admins")).toBe(undefined);
    expect(pageRuleFor("/merchant")).toBeUndefined();
  });

  it("lets the viewer through when they hold the permission", () => {
    const marketing = { fullAdmin: false, permissions: ["promos.view" as const] };
    expect(allows(marketing, "console")).toBe(true);
    expect(allows(marketing, "promos.view")).toBe(true);
    expect(allows(marketing, "orders.view")).toBe(false);
    expect(allows(marketing, "full_admin")).toBe(false);
    expect(allows({ fullAdmin: true, permissions: [] }, "full_admin")).toBe(true);
  });
});
