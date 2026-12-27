-- Phase 14.10 — points and tiers, recorded but not shown (docs/BUILD_PLAN.md, OPEN_QUESTIONS Q42).
--
-- The owner wants customers to start earning points now, so Silver and Gold tiers have history on
-- the day they launch, while customers see nothing until the owner switches them on.
--
--   * points_ledger: one 'earn' row per delivered order (item subtotal ÷ the earning rate), and one
--     'reverse' row per successful refund of such an order (negative points, in proportion to the
--     money refunded). A customer's points are the sum of their rows. Rows are never edited or
--     deleted, so the history explains every total.
--   * orders.points_recorded_at: set when the order's earn row is written, so the background job
--     finds the delivered orders still to do through a small index. Every order delivered before
--     this migration starts with it empty, which makes the job's first runs the one-off backfill:
--     history is filled in by the same code that earns live points, so the totals agree.
--   * feature_flags 'points': the earning rate and the Silver and Gold thresholds. Its switch is
--     "Launch points": off, customers see no points anywhere; points are recorded either way.
--
-- The server writes every row (PointsService through the background job). Clients never read
-- the ledger directly, not even their own rows, so no API shows points while the switch is off;
-- admins may read it for support.

create table public.points_ledger (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles (id) on delete cascade,
  order_id uuid not null references public.orders (id) on delete cascade,
  -- Set for a reversal: the refund that took the points back.
  refund_id uuid unique references public.refunds (id) on delete cascade,
  kind text not null check (kind in ('earn', 'reverse')),
  points integer not null,
  -- The money the points were worked out from: the item subtotal, or the refunded amount.
  basis_centavos integer not null check (basis_centavos >= 0),
  created_at timestamptz not null default now(),
  constraint points_ledger_refund_kind check ((kind = 'reverse') = (refund_id is not null)),
  constraint points_ledger_sign check (
    (kind = 'earn' and points >= 0) or (kind = 'reverse' and points <= 0)
  )
);
-- One earn row per order, so a job run that overlaps another can't earn twice.
create unique index points_ledger_earn_once on public.points_ledger (order_id) where kind = 'earn';
create index points_ledger_customer_idx on public.points_ledger (customer_id);
comment on table public.points_ledger is
  'Customer points: one earn row per delivered order, one reverse row per refund. Written by the server only.';

alter table public.points_ledger enable row level security;
create policy points_ledger_select_admin on public.points_ledger for select to authenticated
  using (private.is_admin());
grant select on public.points_ledger to authenticated;

alter table public.orders add column points_recorded_at timestamptz;
comment on column public.orders.points_recorded_at is
  'When the order''s points were recorded (Phase 14.10); empty while the background job has it to do.';
create index orders_points_due_idx on public.orders (delivered_at)
  where status = 'delivered' and points_recorded_at is null;

-- ---------------------------------------------------------------------------
-- The settings row: suggested numbers until the owner sets them (1 point per ₱10 of items,
-- Silver from 500 points, Gold from 1,500). Off, so customers see nothing until launch.
-- ---------------------------------------------------------------------------
insert into public.feature_flags (key, description, enabled, rollout)
values
  ('points', 'Launch points: customers see their points and tier. Points are recorded either way.', false,
   '{"centavos_per_point": 1000, "silver_points": 500, "gold_points": 1500}')
on conflict (key) do nothing;
