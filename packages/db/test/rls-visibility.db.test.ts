import { beforeEach, expect, it } from "vitest";
import { asUser } from "../src/testing";
import { describeDb, failureOf, ids, useRollbackTransaction } from "./support";
import { buildWorld, type World } from "./world";

type Viewer = keyof World["users"] | "anon";

describeDb("row-level security: who can see which rows", () => {
  const { db, fx } = useRollbackTransaction();
  let w: World;

  beforeEach(async () => {
    w = await buildWorld(db(), fx());
  });

  /** Ids of rows visible to `viewer`, restricted to this test's world (seed rows are ignored). */
  async function seen(viewer: Viewer, sql: string, params: unknown[] = []): Promise<string[]> {
    const userId = viewer === "anon" ? null : w.users[viewer];
    return asUser(db(), userId, () => ids(db(), sql, params));
  }
  const sorted = (...values: string[]): string[] => [...values].sort();

  it("orders: customers see their own, merchants their store's, riders offered/assigned, coordinators their zone", async () => {
    const all = [w.order1, w.order2, w.order3, w.order4];
    const q = `select id from public.orders where id = any($1)`;
    expect(await seen("customer1", q, [all])).toEqual(sorted(w.order1, w.order4));
    expect(await seen("customer2", q, [all])).toEqual(sorted(w.order2, w.order3));
    expect(await seen("ownerA", q, [all])).toEqual(sorted(w.order1, w.order3, w.order4));
    expect(await seen("staffA", q, [all])).toEqual(sorted(w.order1, w.order3, w.order4));
    expect(await seen("ownerB", q, [all])).toEqual(sorted(w.order2));
    expect(await seen("riderA1", q, [all])).toEqual(sorted(w.order1, w.order4));
    expect(await seen("riderA2", q, [all])).toEqual(sorted(w.order3));
    expect(await seen("riderB", q, [all])).toEqual([]);
    expect(await seen("coordA", q, [all])).toEqual(sorted(w.order1, w.order3, w.order4));
    expect(await seen("coordB", q, [all])).toEqual(sorted(w.order2));
    expect(await seen("admin", q, [all])).toEqual(sorted(...all));
    expect(await seen("anon", q, [all])).toEqual([]);
  });

  it("a delivery PIN is seen only by the order's customer: not the rider, store or other customers", async () => {
    const q = "select order_id as id from public.order_delivery_pins where order_id = any($1)";
    const both = [[w.order1, w.order2]];
    expect(await seen("customer1", q, both)).toEqual([w.order1]);
    expect(await seen("customer2", q, both)).toEqual([w.order2]);
    // Anonymous visitors have no grant on the table at all.
    for (const viewer of ["riderA1", "ownerA", "staffA", "coordA"] as const) {
      expect(await seen(viewer, q, both)).toEqual([]);
    }
  });

  it("support notes are seen by the order's zone coordinator and admins only", async () => {
    const q =
      "select distinct order_id as id from public.order_support_notes where order_id = any($1)";
    const both = [[w.order1, w.order2]];
    expect(await seen("coordA", q, both)).toEqual([w.order1]);
    expect(await seen("coordB", q, both)).toEqual([w.order2]);
    expect(await seen("admin", q, both)).toEqual(sorted(w.order1, w.order2));
    // Anonymous visitors have no grant on the table at all.
    for (const viewer of ["customer1", "customer2", "riderA1", "ownerA", "staffA"] as const) {
      expect(await seen(viewer, q, both), viewer).toEqual([]);
    }
  });

  it("order items, events, payments and refunds follow the order they belong to", async () => {
    for (const table of ["order_items", "order_events", "payments", "refunds"]) {
      const q = `select distinct order_id as id from public.${table} where order_id = any($1)`;
      const pair = [w.order1, w.order2];
      expect(await seen("customer1", q, [pair]), table).toEqual([w.order1]);
      expect(await seen("customer2", q, [pair]), table).toEqual([w.order2]);
      expect(await seen("anon", q, [pair]), table).toEqual([]);
      expect(await seen("admin", q, [pair]), table).toEqual(sorted(w.order1, w.order2));
    }
  });

  it("order events are visible to the merchant and rider of the order, not to other stores", async () => {
    const q = `select distinct order_id as id from public.order_events where order_id = any($1)`;
    expect(await seen("ownerB", q, [[w.order1, w.order2]])).toEqual([w.order2]);
    expect(await seen("riderA1", q, [[w.order1, w.order2]])).toEqual([w.order1]);
  });

  it("dispatch offers: a rider sees only their own offers", async () => {
    const q = `select order_id as id from public.dispatch_offers where order_id = any($1)`;
    const all = [w.order1, w.order3, w.order4];
    expect(await seen("riderA1", q, [all])).toEqual(sorted(w.order1, w.order4));
    expect(await seen("riderA2", q, [all])).toEqual([w.order3]);
    expect(await seen("customer1", q, [all])).toEqual([]);
    expect(await seen("coordA", q, [all])).toEqual(sorted(...all));
  });

  it("addresses: only the owner (and admins) can see a saved address", async () => {
    const q = `select user_id as id from public.addresses where user_id = any($1)`;
    const both = [w.users.customer1, w.users.customer2];
    expect(await seen("customer1", q, [both])).toEqual([w.users.customer1]);
    expect(await seen("customer2", q, [both])).toEqual([w.users.customer2]);
    expect(await seen("ownerA", q, [both])).toEqual([]);
    expect(await seen("anon", q, [both])).toEqual([]);
    expect(await seen("admin", q, [both])).toEqual(sorted(...both));
  });

  it("profiles: people see their own; coordinators see riders in their zone; admins see all", async () => {
    const q = `select id from public.profiles where id = any($1)`;
    const people = [w.users.customer1, w.users.customer2, w.users.riderA1, w.users.riderB];
    expect(await seen("customer1", q, [people])).toEqual([w.users.customer1]);
    expect(await seen("coordA", q, [people])).toEqual([w.users.riderA1]);
    expect(await seen("anon", q, [people])).toEqual([]);
    expect(await seen("admin", q, [people])).toEqual(sorted(...people));
  });

  it("user roles: people see their own roles; admins see everyone's", async () => {
    const q = `select distinct user_id as id from public.user_roles where user_id = any($1)`;
    const people = [w.users.customer1, w.users.ownerA];
    expect(await seen("customer1", q, [people])).toEqual([w.users.customer1]);
    expect(await seen("admin", q, [people])).toEqual(sorted(...people));
  });

  it("invites: a merchant owner sees invites to their store; customers see none", async () => {
    const q = `select merchant_id as id from public.invites where merchant_id = any($1)`;
    expect(await seen("ownerA", q, [[w.merchantA]])).toEqual([w.merchantA]);
    expect(await seen("staffA", q, [[w.merchantA]])).toEqual([]);
    expect(await seen("customer1", q, [[w.merchantA]])).toEqual([]);
    expect(await seen("admin", q, [[w.merchantA]])).toEqual([w.merchantA]);
  });

  it("zones: everyone sees active zones; paused zones only admins", async () => {
    const q = `select id from public.zones where id = any($1)`;
    const zones = [w.zoneA, w.zoneB, w.pausedZone];
    expect(await seen("anon", q, [zones])).toEqual(sorted(w.zoneA, w.zoneB));
    expect(await seen("customer1", q, [zones])).toEqual(sorted(w.zoneA, w.zoneB));
    expect(await seen("admin", q, [zones])).toEqual(sorted(...zones));
  });

  it("merchants and menus: live stores are public; a pending store only its team and admins", async () => {
    const merchants = [w.merchantA, w.merchantB, w.pendingMerchant];
    const queries = {
      merchants: `select id from public.merchants where id = any($1)`,
      menu_categories: `select distinct merchant_id as id from public.menu_categories where merchant_id = any($1)`,
      menu_items: `select distinct merchant_id as id from public.menu_items where merchant_id = any($1)`,
      modifier_groups: `select distinct i.merchant_id as id from public.modifier_groups g join public.menu_items i on i.id = g.menu_item_id where i.merchant_id = any($1)`,
      modifier_options: `select distinct i.merchant_id as id from public.modifier_options o join public.modifier_groups g on g.id = o.modifier_group_id join public.menu_items i on i.id = g.menu_item_id where i.merchant_id = any($1)`,
    };
    for (const [table, q] of Object.entries(queries)) {
      expect(await seen("anon", q, [merchants]), table).toEqual(sorted(w.merchantA, w.merchantB));
      expect(await seen("customer1", q, [merchants]), table).toEqual(
        sorted(w.merchantA, w.merchantB),
      );
      expect(await seen("ownerB", q, [merchants]), table).toEqual(sorted(...merchants));
      expect(await seen("admin", q, [merchants]), table).toEqual(sorted(...merchants));
    }
  });

  it("riders: a rider sees themself; coordinators their zone; a customer the rider delivering to them", async () => {
    const q = `select id from public.riders where id = any($1)`;
    const riders = [w.riders.A1, w.riders.A2, w.riders.B];
    expect(await seen("riderA1", q, [riders])).toEqual([w.riders.A1]);
    expect(await seen("coordA", q, [riders])).toEqual(sorted(w.riders.A1, w.riders.A2));
    expect(await seen("coordB", q, [riders])).toEqual([w.riders.B]);
    expect(await seen("customer1", q, [riders])).toEqual([w.riders.A1]);
    expect(await seen("customer2", q, [riders])).toEqual([]);
    expect(await seen("anon", q, [riders])).toEqual([]);
  });

  it("rider locations: shared only with the rider, their coordinator, and the customer they are delivering to", async () => {
    const q = `select rider_id as id from public.rider_locations where rider_id = any($1)`;
    const riders = [w.riders.A1, w.riders.A2, w.riders.B];
    expect(await seen("riderA1", q, [riders])).toEqual([w.riders.A1]);
    expect(await seen("customer1", q, [riders])).toEqual([w.riders.A1]);
    expect(await seen("customer2", q, [riders])).toEqual([]);
    expect(await seen("coordA", q, [riders])).toEqual(sorted(w.riders.A1, w.riders.A2));
    expect(await seen("ownerA", q, [riders])).toEqual([]);
  });

  it("location breadcrumbs: rider, zone coordinator and admins only (never customers)", async () => {
    const q = `select distinct rider_id as id from public.rider_location_breadcrumbs where rider_id = any($1)`;
    const riders = [w.riders.A1, w.riders.B];
    expect(await seen("riderA1", q, [riders])).toEqual([w.riders.A1]);
    expect(await seen("coordA", q, [riders])).toEqual([w.riders.A1]);
    expect(await seen("customer1", q, [riders])).toEqual([]);
    expect(await seen("admin", q, [riders])).toEqual(sorted(...riders));
  });

  it("rider KYC documents: admins only; not the coordinator, other riders, or customers", async () => {
    const q = `select rider_id as id from public.rider_kyc_documents where rider_id = any($1)`;
    const riders = [w.riders.A1, w.riders.B];
    expect(await seen("admin", q, [riders])).toEqual(sorted(...riders));
    for (const viewer of ["riderA1", "riderB", "coordA", "customer1", "anon"] as const) {
      expect(await seen(viewer, q, [riders]), viewer).toEqual([]);
    }
  });

  it("ledger and payouts: each party sees its own money; admins see all", async () => {
    const ledger = `select distinct party_id as id from public.ledger_entries where party_id = any($1)`;
    const parties = [w.merchantA, w.merchantB, w.riders.A1, w.riders.B];
    expect(await seen("ownerA", ledger, [parties])).toEqual([w.merchantA]);
    expect(await seen("riderA1", ledger, [parties])).toEqual([w.riders.A1]);
    expect(await seen("customer1", ledger, [parties])).toEqual([]);
    expect(await seen("admin", ledger, [parties])).toEqual(sorted(...parties));

    const payouts = `select party_id as id from public.payouts where party_id = any($1)`;
    expect(await seen("ownerA", payouts, [[w.merchantA, w.merchantB]])).toEqual([w.merchantA]);
    expect(await seen("staffA", payouts, [[w.merchantA, w.merchantB]])).toEqual([]);
    expect(await seen("customer1", payouts, [[w.merchantA, w.merchantB]])).toEqual([]);
  });

  it("product tags: everyone sees live visible tags; hidden and archived ones only admins", async () => {
    const q = `select id from public.product_tags where id = any($1)`;
    const all = [Object.values(w.tags)];
    for (const viewer of ["anon", "customer1", "ownerA", "riderA1", "coordA"] as const) {
      expect(await seen(viewer, q, all), viewer).toEqual([w.tags.live]);
    }
    expect(await seen("admin", q, all)).toEqual(sorted(...Object.values(w.tags)));
  });

  it("console roles: admins only", async () => {
    const q = `select id from public.console_roles where id = $1`;
    expect(await seen("admin", q, [w.consoleRole])).toEqual([w.consoleRole]);
    // Anonymous visitors have no grant on the table at all.
    for (const viewer of ["coordA", "ownerA", "riderA1", "customer1"] as const) {
      expect(await seen(viewer, q, [w.consoleRole]), viewer).toEqual([]);
    }
  });

  it("scheduled reports and their runs: admins only", async () => {
    const schedules = `select id from public.report_schedules where id = $1`;
    const runs = `select id from public.report_runs where id = $1`;
    expect(await seen("admin", schedules, [w.reportSchedule])).toEqual([w.reportSchedule]);
    expect(await seen("admin", runs, [w.reportRun])).toEqual([w.reportRun]);
    for (const viewer of ["coordA", "ownerA", "riderA1", "customer1"] as const) {
      expect(await seen(viewer, schedules, [w.reportSchedule]), viewer).toEqual([]);
      expect(await seen(viewer, runs, [w.reportRun]), viewer).toEqual([]);
    }
  });

  it("a disabled admin or store member holds no role, so they see only what anyone sees", async () => {
    await db().query(`update public.profiles set status = 'suspended' where id = any($1)`, [
      [w.users.admin, w.users.ownerA],
    ]);
    expect(
      await seen("admin", `select id from public.console_roles where id = $1`, [w.consoleRole]),
    ).toEqual([]);
    const orders = `select id from public.orders where id = any($1)`;
    expect(await seen("admin", orders, [[w.order1, w.order2]])).toEqual([]);
    expect(await seen("ownerA", orders, [[w.order1, w.order3]])).toEqual([]);
    // Staff of the same store still work.
    expect(await seen("staffA", orders, [[w.order1]])).toEqual([w.order1]);
  });

  it("menu item tags show only where both the item and the tag are visible", async () => {
    const q = `select tag_id as id from public.menu_item_tags where menu_item_id = $1`;
    for (const viewer of ["anon", "customer1", "staffA", "ownerB"] as const) {
      expect(await seen(viewer, q, [w.items.A]), viewer).toEqual([w.tags.live]);
    }
    expect(await seen("admin", q, [w.items.A])).toEqual(sorted(...Object.values(w.tags)));
  });

  it("ledger adjustments: the store owner, the rider and admins only", async () => {
    const q = `select distinct party_id as id from public.ledger_adjustments where party_id = any($1)`;
    const parties = [[w.merchantA, w.merchantB, w.riders.A1, w.riders.B]];
    expect(await seen("ownerA", q, parties)).toEqual([w.merchantA]);
    expect(await seen("riderA1", q, parties)).toEqual([w.riders.A1]);
    expect(await seen("admin", q, parties)).toHaveLength(4);
    for (const viewer of ["staffA", "coordA", "customer1"] as const) {
      expect(await seen(viewer, q, parties), viewer).toEqual([]);
    }
  });

  it("payout accounts and payout lines: the owner, the rider and admins only", async () => {
    const parties = [[w.merchantA, w.merchantB, w.riders.A1, w.riders.B]];
    const accounts = `select party_id as id from public.payout_accounts where party_id = any($1)`;
    expect(await seen("ownerA", accounts, parties)).toEqual([w.merchantA]);
    expect(await seen("riderA1", accounts, parties)).toEqual([w.riders.A1]);
    expect(await seen("admin", accounts, parties)).toHaveLength(4);
    for (const viewer of ["staffA", "coordA", "customer1"] as const) {
      expect(await seen(viewer, accounts, parties), viewer).toEqual([]);
    }
    const lines = `select distinct p.party_id as id from public.payout_lines l join public.payouts p on p.id = l.payout_id
                    where p.party_id = any($1)`;
    expect(await seen("ownerA", lines, parties)).toEqual([w.merchantA]);
    expect(await seen("riderA1", lines, parties)).toEqual([w.riders.A1]);
    expect(await seen("staffA", lines, parties)).toEqual([]);
  });

  it("cash hand-ins: the rider, the zone's coordinator and admins; settlement runs: admins", async () => {
    const q = `select rider_id as id from public.cod_remittances where rider_id = any($1)`;
    const riders = [[w.riders.A1, w.riders.B]];
    expect(await seen("riderA1", q, riders)).toEqual([w.riders.A1]);
    expect(await seen("coordA", q, riders)).toEqual([w.riders.A1]);
    expect(await seen("admin", q, riders)).toEqual(sorted(w.riders.A1, w.riders.B));
    expect(await seen("customer1", q, riders)).toEqual([]);
    const runs = `select gen_random_uuid() as id from public.settlement_runs`;
    expect(await seen("coordA", runs)).toEqual([]);
    expect((await seen("admin", runs)).length).toBeGreaterThan(0);
  });

  it("consents: each person sees their own agreements; admins see all; job runs: admins only", async () => {
    const q = `select distinct user_id as id from public.consents where user_id = any($1)`;
    const people = [[w.users.customer1, w.users.customer2]];
    expect(await seen("customer1", q, people)).toEqual([w.users.customer1]);
    expect(await seen("customer2", q, people)).toEqual([w.users.customer2]);
    expect(await seen("admin", q, people)).toEqual(sorted(w.users.customer1, w.users.customer2));
    for (const viewer of ["ownerA", "coordA", "riderA1"] as const) {
      expect(await seen(viewer, q, people), viewer).toEqual([]);
    }
    const runs = `select id::text as id from public.job_runs`;
    expect((await seen("admin", runs)).length).toBeGreaterThan(0);
    for (const viewer of ["coordA", "ownerA", "customer1"] as const) {
      expect(await seen(viewer, runs), viewer).toEqual([]);
    }
  });

  it("pabili: the customer, the zone coordinator and admins see the request and list; a rider only once offered", async () => {
    const requests = `select order_id as id from public.pabili_requests where order_id = $1`;
    const items = `select distinct order_id as id from public.pabili_items where order_id = $1`;
    // Anonymous visitors have no grant on either table at all.
    for (const q of [requests, items]) {
      for (const viewer of ["customer1", "coordA", "admin"] as const) {
        expect(await seen(viewer, q, [w.pabili1]), viewer).toEqual([w.pabili1]);
      }
      for (const viewer of [
        "customer2",
        "coordB",
        "ownerA",
        "staffA",
        "riderA1",
        "riderA2",
      ] as const) {
        expect(await seen(viewer, q, [w.pabili1]), viewer).toEqual([]);
      }
    }
    await fx().offer(w.pabili1, w.riders.A2);
    expect(await seen("riderA2", requests, [w.pabili1])).toEqual([w.pabili1]);
    expect(await seen("riderA2", items, [w.pabili1])).toEqual([w.pabili1]);
  });

  it("invites: each customer sees the code they redeemed; admins see all; rider shifts: the rider and admins", async () => {
    const q = `select code as id from public.pilot_invites where batch = 'world'`;
    expect(await seen("customer1", q)).toEqual(["WORLD001"]);
    expect(await seen("customer2", q)).toEqual(["WORLD002"]);
    expect(await seen("admin", q)).toEqual(["WORLD001", "WORLD002", "WORLD003"]);
    for (const viewer of ["coordA", "ownerA", "riderA1"] as const) {
      expect(await seen(viewer, q), viewer).toEqual([]);
    }
    const shifts = `select distinct rider_id as id from public.rider_shifts where rider_id = any($1)`;
    const riders = [[w.riders.A1, w.riders.B]];
    expect(await seen("riderA1", shifts, riders)).toEqual([w.riders.A1]);
    expect(await seen("admin", shifts, riders)).toEqual(sorted(w.riders.A1, w.riders.B));
    expect(await seen("customer1", shifts, riders)).toEqual([]);
  });

  it("webhook events are server-only: not even admins read them through the API", async () => {
    const q = `select event_id as id from public.webhook_events where event_id = 'evt_test_1'`;
    expect(await seen("admin", q)).toEqual([]);
    expect(await seen("customer1", q)).toEqual([]);
  });

  /** Like `seen`, with the sign-in strength staff need (aal2) or a single factor (aal1). */
  async function seenAt(
    viewer: keyof World["users"],
    aal: "aal1" | "aal2",
    sql: string,
    params: unknown[] = [],
  ): Promise<string[]> {
    await db().query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: w.users[viewer], role: "authenticated", aal }),
    ]);
    await db().query("set local role authenticated");
    try {
      return await ids(db(), sql, params);
    } finally {
      await db().query("reset role");
    }
  }

  it("order chats: the customer sees both, the store its own chat, the rider only theirs", async () => {
    const q = `select distinct order_id || ':' || channel as id from public.chat_messages
                where order_id = any($1)`;
    const both = [[w.order1, w.order2]];
    expect(await seenAt("customer1", "aal1", q, both)).toEqual(
      sorted(`${w.order1}:rider`, `${w.order1}:store`),
    );
    expect(await seenAt("customer2", "aal1", q, both)).toEqual([`${w.order2}:store`]);
    // Store staff need a second factor, and never see the rider chat.
    expect(await seenAt("ownerA", "aal2", q, both)).toEqual([`${w.order1}:store`]);
    expect(await seenAt("staffA", "aal2", q, both)).toEqual([`${w.order1}:store`]);
    expect(await seenAt("ownerA", "aal1", q, both)).toEqual([]);
    expect(await seenAt("ownerB", "aal2", q, both)).toEqual([`${w.order2}:store`]);
    // The rider sees the chat they are part of, and no store chat.
    expect(await seenAt("riderA1", "aal1", q, both)).toEqual([`${w.order1}:rider`]);
    for (const viewer of ["riderA2", "riderB"] as const)
      expect(await seenAt(viewer, "aal1", q, both), viewer).toEqual([]);
    expect(await seenAt("coordA", "aal2", q, both)).toEqual(
      sorted(`${w.order1}:rider`, `${w.order1}:store`),
    );
    expect(await seenAt("coordB", "aal2", q, both)).toEqual([`${w.order2}:store`]);
    expect(await seenAt("admin", "aal2", q, both)).toHaveLength(3);
    // Anonymous visitors have no grant on chats at all.
    const anon = await asUser(db(), null, () => failureOf(db(), () => db().query(q, both)));
    expect(anon).toMatch(/permission denied/);
  });

  it("chat message text is server-only, so a typed phone number can't be read unmasked", async () => {
    const text = `select body from public.chat_messages where order_id = $1`;
    for (const viewer of ["customer1", "riderA1", "ownerA", "admin"] as const) {
      const denied = await asUser(db(), w.users[viewer], () =>
        failureOf(db(), () => db().query(text, [w.order1])),
      );
      expect(denied, viewer).toMatch(/permission denied/);
    }
    // The other columns stay readable for the unread badges and live updates.
    expect(
      await seenAt("riderA1", "aal1", `select id from public.chat_messages where order_id = $1`, [
        w.order1,
      ]),
    ).toHaveLength(1);
  });

  it("chat read marks belong to one person; call requests to the caller and support", async () => {
    const reads = `select user_id as id from public.chat_reads where order_id = any($1)`;
    const both = [[w.order1, w.order2]];
    expect(await seenAt("customer1", "aal1", reads, both)).toEqual([w.users.customer1]);
    expect(await seenAt("customer2", "aal1", reads, both)).toEqual([w.users.customer2]);
    expect(await seenAt("admin", "aal2", reads, both)).toEqual([]);

    const calls = `select order_id as id from public.call_requests where order_id = $1`;
    expect(await seenAt("customer1", "aal1", calls, [w.order4])).toEqual([w.order4]);
    expect(await seenAt("coordA", "aal2", calls, [w.order4])).toEqual([w.order4]);
    expect(await seenAt("admin", "aal2", calls, [w.order4])).toEqual([w.order4]);
    for (const viewer of ["customer2", "riderA1", "ownerA", "coordB"] as const)
      expect(await seenAt(viewer, "aal2", calls, [w.order4]), viewer).toEqual([]);
  });

  it("support messages: the sender, the zone's coordinator and admins see one; nobody else", async () => {
    const q = `select code as id from public.support_messages where code in ('SUP-AAAAA1', 'SUP-BBBBB2', 'SUP-CCCCC3')`;
    expect(await seenAt("customer1", "aal1", q)).toEqual(sorted("SUP-AAAAA1", "SUP-CCCCC3"));
    expect(await seenAt("customer2", "aal1", q)).toEqual(["SUP-BBBBB2"]);
    // Staff need a second factor; a coordinator sees only their own zone's messages.
    expect(await seenAt("coordA", "aal2", q)).toEqual(["SUP-AAAAA1"]);
    expect(await seenAt("coordB", "aal2", q)).toEqual(["SUP-BBBBB2"]);
    expect(await seenAt("coordA", "aal1", q)).toEqual([]);
    expect(await seenAt("admin", "aal2", q)).toEqual(
      sorted("SUP-AAAAA1", "SUP-BBBBB2", "SUP-CCCCC3"),
    );
    expect(await seenAt("admin", "aal1", q)).toEqual([]);
    // Stores and riders never see what customers write to KlikGo support.
    for (const viewer of ["ownerA", "staffA", "ownerB", "riderA1", "riderB"] as const)
      expect(await seenAt(viewer, "aal2", q), viewer).toEqual([]);
    const anon = await asUser(db(), null, () => failureOf(db(), () => db().query(q)));
    expect(anon).toMatch(/permission denied/);
  });

  it("beta testers: only admins with a second factor see the beta list", async () => {
    const q = `select phone as id from public.beta_testers where phone in ('+639950000001', '+639950000002')`;
    expect(await seenAt("admin", "aal2", q)).toEqual(sorted("+639950000001", "+639950000002"));
    expect(await seenAt("admin", "aal1", q)).toEqual([]);
    for (const viewer of ["customer1", "coordA", "ownerA", "staffA", "riderA1"] as const)
      expect(await seenAt(viewer, "aal2", q), viewer).toEqual([]);
    const anon = await asUser(db(), null, () => failureOf(db(), () => db().query(q)));
    expect(anon).toMatch(/permission denied/);
  });

  it("ratings: the author and the rated store see a rating; others do not", async () => {
    const q = `select order_id as id from public.ratings where order_id = $1 and target_type = 'merchant'`;
    expect(await seen("customer1", q, [w.order1])).toEqual([w.order1]);
    expect(await seen("ownerA", q, [w.order1])).toEqual([w.order1]);
    expect(await seen("customer2", q, [w.order1])).toEqual([]);
    expect(await seen("ownerB", q, [w.order1])).toEqual([]);
  });

  it("a rider's rating of a customer is seen by that rider and admins, not by the customer", async () => {
    const q = `select order_id as id from public.ratings where order_id = $1 and target_type = 'customer'`;
    expect(await seen("riderA1", q, [w.order1])).toEqual([w.order1]);
    expect(await seen("admin", q, [w.order1])).toEqual([w.order1]);
    for (const viewer of ["customer1", "customer2", "ownerA", "riderA2"] as const) {
      expect(await seen(viewer, q, [w.order1]), viewer).toEqual([]);
    }
  });

  it("support tickets are seen by the zone's coordinator and admins only", async () => {
    const q = "select order_id as id from public.support_tickets where order_id = any($1)";
    const both = [[w.order1, w.order2]];
    expect(await seen("coordA", q, both)).toEqual([w.order1]);
    expect(await seen("coordB", q, both)).toEqual([w.order2]);
    expect(await seen("admin", q, both)).toEqual(sorted(w.order1, w.order2));
    for (const viewer of ["customer1", "riderA1", "ownerA", "staffA"] as const) {
      expect(await seen(viewer, q, both), viewer).toEqual([]);
    }
  });

  it("a personal voucher is seen by its owner only; campaign codes stay hidden", async () => {
    const q = `select owner_id as id from public.promos where source = 'referral'`;
    expect(await seen("customer1", q)).toEqual([w.users.customer1]);
    expect(await seen("customer2", q)).toEqual([]);
    expect(await seen("ownerA", q)).toEqual([]);
  });

  it("promos stay private (codes are validated by the server); redemptions only by their user", async () => {
    expect(
      await seen("customer1", `select id from public.promos where code like 'BAGONG%'`),
    ).toEqual([]);
    expect(
      await seen("admin", `select id from public.promos where code like 'BAGONG%'`),
    ).toHaveLength(1);
    const q = `select user_id as id from public.promo_redemptions where order_id = $1`;
    expect(await seen("customer1", q, [w.order1])).toEqual([w.users.customer1]);
    expect(await seen("customer2", q, [w.order1])).toEqual([]);
  });

  it("referrals: visible to the referrer and the referred friend only", async () => {
    const q = `select referrer_id as id from public.referrals where referrer_id = $1`;
    expect(await seen("customer1", q, [w.users.customer1])).toEqual([w.users.customer1]);
    expect(await seen("customer2", q, [w.users.customer1])).toEqual([w.users.customer1]);
    expect(await seen("ownerA", q, [w.users.customer1])).toEqual([]);
  });

  it("loyalty stamps, push subscriptions and notifications belong to one person", async () => {
    for (const [table, column] of [
      ["loyalty_stamps", "customer_id"],
      ["device_push_subscriptions", "user_id"],
      ["notifications", "user_id"],
    ] as const) {
      const q = `select ${column} as id from public.${table} where ${column} = $1`;
      expect(await seen("customer1", q, [w.users.customer1]), table).toEqual([w.users.customer1]);
      expect(await seen("customer2", q, [w.users.customer1]), table).toEqual([]);
      expect(await seen("anon", q, [w.users.customer1]), table).toEqual([]);
    }
  });

  it("points ledger: admins only, never the customer's own app (Phase 14.10)", async () => {
    const q = `select distinct customer_id as id from public.points_ledger where customer_id = any($1)`;
    const both = [w.users.customer1, w.users.customer2];
    expect(await seen("admin", q, [both])).toEqual(sorted(...both));
    for (const viewer of [
      "customer1",
      "customer2",
      "coordA",
      "ownerA",
      "staffA",
      "riderA1",
    ] as const)
      expect(await seen(viewer, q, [both]), viewer).toEqual([]);
    const anon = await asUser(db(), null, () => failureOf(db(), () => db().query(q, [both])));
    expect(anon).toMatch(/permission denied/);
  });

  it("audit logs: admins only", async () => {
    const q = `select actor_id as id from public.audit_logs where actor_id = $1`;
    expect(await seen("admin", q, [w.users.admin])).toEqual([w.users.admin]);
    expect(await seen("coordA", q, [w.users.admin])).toEqual([]);
    expect(await seen("customer1", q, [w.users.admin])).toEqual([]);
  });

  it("fee rules are public for live zones; feature flags readable when signed in", async () => {
    const fees = `select zone_id as id from public.fee_rules where zone_id = any($1)`;
    expect(await seen("anon", fees, [[w.zoneA, w.pausedZone]])).toEqual([w.zoneA]);
    expect(await seen("admin", fees, [[w.zoneA, w.pausedZone]])).toEqual(
      sorted(w.zoneA, w.pausedZone),
    );
    const flags = `select key as id from public.feature_flags where key = 'pabili_mode_test'`;
    expect(await seen("customer1", flags)).toEqual(["pabili_mode_test"]);
    expect(await seen("anon", flags)).toEqual([]);
  });

  it("merchant applications: admins see all; coordinators their zone; nobody else", async () => {
    const all = Object.values(w.applications);
    const q = `select id from public.merchant_applications where id = any($1)`;
    expect(await seen("admin", q, [all])).toEqual(sorted(...all));
    expect(await seen("coordA", q, [all])).toEqual([w.applications.A]);
    expect(await seen("coordB", q, [all])).toEqual([w.applications.B]);
    for (const viewer of ["ownerA", "staffA", "customer1", "riderA1"] as const)
      expect(await seen(viewer, q, [all]), viewer).toEqual([]);
    // Anonymous visitors have no grant at all on applications (applicants' contact details).
    const anon = await asUser(db(), null, () => failureOf(db(), () => db().query(q, [all])));
    expect(anon).toMatch(/permission denied/);
  });

  it("holiday closures follow their store: public for live stores, team-only while pending", async () => {
    const q = `select merchant_id as id from public.merchant_closures where merchant_id = any($1)`;
    const both = [w.merchantA, w.pendingMerchant];
    expect(await seen("anon", q, [both])).toEqual([w.merchantA]);
    expect(await seen("customer1", q, [both])).toEqual([w.merchantA]);
    expect(await seen("ownerB", q, [both])).toEqual(sorted(w.merchantA, w.pendingMerchant));
    expect(await seen("admin", q, [both])).toEqual(sorted(w.merchantA, w.pendingMerchant));
  });

  it("waitlist signups: admins only; anonymous visitors have no access at all", async () => {
    const q = `select id from public.waitlist_signups where phone = '+639170000998'`;
    expect(await seen("admin", q)).toHaveLength(1);
    for (const viewer of ["customer1", "ownerA", "coordA", "riderA1"] as const)
      expect(await seen(viewer, q), viewer).toEqual([]);
    const anon = await asUser(db(), null, () => failureOf(db(), () => db().query(q)));
    expect(anon).toMatch(/permission denied/);
  });
});
