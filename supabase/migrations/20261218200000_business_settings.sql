-- Phase 14.6: business settings the owner edits on the console's Settings page.
-- They live in feature_flags like the other settings (no new table). The rows below carry
-- today's values except the unpaid-order cancel, which the owner moved from 15 to 25 minutes
-- (OPEN_QUESTIONS Q21, answered 2026-12-18). The database reads `unpaid_orders` and `stores`;
-- the app reads `order_times` and `rider_coaching`.

insert into public.feature_flags (key, description, enabled, rollout)
values
  ('order_times', 'How long each step of an order should take, and the whole-order target.', true,
   '{"default_prep_minutes": 15, "pickup_minutes": 10, "ride_minutes": 30, "target_minutes": 35}'),
  ('unpaid_orders', 'Cancel an online order that was never paid after this many minutes.', true,
   '{"cancel_after_minutes": 25}'),
  ('rider_coaching', 'Riders below this rating, with enough ratings, are listed for coaching.', true,
   '{"min_rating": 3.5, "min_ratings": 5}'),
  ('stores', 'Default commission for new stores and the missed-confirmation strikes.', true,
   '{"default_commission_bps": 2000, "strike_alert_count": 3, "strike_window_days": 7}')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Unpaid online orders: the wait comes from `unpaid_orders` (default 25 minutes). It stays under
-- 30 minutes, the life of a PayMongo checkout, whatever the row says. A caller may still pass an
-- interval (tests do); the cron job passes none.
-- ---------------------------------------------------------------------------
drop function private.cancel_unpaid_orders(interval);
create function private.cancel_unpaid_orders(p_after interval default null)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_after interval := p_after;
  v_minutes integer;
  v_count integer;
begin
  if v_after is null then
    select (f.rollout ->> 'cancel_after_minutes')::integer into v_minutes
      from public.feature_flags f where f.key = 'unpaid_orders';
    v_after := make_interval(mins => least(greatest(coalesce(v_minutes, 25), 5), 29));
  end if;

  perform set_config('klikgo.actor_id', '', true);
  perform set_config('klikgo.actor_role', '', true);
  perform set_config('klikgo.event_meta', '{"reason":"payment_timeout","by":"system"}', true);

  with expired as (
    update public.orders o
       set status = 'cancelled', cancel_reason = 'payment_timeout', payment_status = 'failed'
     where o.status = 'awaiting_payment' and o.created_at < now() - v_after
    returning o.id
  ), failed_payments as (
    update public.payments p set status = 'failed'
      from expired e
     where p.order_id = e.id and p.status in ('pending', 'processing')
    returning p.id
  ), released as (
    delete from public.promo_redemptions r using expired e where r.order_id = e.id returning r.id
  )
  select count(*) into v_count from expired;
  return v_count;
end;
$$;
revoke all on function private.cancel_unpaid_orders(interval) from public;

-- ---------------------------------------------------------------------------
-- The store deadline, as before (text, alert, cancel), plus strikes (OPEN_QUESTIONS Q26): an
-- order a store let time out is a strike. When a store reaches `strike_alert_count` strikes
-- within `strike_window_days`, its zone's coordinators are alerted once. No fee during the pilot.
-- The texts now say the minutes the admin set instead of a fixed 2.
-- ---------------------------------------------------------------------------
create or replace function private.escalate_merchant_sla(p_now timestamptz default now())
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_flag public.feature_flags;
  v_sms interval;
  v_alert interval;
  v_cancel interval;
  v_left_min integer;
  v_alert_min integer;
  v_texted integer;
  v_flagged integer;
  v_cancelled integer;
  v_expired uuid[];
  v_strike_count integer;
  v_strike_days integer;
  v_struck integer := 0;
begin
  select * into v_flag from public.feature_flags where key = 'merchant_sla';
  if not found or not v_flag.enabled then
    return jsonb_build_object('enabled', false);
  end if;
  v_sms := make_interval(secs => coalesce((v_flag.rollout ->> 'sms_after_s')::integer, 60));
  v_alert := make_interval(secs => coalesce((v_flag.rollout ->> 'flag_after_s')::integer, 120));
  v_cancel := make_interval(secs => coalesce((v_flag.rollout ->> 'cancel_after_s')::integer, 180));
  v_left_min := greatest(ceil(extract(epoch from v_cancel - v_sms) / 60), 1);
  v_alert_min := greatest(ceil(extract(epoch from v_alert) / 60), 1);

  with due as (
    update public.orders o set sla_sms_at = p_now
     where o.kind = 'store' and o.status = 'placed' and o.sla_sms_at is null
       and o.placed_at <= p_now - v_sms and o.placed_at > p_now - v_cancel
    returning o.id, o.code, o.merchant_id
  ), queued as (
    insert into public.notifications (user_id, channel, template, payload, order_id)
    select m.owner_id, 'sms', 'merchant_order_waiting',
           jsonb_build_object('orderId', d.id, 'code', d.code, 'store', m.name, 'minutes', v_left_min),
           d.id
      from due d join public.merchants m on m.id = d.merchant_id
    returning 1
  )
  select count(*) into v_texted from due;

  with due as (
    update public.orders o set sla_flagged_at = p_now
     where o.kind = 'store' and o.status = 'placed' and o.sla_flagged_at is null
       and o.placed_at <= p_now - v_alert and o.placed_at > p_now - v_cancel
    returning o.id, o.code, o.merchant_id, o.zone_id
  ), queued as (
    insert into public.notifications (user_id, channel, template, payload, order_id)
    select ur.user_id, ch.channel, 'order_unacknowledged',
           jsonb_build_object('orderId', d.id, 'code', d.code, 'store', m.name, 'minutes', v_alert_min),
           d.id
      from due d
      join public.merchants m on m.id = d.merchant_id
      join public.user_roles ur on ur.role = 'coordinator' and ur.zone_id = d.zone_id
      cross join (values ('push'::public.notification_channel), ('in_app'::public.notification_channel)) ch (channel)
    returning 1
  )
  select count(*) into v_flagged from due;

  perform set_config('klikgo.actor_id', '', true);
  perform set_config('klikgo.actor_role', '', true);
  perform set_config('klikgo.event_meta', '{"reason":"merchant_timeout","by":"system"}', true);
  with expired as (
    update public.orders o set status = 'cancelled', cancel_reason = 'merchant_timeout'
     where o.kind = 'store' and o.status = 'placed' and o.placed_at <= p_now - v_cancel
    returning o.id, o.code, o.customer_id, o.merchant_id
  ), released as (
    delete from public.promo_redemptions r using expired e where r.order_id = e.id returning 1
  ), told as (
    insert into public.notifications (user_id, channel, template, payload, order_id)
    select e.customer_id, ch.channel, 'order_store_timeout',
           jsonb_build_object('orderId', e.id, 'code', e.code, 'store', m.name), e.id
      from expired e
      join public.merchants m on m.id = e.merchant_id
      cross join (values ('push'::public.notification_channel), ('in_app'::public.notification_channel)) ch (channel)
    returning 1
  )
  select count(*), coalesce(array_agg(id), '{}') into v_cancelled, v_expired from expired;
  perform set_config('klikgo.event_meta', '', true);

  -- Strikes: alert once, when this run takes a store from below the count to the count or more.
  if v_cancelled > 0 then
    select least(greatest(coalesce((f.rollout ->> 'strike_alert_count')::integer, 3), 1), 50),
           least(greatest(coalesce((f.rollout ->> 'strike_window_days')::integer, 7), 1), 90)
      into v_strike_count, v_strike_days
      from public.feature_flags f where f.key = 'stores';
    v_strike_count := coalesce(v_strike_count, 3);
    v_strike_days := coalesce(v_strike_days, 7);

    with tally as (
      select o.merchant_id,
             count(*)::integer as strikes,
             (count(*) filter (where o.id = any (v_expired)))::integer as fresh
        from public.orders o
       where o.cancel_reason = 'merchant_timeout'
         and o.placed_at > p_now - make_interval(days => v_strike_days)
         and o.merchant_id in (select x.merchant_id from public.orders x where x.id = any (v_expired))
       group by o.merchant_id
    ), crossed as (
      select t.merchant_id, t.strikes from tally t
       where t.strikes >= v_strike_count and t.strikes - t.fresh < v_strike_count
    ), queued as (
      insert into public.notifications (user_id, channel, template, payload)
      select ur.user_id, ch.channel, 'store_strikes',
             jsonb_build_object('merchantId', m.id, 'store', m.name, 'strikes', c.strikes,
                                'days', v_strike_days)
        from crossed c
        join public.merchants m on m.id = c.merchant_id
        join public.user_roles ur on ur.role = 'coordinator' and ur.zone_id = m.zone_id
        cross join (values ('push'::public.notification_channel), ('in_app'::public.notification_channel)) ch (channel)
      returning 1
    )
    select count(*) into v_struck from crossed;
  end if;

  return jsonb_build_object(
    'enabled', true, 'texted', v_texted, 'flagged', v_flagged, 'cancelled', v_cancelled,
    'struck', v_struck
  );
end;
$$;
