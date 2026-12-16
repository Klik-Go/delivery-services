import { beforeEach, expect, it } from "vitest";
import { describeDb, failureOf, useRollbackTransaction } from "./support";
import { buildWorld, type World } from "./world";

/** Phase 14.4: order chats stay in their lane, and do not outlive their use. */
describeDb("order chats: rules the database keeps", () => {
  const { db, fx } = useRollbackTransaction();
  let w: World;

  beforeEach(async () => {
    w = await buildWorld(db(), fx());
  });

  const count = async (sql: string, params: unknown[]): Promise<number> => {
    const { rows } = await db().query<{ n: number }>(sql, params);
    return rows[0]?.n ?? 0;
  };

  it("a store chat holds only the customer and the store; a rider chat only the customer and rider", async () => {
    const insert = (channel: string, side: string, riderId: string | null) =>
      db().query(
        `insert into public.chat_messages (order_id, channel, rider_id, sender_side, body)
         values ($1, $2::public.chat_channel, $3, $4::public.chat_side, 'Hello')`,
        [w.order4, channel, riderId, side],
      );
    expect(await failureOf(db(), () => insert("store", "rider", null))).toMatch(
      /chat_messages_side_fits_channel/,
    );
    expect(await failureOf(db(), () => insert("rider", "store", w.riders.A1))).toMatch(
      /chat_messages_side_fits_channel/,
    );
    expect(await failureOf(db(), () => insert("store", "store", w.riders.A1))).toMatch(
      /chat_messages_side_fits_channel/,
    );
    expect(await failureOf(db(), () => insert("rider", "rider", w.riders.A1))).toBeNull();
  });

  it("refuses empty, padded or over-long messages", async () => {
    for (const body of ["", "  hi  ", "x".repeat(501)]) {
      const error = await failureOf(db(), () =>
        db().query(
          `insert into public.chat_messages (order_id, channel, sender_side, body)
           values ($1, 'store', 'customer', $2)`,
          [w.order4, body],
        ),
      );
      expect(error, JSON.stringify(body.slice(0, 5))).toMatch(/chat_messages_body_check/);
    }
  });

  it("deleting an account removes the chats on that customer's orders and what they sent", async () => {
    await db().query("select private.erase_account($1)", [w.users.customer1]);
    expect(
      await count(
        "select count(*)::int as n from public.chat_messages where order_id = any($1)",
        [[w.order1, w.order4]],
      ),
    ).toBe(0);
    expect(
      await count("select count(*)::int as n from public.chat_reads where user_id = $1", [
        w.users.customer1,
      ]),
    ).toBe(0);
    // Other customers' chats are untouched.
    expect(
      await count("select count(*)::int as n from public.chat_messages where order_id = $1", [
        w.order2,
      ]),
    ).toBe(1);
  });

  it("deletes chats 30 days after the order closed, and keeps newer ones", async () => {
    await db().query("update public.orders set delivered_at = now() - interval '29 days' where id = $1", [
      w.order1,
    ]);
    expect(await count("select private.purge_old_chats() as n", [])).toBe(0);
    const later = await count("select private.purge_old_chats(now() + interval '2 days') as n", []);
    expect(later).toBe(3);
    expect(
      await count("select count(*)::int as n from public.chat_messages where order_id = $1", [
        w.order1,
      ]),
    ).toBe(0);
    // An open order's chat is never purged.
    expect(
      await count("select count(*)::int as n from public.chat_messages where order_id = $1", [
        w.order2,
      ]),
    ).toBe(1);
  });
});
