import { beforeEach, expect, it } from "vitest";
import { describeDb, failureOf, useRollbackTransaction } from "./support";
import { buildWorld, type World } from "./world";

/** Phase 14.10: the points ledger's rules, and the switch that keeps points hidden. */
describeDb("points: rules the database keeps", () => {
  const { db, fx } = useRollbackTransaction();
  let w: World;

  beforeEach(async () => {
    w = await buildWorld(db(), fx());
  });

  const insert = (values: string, params: unknown[]) =>
    db().query(
      `insert into public.points_ledger (customer_id, order_id, refund_id, kind, points, basis_centavos)
       values ${values}`,
      params,
    );

  it("lets an order earn points once", async () => {
    expect(
      await failureOf(db(), () =>
        insert(`($1, $2, null, 'earn', 5, 5000)`, [w.users.customer1, w.order1]),
      ),
    ).toMatch(/duplicate key/);
  });

  it("keeps earnings positive and reversals negative, each reversal tied to one refund", async () => {
    const cases = [
      [`($1, $2, null, 'earn', -5, 5000)`, /points_ledger_sign/],
      [`($1, $2, null, 'reverse', -5, 5000)`, /points_ledger_refund_kind/],
      [`($1, $2, null, 'bonus', 5, 5000)`, /check/],
      [`($1, $2, null, 'earn', 5, -1)`, /check/],
    ] as const;
    for (const [values, error] of cases) {
      expect(await failureOf(db(), () => insert(values, [w.users.customer1, w.order4]))).toMatch(
        error,
      );
    }
    expect(
      await failureOf(db(), () =>
        db().query(
          `insert into public.points_ledger (customer_id, order_id, refund_id, kind, points, basis_centavos)
           select $1, $2, r.id, 'reverse', -1, 1000 from public.refunds r where r.order_id = $2`,
          [w.users.customer1, w.order1],
        ),
      ),
    ).toMatch(/duplicate key/);
  });

  it("starts with points not launched and the suggested numbers", async () => {
    const { rows } = await db().query<{ enabled: boolean; rollout: unknown }>(
      "select enabled, rollout from public.feature_flags where key = 'points'",
    );
    expect(rows).toEqual([
      {
        enabled: false,
        rollout: { centavos_per_point: 1000, silver_points: 500, gold_points: 1500 },
      },
    ]);
  });

  it("leaves delivered orders unrecorded so the job fills in their history", async () => {
    await fx().setStatus(w.order4, "delivered");
    const { rows } = await db().query<{ recorded: boolean }>(
      `select points_recorded_at is not null as recorded from public.orders
        where id = $1 and status = 'delivered'`,
      [w.order4],
    );
    expect(rows).toEqual([{ recorded: false }]);
  });
});
