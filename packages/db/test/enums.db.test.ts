import {
  CONSOLE_MODULES,
  CONSOLE_PERMISSIONS,
  MODULE_ROLE_NAMES,
  modulePermissions,
  ORDER_STATUS_TRANSITIONS,
  POSTGRES_ENUMS,
} from "@klikgo/types";
import { expect, it } from "vitest";
import { describeDb, useRollbackTransaction } from "./support";

describeDb("database enums match the shared TypeScript enums", () => {
  const { db } = useRollbackTransaction();

  it.each(Object.entries(POSTGRES_ENUMS))(
    "keeps %s identical in Postgres and packages/types",
    async (type, values) => {
      const { rows } = await db().query<{ value: string }>(
        `select unnest(enum_range(null::public.${type}))::text as value`,
      );
      expect(rows.map((r) => r.value)).toEqual([...values]);
    },
  );

  it("keeps the order status transition table identical to ORDER_STATUS_TRANSITIONS", async () => {
    const { rows } = await db().query<{ from_status: string; to_status: string }>(
      `select from_status::text, to_status::text from public.order_status_transitions order by 1, 2`,
    );
    const expected = Object.entries(ORDER_STATUS_TRANSITIONS)
      .flatMap(([from, tos]) => tos.map((to) => ({ from_status: from, to_status: to })))
      .sort(
        (a, b) =>
          a.from_status.localeCompare(b.from_status) || a.to_status.localeCompare(b.to_status),
      );
    expect(rows).toEqual(expected);
  });

  it("keeps the console permission list identical to CONSOLE_PERMISSIONS", async () => {
    const { rows } = await db().query<{ value: string }>(
      `select unnest(private.console_permissions()) as value`,
    );
    expect(rows.map((r) => r.value)).toEqual([...CONSOLE_PERMISSIONS]);
  });

  it("has one ready-made admin role per console module, matching MODULE_ROLE_NAMES", async () => {
    const { rows } = await db().query<{
      module: string;
      name: string;
      base_role: string;
      permissions: string[];
      archived_at: Date | null;
    }>(
      `select module, name, base_role::text as base_role, permissions, archived_at
         from public.console_roles where module is not null`,
    );
    const byModule = new Map(rows.map((row) => [row.module, row]));
    expect(rows).toHaveLength(CONSOLE_MODULES.length);
    for (const module of CONSOLE_MODULES) {
      expect(byModule.get(module)).toEqual({
        module,
        name: MODULE_ROLE_NAMES[module],
        base_role: "admin",
        permissions: modulePermissions(module),
        archived_at: null,
      });
    }
  });
});
