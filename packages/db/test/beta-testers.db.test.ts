import { beforeEach, expect, it } from "vitest";
import { describeDb, failureOf, useRollbackTransaction } from "./support";
import { buildWorld, type World } from "./world";

/** Phase 14.11: the beta list keeps one active row per number, and leaves with the account. */
describeDb("beta testers: rules the database keeps", () => {
  const { db, fx } = useRollbackTransaction();
  let w: World;

  beforeEach(async () => {
    w = await buildWorld(db(), fx());
  });

  const listed = async (phone: string): Promise<number> => {
    const { rows } = await db().query<{ n: number }>(
      "select count(*)::int as n from public.beta_testers where phone = $1 and removed_at is null",
      [phone],
    );
    return rows[0]?.n ?? 0;
  };

  it("keeps a number on the list once, but a removed number can be added again", async () => {
    const insert = (phone: string) =>
      db().query("insert into public.beta_testers (phone) values ($1)", [phone]);
    expect(await failureOf(db(), () => insert("+639950000001"))).toMatch(/duplicate key/);
    await insert("+639950000002");
    expect(await listed("+639950000002")).toBe(1);
  });

  it("refuses a number that is not a Philippine mobile, or a removal with no time", async () => {
    expect(
      await failureOf(db(), () =>
        db().query("insert into public.beta_testers (phone) values ('09171234567')"),
      ),
    ).toMatch(/check/);
    expect(
      await failureOf(db(), () =>
        db().query(
          "insert into public.beta_testers (phone, removed_by) values ('+639950000003', $1)",
          [w.users.admin],
        ),
      ),
    ).toMatch(/check/);
  });

  it("starts with the beta-list-only switch off", async () => {
    const { rows } = await db().query<{ enabled: boolean }>(
      "select enabled from public.feature_flags where key = 'beta_list_only'",
    );
    expect(rows).toEqual([{ enabled: false }]);
  });

  it("erasing a customer's account takes their number off the beta list", async () => {
    await db().query("update public.profiles set phone = '+639950000010' where id = $1", [
      w.users.customer1,
    ]);
    await db().query("insert into public.beta_testers (phone) values ('+639950000010')");
    await db().query("select private.erase_account($1)", [w.users.customer1]);
    expect(await listed("+639950000010")).toBe(0);
    expect(await listed("+639950000001")).toBe(1);
  });
});
