-- Phase 14.5 — in-app support messages ("Get help" form) with a copy to a Google Sheet.
--
-- A signed-in customer writes to KlikGo support from the app, optionally about one of their own
-- orders. The server writes every row (SupportService checks the order is theirs and rate-limits
-- sending); clients only read through RLS:
--   * the customer reads their own messages;
--   * admins read every message, coordinators the messages about orders in their zones
--     (a message with no order has no zone, so only admins see it).
-- After saving, the server copies the message to the owner's Google Sheet when one is set up
-- (GOOGLE_SERVICE_ACCOUNT_JSON + SUPPORT_SHEET_ID). sheet_copy records how that went, so the
-- console can try a failed copy again. No phone number is stored here or sent to the Sheet.

create type public.support_topic as enum (
  'order_problem', 'payment_refund', 'rider', 'store', 'account', 'other'
);
create type public.support_message_status as enum ('open', 'resolved');
create type public.support_sheet_copy as enum ('off', 'copied', 'failed');

create table public.support_messages (
  id uuid primary key default gen_random_uuid(),
  -- The reference the customer sees and the console and Sheet use ("SUP-7QK2MD").
  code text not null unique check (code ~ '^SUP-[A-Z0-9]{6}$'),
  customer_id uuid not null references public.profiles (id) on delete cascade,
  order_id uuid references public.orders (id) on delete set null,
  -- The order's zone, kept so coordinators see their zones' messages (null without an order).
  zone_id uuid references public.zones (id) on delete set null,
  topic public.support_topic not null,
  body text not null check (char_length(body) between 10 and 1000 and body = btrim(body)),
  status public.support_message_status not null default 'open',
  resolved_at timestamptz,
  resolved_by uuid references public.profiles (id) on delete set null,
  resolution text check (resolution is null or char_length(resolution) between 3 and 300),
  sheet_copy public.support_sheet_copy not null default 'off',
  sheet_copied_at timestamptz,
  created_at timestamptz not null default now(),
  constraint support_messages_resolved check ((status = 'resolved') = (resolved_at is not null)),
  constraint support_messages_zone_needs_order check (zone_id is null or order_id is not null),
  constraint support_messages_copied_at check ((sheet_copy = 'copied') = (sheet_copied_at is not null))
);
create index support_messages_inbox_idx on public.support_messages (status, created_at);
create index support_messages_zone_idx on public.support_messages (zone_id, created_at)
  where zone_id is not null;
create index support_messages_customer_idx on public.support_messages (customer_id, created_at desc);
create index support_messages_order_idx on public.support_messages (order_id)
  where order_id is not null;
comment on table public.support_messages is
  'Messages from the in-app Get help form; copied to the owner''s Google Sheet. Written by the server only.';

alter table public.support_messages enable row level security;
create policy support_messages_select on public.support_messages for select to authenticated
  using (
    customer_id = (select auth.uid())
    or (coalesce((select auth.jwt() ->> 'aal'), '') = 'aal2' and (
      private.is_admin()
      or (zone_id is not null and private.coordinates_zone(zone_id))
    ))
  );
grant select on public.support_messages to authenticated;

-- ---------------------------------------------------------------------------
-- Privacy: deleting an account removes that customer's support messages (the Google Sheet is the
-- owner's own copy; docs/OPEN_QUESTIONS.md Q46 covers clearing it).
-- ---------------------------------------------------------------------------
create function private.erase_support_messages() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'deleted' and old.status is distinct from 'deleted' then
    delete from public.support_messages where customer_id = new.id;
  end if;
  return null;
end;
$$;
revoke all on function private.erase_support_messages() from public, anon, authenticated;
create trigger profiles_erase_support_messages after update of status on public.profiles
  for each row execute function private.erase_support_messages();
