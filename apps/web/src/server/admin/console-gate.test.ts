import { AuthorizationService, type SessionUser } from "@klikgo/core";
import { sessionUser } from "@klikgo/core/testing";
import {
  CONSOLE_MODULES,
  MODULE_ROLE_NAMES,
  modulePermissions,
  type ConsoleModule,
} from "@klikgo/types";
import { describe, expect, it, vi } from "vitest";
import { API_RULES, PAGE_RULES, type ConsoleRule } from "@/lib/console-rules";

const state: { user: SessionUser | null } = { user: null };
const authz = new AuthorizationService();

vi.mock("@/server/auth/session", () => ({ getSessionUser: () => Promise.resolve(state.user) }));
vi.mock("@/server/container", () => ({ getContainer: () => ({ authz }) }));

const { consoleGate, meetsRule } = await import("./console-gate");

const ID = "0b9c2a4e-0000-4000-8000-000000000000";

/** Someone holding only a module's ready-made role (Phase 14.7). */
function moduleAdmin(module: ConsoleModule): SessionUser {
  return sessionUser(`admin-${module}`, [
    {
      role: "admin",
      consoleRole: {
        id: `module-${module}`,
        name: MODULE_ROLE_NAMES[module],
        permissions: modulePermissions(module),
      },
    },
  ]);
}

/** What someone with only this module's role may reach: its own permissions and the overview. */
function opensFor(module: ConsoleModule, rule: ConsoleRule): boolean {
  return rule === "console" || rule.startsWith(`${module}.`);
}

describe("console gate with a module's ready-made role", () => {
  it.each(CONSOLE_MODULES)(
    "lets the %s admin through every route of that module and refuses every other",
    async (module) => {
      state.user = moduleAdmin(module);
      for (const [key, rule] of Object.entries(API_RULES)) {
        const [method = "GET", path = ""] = key.split(" ");
        const url = `http://localhost${path.replace(/\[[^\]]+\]/g, ID)}`;
        const refused = await consoleGate(new Request(url, { method }));
        if (opensFor(module, rule)) {
          expect(refused, key).toBeNull();
        } else {
          expect(refused?.code, key).toBe("FORBIDDEN");
          expect(refused?.message, key).toBe("Your role doesn't include this.");
        }
      }
    },
  );

  it.each(CONSOLE_MODULES)("shows the %s admin only that module's pages", (module) => {
    const user = moduleAdmin(module);
    for (const [prefix, rule] of PAGE_RULES) {
      expect(meetsRule(user, rule), prefix).toBe(opensFor(module, rule));
    }
  });

  it("gives the Riders admin every rider action and nothing in Settings", async () => {
    state.user = moduleAdmin("riders");
    const allowed = [
      "GET /api/admin/console/riders",
      "POST /api/admin/riders",
      `PATCH /api/admin/riders/${ID}`,
      `POST /api/admin/riders/${ID}/status`,
    ];
    for (const key of allowed) {
      const [method = "GET", path = ""] = key.split(" ");
      expect(await consoleGate(new Request(`http://localhost${path}`, { method }))).toBeNull();
    }
    const settings = await consoleGate(
      new Request("http://localhost/api/admin/settings/flags", { method: "GET" }),
    );
    expect(settings?.message).toBe("Your role doesn't include this.");
  });
});
