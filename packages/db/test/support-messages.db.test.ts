import { beforeEach, expect, it } from "vitest";
import { describeDb, failureOf, useRollbackTransaction } from "./support";
import { buildWorld, type World } from "./world";

/** Phase 14.5: support messages keep their shape, and leave with the customer's account. */
describeDb("support messages: rules the database keeps", () => {
  const { db, fx } = useRollbackTransaction();
  let w: World;

  beforeEach(async () => {
    w = await buildWorld(db(), fx());
  });

  const count = async (customerId: string): Promise<number> => {
    const { rows } = await db().query<{ n: number }>(
      "select count(*)::int as n from public.support_messages where customer_id = $1",
      [customerId],
    );
    return rows[0]?.n ?? 0;
  };

  it("rejects a message that is too short, a bad reference, or a zone without an order", async () => {
    const insert = (code: string, body: string, zoneId: string | null) =>
      db().query(
        `insert into public.support_messages (code, customer_id, zone_id, topic, body)
         values ($1, $2, $3, 'other', $4)`,
        [code, w.users.customer2, zoneId, body],
      );
    expect(await failureOf(db(), () => insert("SUP-DDDDD4", "too short", null))).toMatch(/check/);
    expect(await failureOf(db(), () => insert("bad", "Long enough message", null))).toMatch(
      /check/,
    );
    expect(
      await failureOf(db(), () => insert("SUP-DDDDD4", "Long enough message", w.zoneA)),
    ).toMatch(/check/);
  });

  it("a resolved message must say when and by whom", async () => {
    const error = await failureOf(db(), () =>
      db().query(
        `update public.support_messages set status = 'resolved' where code = 'SUP-AAAAA1'`,
      ),
    );
    expect(error).toMatch(/check/);
  });

  it("erasing a customer's account erases their support messages", async () => {
    expect(await count(w.users.customer1)).toBe(2);
    await db().query("select private.erase_account($1)", [w.users.customer1]);
    expect(await count(w.users.customer1)).toBe(0);
    expect(await count(w.users.customer2)).toBe(1);
  });
});
