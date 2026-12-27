import type pg from "pg";
import { type DbFixtures, type LatLng, offsetLatLng } from "../src/testing";

export const CENTRE_A: LatLng = { lat: 14.5995, lng: 120.9842 };
export const CENTRE_B: LatLng = { lat: 10.3157, lng: 123.8854 };

/**
 * A small but complete world for isolation tests: two zones, two merchants, customers, riders,
 * coordinators and an admin, with orders in different states and one row in every table.
 */
export interface World {
  readonly users: Record<
    | "customer1"
    | "customer2"
    | "ownerA"
    | "staffA"
    | "ownerB"
    | "riderA1"
    | "riderA2"
    | "riderB"
    | "coordA"
    | "coordB"
    | "admin",
    string
  >;
  readonly zoneA: string;
  readonly zoneB: string;
  readonly pausedZone: string;
  readonly merchantA: string;
  readonly merchantB: string;
  readonly pendingMerchant: string;
  /** Partner applications: one in zone A, one in zone B, one outside every zone. */
  readonly applications: Record<"A" | "B" | "outside", string>;
  readonly riders: Record<"A1" | "A2" | "B", string>;
  /** order1: customer1 @ A, delivered by riderA1. */
  readonly order1: string;
  /** order2: customer2 @ B (zone B), placed. */
  readonly order2: string;
  /** order3: customer2 @ A, placed, offered to riderA2. */
  readonly order3: string;
  /** order4: customer1 @ A, picked up by riderA1 (active delivery). */
  readonly order4: string;
  /** pabili1: customer1 @ A, a Pabili order Klik Go has taken (accepted), no rider yet. */
  readonly pabili1: string;
  /** The "Adobo rice" menu item of each store. */
  readonly items: Record<"A" | "B" | "pending", string>;
  /** Product tags: a live one, a hidden one and an archived one; each is on store A's item. */
  readonly tags: Record<"live" | "hidden" | "archived", string>;
  /** A custom console role ("World marketing", built on admin) that nobody holds yet. */
  readonly consoleRole: string;
  /** A daily sales report for the admin, and one run of it. */
  readonly reportSchedule: string;
  readonly reportRun: string;
}

export async function buildWorld(db: pg.ClientBase, fx: DbFixtures): Promise<World> {
  const admin = await fx.user("Ada Admin", [{ role: "admin" }]);
  const customer1 = await fx.user("Carmen Customer");
  const customer2 = await fx.user("Diego Customer");
  const ownerA = await fx.user("Nena Owner");
  const staffA = await fx.user("Sam Staff");
  const ownerB = await fx.user("Tess Owner");
  const riderA1User = await fx.user("Rico Rider");
  const riderA2User = await fx.user("Rosa Rider");
  const riderBUser = await fx.user("Ramon Rider");

  const zoneA = await fx.zone({ name: "Zone A", centre: CENTRE_A });
  const zoneB = await fx.zone({ name: "Zone B", centre: CENTRE_B });
  const pausedZone = await fx.zone({
    name: "Paused",
    centre: offsetLatLng(CENTRE_A, 30_000),
    isActive: false,
  });
  const coordA = await fx.user("Cora Coordinator", [{ role: "coordinator", zoneId: zoneA }]);
  const coordB = await fx.user("Caloy Coordinator", [{ role: "coordinator", zoneId: zoneB }]);

  const merchantA = await fx.merchant({
    zoneId: zoneA,
    ownerId: ownerA,
    name: "Aling Nena",
    location: CENTRE_A,
  });
  await fx.grantRole(staffA, { role: "merchant_staff", merchantId: merchantA });
  const merchantB = await fx.merchant({
    zoneId: zoneB,
    ownerId: ownerB,
    name: "Kape ni Tess",
    location: CENTRE_B,
  });
  const pendingMerchant = await fx.merchant({
    zoneId: zoneA,
    ownerId: ownerB,
    name: "Not Yet Live",
    location: offsetLatLng(CENTRE_A, 200),
  });
  await db.query(`update public.merchants set status = 'pending' where id = $1`, [pendingMerchant]);
  const items: Partial<Record<"A" | "B" | "pending", string>> = {};
  for (const [key, merchantId] of [
    ["A", merchantA],
    ["B", merchantB],
    ["pending", pendingMerchant],
  ] as const) {
    const item = await fx.menuItem({ merchantId, name: "Adobo rice", priceCentavos: 12000 });
    items[key] = item;
    const group = await db.query<{ id: string }>(
      `insert into public.modifier_groups (menu_item_id, name, min_select, max_select, is_required)
       values ($1, 'Size', 1, 1, true) returning id`,
      [item],
    );
    await db.query(
      `insert into public.modifier_options (modifier_group_id, name, price_delta_centavos) values ($1, 'Large', 2000)`,
      [group.rows[0]?.id],
    );
  }
  const itemA = items.A ?? "";
  const tagRows = await db.query<{ id: string; slug: string }>(
    `insert into public.product_tags (name, slug, type, color, is_visible, archived_at, created_by)
     values ('World filipino', 'world-filipino', 'cuisine', 'amber', true, null, $1),
            ('World hidden', 'world-hidden', 'badge', 'red', false, null, $1),
            ('World archived', 'world-archived', 'dietary', 'green', true, now(), $1)
     returning id, slug`,
    [admin],
  );
  const tag = (slug: string): string => tagRows.rows.find((r) => r.slug === slug)?.id ?? "";
  const tags = {
    live: tag("world-filipino"),
    hidden: tag("world-hidden"),
    archived: tag("world-archived"),
  };
  for (const tagId of Object.values(tags)) {
    await db.query(`insert into public.menu_item_tags (menu_item_id, tag_id) values ($1, $2)`, [
      itemA,
      tagId,
    ]);
  }

  const riderA1 = await fx.rider({
    userId: riderA1User,
    zoneId: zoneA,
    isOnline: true,
    location: CENTRE_A,
  });
  const riderA2 = await fx.rider({
    userId: riderA2User,
    zoneId: zoneA,
    isOnline: true,
    location: CENTRE_A,
  });
  const riderB = await fx.rider({
    userId: riderBUser,
    zoneId: zoneB,
    isOnline: true,
    location: CENTRE_B,
  });
  await db.query(
    `insert into public.rider_location_breadcrumbs (rider_id, location) select rider_id, location from public.rider_locations where rider_id = any($1)`,
    [[riderA1, riderB]],
  );
  await fx.kycDocument(riderA1);
  await fx.kycDocument(riderB);

  await fx.address({ userId: customer1, location: offsetLatLng(CENTRE_A, 500) });
  await fx.address({ userId: customer2, location: offsetLatLng(CENTRE_B, 500) });

  const dropA = offsetLatLng(CENTRE_A, 600);
  const order1 = await fx.order({
    customerId: customer1,
    merchantId: merchantA,
    zoneId: zoneA,
    dropoff: dropA,
  });
  await fx.assignRider(order1, riderA1);
  for (const status of ["accepted", "preparing", "ready", "picked_up", "delivered"] as const)
    await fx.setStatus(order1, status);
  const order2 = await fx.order({
    customerId: customer2,
    merchantId: merchantB,
    zoneId: zoneB,
    dropoff: offsetLatLng(CENTRE_B, 600),
  });
  const order3 = await fx.order({
    customerId: customer2,
    merchantId: merchantA,
    zoneId: zoneA,
    dropoff: dropA,
  });
  await fx.offer(order3, riderA2);
  const order4 = await fx.order({
    customerId: customer1,
    merchantId: merchantA,
    zoneId: zoneA,
    dropoff: dropA,
  });
  await fx.assignRider(order4, riderA1);
  for (const status of ["accepted", "preparing", "ready", "picked_up"] as const)
    await fx.setStatus(order4, status);

  const pabili1 = await fx.pabiliOrder({
    customerId: customer1,
    zoneId: zoneA,
    pickup: offsetLatLng(CENTRE_A, 300),
    dropoff: dropA,
  });

  for (const orderId of [order1, order2]) {
    await db.query(
      `insert into public.order_items (order_id, name_snapshot, unit_price_centavos, quantity, line_total_centavos)
       values ($1, 'Adobo rice', 10000, 2, 20000)`,
      [orderId],
    );
    await db.query(
      `insert into public.payments (order_id, gateway, intent_id, amount_centavos, status, method)
       values ($1::uuid, 'cod', 'cod-' || $1::text, 23900, 'pending', 'cod')`,
      [orderId],
    );
  }
  await db.query(
    `insert into public.webhook_events (gateway, event_id, type, payload) values ('paymongo', 'evt_test_1', 'payment.paid', '{}')`,
  );
  for (const orderId of [order1, order2]) {
    await db.query(
      `insert into public.refunds (order_id, payment_id, amount_centavos, reason, status)
       select $1, p.id, 1000, 'Missing item', 'succeeded' from public.payments p where p.order_id = $1`,
      [orderId],
    );
  }

  // Delivery PINs (normally issued by the orders trigger for big orders): one per customer's order.
  for (const orderId of [order1, order2]) {
    await db.query(
      `insert into public.order_delivery_pins (order_id, pin) values ($1, '4821') on conflict (order_id) do nothing`,
      [orderId],
    );
  }

  // Support notes: one on an order in each zone, by the admin.
  for (const orderId of [order1, order2]) {
    await db.query(
      `insert into public.order_support_notes (order_id, author_id, author_role, body)
       values ($1, $2, 'admin', 'Customer asked us to call on arrival')`,
      [orderId, admin],
    );
  }

  // Order chats: store and rider conversations on order1 (zone A), a store chat on order2 (zone B),
  // what customer1 has read, and one private-line call request on the active delivery.
  await db.query(
    `insert into public.chat_messages (order_id, channel, rider_id, sender_id, sender_side, body)
     values ($1, 'store', null, $2, 'customer', 'Less rice please'),
            ($1, 'store', null, $3, 'store', 'Noted!'),
            ($1, 'rider', $4, $5, 'rider', 'I am at the gate'),
            ($6, 'store', null, $7, 'customer', 'Extra sauce please')`,
    [order1, customer1, ownerA, riderA1, riderA1User, order2, customer2],
  );
  await db.query(
    `insert into public.chat_reads (order_id, channel, user_id, last_read_at)
     values ($1, 'store', $2, now()), ($3, 'store', $4, now())`,
    [order1, customer1, order2, customer2],
  );
  await db.query(
    `insert into public.call_requests (order_id, caller_id, caller_side, callee_side, status)
     values ($1, $2, 'customer', 'rider', 'unavailable')`,
    [order4, customer1],
  );

  // Support messages: customer1 about order1 (zone A), customer2 about order2 (zone B),
  // and one from customer1 with no order (zone-less, so only admins see it in the console).
  await db.query(
    `insert into public.support_messages (code, customer_id, order_id, zone_id, topic, body)
     values ('SUP-AAAAA1', $1, $2, $3, 'order_problem', 'My order is missing an item'),
            ('SUP-BBBBB2', $4, $5, $6, 'payment_refund', 'I was charged twice for this'),
            ('SUP-CCCCC3', $1, null, null, 'account', 'How do I change my number?')`,
    [customer1, order1, zoneA, customer2, order2, zoneB],
  );

  // The beta list (Phase 14.11): one number on it, one taken off it.
  await db.query(
    `insert into public.beta_testers (phone, note, added_by, removed_at, removed_by)
     values ('+639950000001', 'On the list', $1, null, null),
            ('+639950000002', 'Taken off', $1, now(), $1)`,
    [admin],
  );

  const ledger = `insert into public.ledger_entries (txn_id, account, party_type, party_id, debit_centavos, credit_centavos, order_id)
    values ($1, 'rider_cash_on_hand', 'rider', $2, 23900, 0, $4),
           ($1, 'merchant_payable', 'merchant', $3, 0, 20000, $4),
           ($1, 'rider_payable', 'rider', $2, 0, 3900, $4)`;
  await db.query(ledger, [crypto.randomUUID(), riderA1, merchantA, order1]);
  await db.query(ledger, [crypto.randomUUID(), riderB, merchantB, order2]);
  // A manual adjustment for each store and rider (with its balanced ledger txn).
  for (const [type, id, account] of [
    ["merchant", merchantA, "merchant_payable"],
    ["merchant", merchantB, "merchant_payable"],
    ["rider", riderA1, "rider_payable"],
    ["rider", riderB, "rider_payable"],
  ] as const) {
    const txn = crypto.randomUUID();
    await db.query(
      `insert into public.ledger_entries (txn_id, account, party_type, party_id, debit_centavos, credit_centavos)
       values ($1, 'manual_adjustments', 'platform', null, 5000, 0), ($1, $4, $2, $3, 0, 5000)`,
      [txn, type, id, account],
    );
    await db.query(
      `insert into public.ledger_adjustments (party_type, party_id, amount_centavos, reason, txn_id, created_by)
       values ($1, $2, 5000, 'Goodwill credit', $3, $4)`,
      [type, id, txn, admin],
    );
  }
  const payouts = await db.query<{ id: string }>(
    `insert into public.payouts (party_type, party_id, period_start, period_end, amount_centavos, earnings_centavos)
     values ('merchant', $1, current_date - 7, current_date - 1, 20000, 20000),
            ('merchant', $2, current_date - 7, current_date - 1, 20000, 20000),
            ('rider', $3, current_date - 7, current_date - 1, 3900, 3900),
            ('rider', $4, current_date - 7, current_date - 1, 3900, 3900)
     returning id`,
    [merchantA, merchantB, riderA1, riderB],
  );
  for (const { id } of payouts.rows) {
    await db.query(
      `insert into public.payout_lines (payout_id, kind, description, amount_centavos, occurred_at)
       values ($1, 'order', 'Delivered order', 20000, now())`,
      [id],
    );
  }
  // Where each store and rider is paid, and cash each rider handed in.
  for (const [type, id] of [
    ["merchant", merchantA],
    ["merchant", merchantB],
    ["rider", riderA1],
    ["rider", riderB],
  ] as const) {
    await db.query(
      `insert into public.payout_accounts (party_type, party_id, method, account_name, account_number)
       values ($1, $2, 'gcash', 'Placeholder Name', '09170000000')`,
      [type, id],
    );
  }
  for (const [riderId, zoneId] of [
    [riderA1, zoneA],
    [riderB, zoneB],
  ] as const) {
    await db.query(
      `insert into public.cod_remittances (rider_id, zone_id, amount_centavos, reference, ledger_txn_id)
       values ($1, $2, 10000, 'Hand-in at the hub', gen_random_uuid())`,
      [riderId, zoneId],
    );
  }
  await db.query(
    `insert into public.settlement_runs (period_start, period_end)
     values (date_trunc('week', current_date)::date - 7, date_trunc('week', current_date)::date - 1)
     on conflict do nothing`,
  );

  await db.query(
    `insert into public.ratings (order_id, from_user_id, target_type, target_id, score, tags)
     values ($1, $2, 'merchant', $3, 5, '{Hot food}')`,
    [order1, customer1, merchantA],
  );
  // A rider's rating of the customer, and a low-rating ticket in each zone.
  const riderRating = await db.query<{ id: string }>(
    `insert into public.ratings (order_id, from_user_id, target_type, target_id, score)
     values ($1, $2, 'customer', $3, 2) returning id`,
    [order1, riderA1User, customer1],
  );
  for (const [orderId, zoneId, ratingId] of [
    [order1, zoneA, riderRating.rows[0]?.id ?? null],
    [order2, zoneB, null],
  ] as const) {
    await db.query(
      `insert into public.support_tickets (kind, order_id, zone_id, rating_id, summary)
       values ('low_rating', $1, $2, $3, 'Rated 2 of 5')`,
      [orderId, zoneId, ratingId],
    );
  }
  // A personal voucher (a referral reward) for customer1.
  await db.query(
    `insert into public.promos (code, type, discount_centavos, starts_at, ends_at, owner_id, source, max_redemptions)
     values ('REF' || upper(substr(md5(random()::text), 1, 8)), 'fixed_off', 5000, now(), now() + interval '90 days', $1, 'referral', 1)`,
    [customer1],
  );
  const promo = await db.query<{ id: string }>(
    `insert into public.promos (code, type, discount_centavos, starts_at, ends_at)
     values ('BAGONG' || upper(substr(md5(random()::text), 1, 6)), 'fixed_off', 5000, now(), now() + interval '30 days') returning id`,
  );
  await db.query(
    `insert into public.promo_redemptions (promo_id, user_id, order_id, discount_centavos) values ($1, $2, $3, 5000)`,
    [promo.rows[0]?.id, customer1, order1],
  );
  await db.query(
    `insert into public.referrals (referrer_id, referee_id, code) values ($1, $2, 'CARMEN')`,
    [customer1, customer2],
  );
  await db.query(`insert into public.loyalty_stamps (customer_id, order_id) values ($1, $2)`, [
    customer1,
    order1,
  ]);
  // Points (Phase 14.10): each customer's order earned 20 points; customer1's refund took 1 back.
  for (const [customerId, orderId] of [
    [customer1, order1],
    [customer2, order2],
  ] as const) {
    await db.query(
      `insert into public.points_ledger (customer_id, order_id, kind, points, basis_centavos)
       values ($1, $2, 'earn', 20, 20000)`,
      [customerId, orderId],
    );
  }
  await db.query(
    `insert into public.points_ledger (customer_id, order_id, refund_id, kind, points, basis_centavos)
     select $1, $2, r.id, 'reverse', -1, r.amount_centavos from public.refunds r where r.order_id = $2`,
    [customer1, order1],
  );
  await db.query(
    `insert into public.device_push_subscriptions (user_id, endpoint, p256dh, auth)
     values ($1::uuid, 'https://push.example.test/' || $1::text, 'key', 'auth')`,
    [customer1],
  );
  await db.query(
    `insert into public.notifications (user_id, channel, template, order_id) values ($1, 'push', 'order_delivered', $2)`,
    [customer1, order1],
  );
  await db.query(
    `insert into public.consents (user_id, document, version)
     values ($1, 'terms', '2026-11-23'), ($1, 'privacy', '2026-11-23'), ($2, 'terms', '2026-11-23')`,
    [customer1, customer2],
  );
  await db.query(
    `insert into public.pilot_invites (code, batch, redeemed_by, redeemed_at)
     values ('WORLD001', 'world', $1, now()), ('WORLD002', 'world', $2, now()), ('WORLD003', 'world', null, null)`,
    [customer1, customer2],
  );
  await db.query(
    `insert into public.job_runs (job, finished_at, ok, summary) values ('background', now(), true, '{}')`,
  );
  await db.query(
    `insert into public.audit_logs (actor_id, actor_role, action, entity_type, entity_id)
     values ($1, 'admin', 'kyc.view', 'rider_kyc_documents', null)`,
    [admin],
  );
  await db.query(
    `insert into public.invites (email, role, merchant_id, invited_by, expires_at)
     values ('newstaff@example.test', 'merchant_staff', $1, $2, now() + interval '7 days')`,
    [merchantA, ownerA],
  );
  await db.query(
    `insert into public.fee_rules (zone_id, name, kind, min_distance_m, max_distance_m, fee_centavos)
     values ($1, '0-2 km', 'delivery_distance_band', 0, 2000, 3900), ($2, 'paused 0-2 km', 'delivery_distance_band', 0, 2000, 3900)`,
    [zoneA, pausedZone],
  );
  const application = async (name: string, at: LatLng, zoneId: string | null): Promise<string> => {
    const row = await db.query<{ id: string }>(
      `insert into public.merchant_applications (business_name, owner_name, phone, email, barangay, city, location, zone_id)
       values ($1, 'Applicant', '+639170000999', 'apply@example.test', 'Poblacion', 'Placeholder City',
               extensions.st_setsrid(extensions.st_makepoint($2, $3), 4326)::extensions.geography, $4)
       returning id`,
      [name, at.lng, at.lat, zoneId],
    );
    return row.rows[0]?.id ?? "";
  };
  const applications = {
    A: await application("Lugaw sa Kanto", offsetLatLng(CENTRE_A, 300), zoneA),
    B: await application("Puto ni Lola", offsetLatLng(CENTRE_B, 300), zoneB),
    outside: await application("Malayong Kainan", offsetLatLng(CENTRE_A, 60_000), null),
  };
  await db.query(
    `insert into public.waitlist_signups (name, phone, barangay, location)
     values ('Far Customer', '+639170000998', 'Somewhere',
             extensions.st_setsrid(extensions.st_makepoint($1, $2), 4326)::extensions.geography)`,
    [CENTRE_A.lng + 1, CENTRE_A.lat + 1],
  );
  await db.query(
    `insert into public.merchant_closures (merchant_id, closed_on, reason) values ($1, current_date + 7, 'Fiesta'), ($2, current_date + 7, 'Fiesta')`,
    [merchantA, pendingMerchant],
  );
  await db.query(
    `insert into public.feature_flags (key, description, enabled) values ('pabili_mode_test', 'Pabili (buy-for-me)', false)
     on conflict (key) do nothing`,
  );

  const consoleRole = await db.query<{ id: string }>(
    `insert into public.console_roles (name, base_role, permissions, created_by)
     values ('World marketing', 'admin', array['promos.view', 'tags.view'], $1) returning id`,
    [admin],
  );
  const reportSchedule = await db.query<{ id: string }>(
    `insert into public.report_schedules
       (name, kind, format, frequency, hour, recipients, next_run_at, created_by)
     values ('World sales digest', 'sales_summary', 'csv', 'daily', 7, array[$1]::uuid[],
             now() + interval '1 day', $1) returning id`,
    [admin],
  );
  const reportRun = await db.query<{ id: string }>(
    `insert into public.report_runs
       (schedule_id, kind, format, period_start, period_end, status, row_count, finished_at)
     values ($1, 'sales_summary', 'csv', current_date - 1, current_date - 1, 'delivered', 1, now())
     returning id`,
    [reportSchedule.rows[0]?.id],
  );

  return {
    users: {
      customer1,
      customer2,
      ownerA,
      staffA,
      ownerB,
      riderA1: riderA1User,
      riderA2: riderA2User,
      riderB: riderBUser,
      coordA,
      coordB,
      admin,
    },
    zoneA,
    zoneB,
    pausedZone,
    merchantA,
    merchantB,
    pendingMerchant,
    applications,
    riders: { A1: riderA1, A2: riderA2, B: riderB },
    order1,
    order2,
    order3,
    order4,
    pabili1,
    items: { A: itemA, B: items.B ?? "", pending: items.pending ?? "" },
    tags,
    consoleRole: consoleRole.rows[0]?.id ?? "",
    reportSchedule: reportSchedule.rows[0]?.id ?? "",
    reportRun: reportRun.rows[0]?.id ?? "",
  };
}
