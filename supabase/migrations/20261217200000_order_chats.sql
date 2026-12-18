-- Phase 14.4 — in-app chats and private rider calls.
--
-- Two conversations hang off each order:
--   store  customer ↔ the store's team (owner and staff). Pabili orders have no store.
--   rider  customer ↔ the rider delivering it. Each message keeps the rider it was with, so a
--          rider who is taken off the order never sees what the next rider and the customer say.
-- The server writes every message (ChatService checks who may write and when the chat closes);
-- clients only read, through RLS, and follow 'chat' broadcasts that carry ids, never text.
-- Nobody's phone number is ever stored here. Calls go through a private line (ICallBridge) and
-- call_requests only records that a call was asked for, for abuse checks and support.

create type public.chat_channel as enum ('store', 'rider');
create type public.chat_side as enum ('customer', 'store', 'rider');
create type public.call_request_status as enum ('connecting', 'unavailable', 'failed');

create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  channel public.chat_channel not null,
  -- The rider of a rider-channel conversation (null on the store channel).
  rider_id uuid references public.riders (id) on delete set null,
  sender_id uuid references public.profiles (id) on delete set null,
  sender_side public.chat_side not null,
  body text not null check (char_length(body) between 1 and 500 and body = btrim(body)),
  created_at timestamptz not null default now(),
  constraint chat_messages_side_fits_channel check (
    (channel = 'store' and sender_side in ('customer', 'store') and rider_id is null)
    or (channel = 'rider' and sender_side in ('customer', 'rider'))
  )
);
create index chat_messages_thread_idx on public.chat_messages (order_id, channel, created_at);
create index chat_messages_rider_idx on public.chat_messages (rider_id, created_at desc)
  where rider_id is not null;
create index chat_messages_created_idx on public.chat_messages (created_at);

comment on table public.chat_messages is
  'Order chats (customer ↔ store, customer ↔ rider). Written by the server only.';

-- How far each person has read a conversation (drives the unread badges).
create table public.chat_reads (
  order_id uuid not null references public.orders (id) on delete cascade,
  channel public.chat_channel not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  last_read_at timestamptz not null,
  primary key (order_id, channel, user_id)
);
create index chat_reads_user_idx on public.chat_reads (user_id);
comment on table public.chat_reads is 'Last time each person read an order chat. Written by the server only.';

-- A record that someone asked to call through the private line. No numbers, ever.
create table public.call_requests (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  caller_id uuid references public.profiles (id) on delete set null,
  caller_side public.chat_side not null check (caller_side in ('customer', 'rider')),
  callee_side public.chat_side not null check (callee_side in ('customer', 'rider')),
  status public.call_request_status not null,
  -- The calling provider's id for the call, when one was placed (support lookups only).
  provider_ref text check (provider_ref is null or char_length(provider_ref) <= 120),
  created_at timestamptz not null default now(),
  constraint call_requests_two_sides check (caller_side <> callee_side)
);
create index call_requests_order_idx on public.call_requests (order_id, created_at desc);
create index call_requests_caller_idx on public.call_requests (caller_id, created_at desc);
comment on table public.call_requests is
  'Calls asked for through the private line (no phone numbers). Written by the server only.';

-- ---------------------------------------------------------------------------
-- Who can read what. Store staff and coordinators need a second sign-in factor, like the order
-- topics in private.can_follow_topic.
-- ---------------------------------------------------------------------------
create function private.can_read_chat(p_order_id uuid, p_channel public.chat_channel, p_rider_id uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.orders o
     where o.id = p_order_id
       and (
         o.customer_id = (select auth.uid())
         or (p_channel = 'rider' and p_rider_id is not null and p_rider_id = private.current_rider_id())
         or (coalesce((select auth.jwt() ->> 'aal'), '') = 'aal2' and (
           (p_channel = 'store' and private.is_merchant_member(o.merchant_id))
           or private.coordinates_zone(o.zone_id)
           or private.is_admin()
         ))
       )
  );
$$;
revoke all on function private.can_read_chat(uuid, public.chat_channel, uuid) from public, anon;
grant execute on function private.can_read_chat(uuid, public.chat_channel, uuid) to authenticated;

alter table public.chat_messages enable row level security;
create policy chat_messages_select on public.chat_messages for select to authenticated
  using (private.can_read_chat(order_id, channel, rider_id));
grant select on public.chat_messages to authenticated;

alter table public.chat_reads enable row level security;
create policy chat_reads_select on public.chat_reads for select to authenticated
  using (user_id = (select auth.uid()));
grant select on public.chat_reads to authenticated;

alter table public.call_requests enable row level security;
create policy call_requests_select on public.call_requests for select to authenticated
  using (
    caller_id = (select auth.uid())
    or (coalesce((select auth.jwt() ->> 'aal'), '') = 'aal2' and (
      private.is_admin()
      or exists (select 1 from public.orders o where o.id = order_id and private.coordinates_zone(o.zone_id))
    ))
  );
grant select on public.call_requests to authenticated;

-- ---------------------------------------------------------------------------
-- Live updates: a 'chat' event with ids only. Followers refetch through the BFF.
-- ---------------------------------------------------------------------------
create function private.broadcast_chat_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_payload jsonb := jsonb_build_object('orderId', new.order_id, 'channel', new.channel, 'at', new.created_at);
  v_merchant uuid;
begin
  perform realtime.send(v_payload, 'chat', 'order:' || new.order_id::text, true);
  if new.channel = 'store' then
    select merchant_id into v_merchant from public.orders where id = new.order_id;
    if v_merchant is not null then
      perform realtime.send(v_payload, 'chat', 'merchant:' || v_merchant::text, true);
    end if;
  elsif new.rider_id is not null then
    perform realtime.send(v_payload, 'chat', 'rider:' || new.rider_id::text, true);
  end if;
  return null;
exception when others then
  raise warning 'chat broadcast failed: %', sqlerrm;
  return null;
end;
$$;
revoke all on function private.broadcast_chat_message() from public, anon, authenticated;
create trigger chat_messages_broadcast after insert on public.chat_messages
  for each row execute function private.broadcast_chat_message();

-- ---------------------------------------------------------------------------
-- Privacy: chats can hold addresses and other details, so they do not outlive their use.
--   * Deleting an account removes every chat on that customer's orders and everything they sent.
--   * Chats are deleted 30 days after the order closes (delivered, cancelled, rejected, failed).
-- ---------------------------------------------------------------------------
create function private.erase_chats() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'deleted' and old.status is distinct from 'deleted' then
    delete from public.chat_messages m
     using public.orders o
     where o.id = m.order_id and o.customer_id = new.id;
    delete from public.chat_messages where sender_id = new.id;
    delete from public.chat_reads where user_id = new.id;
  end if;
  return null;
end;
$$;
revoke all on function private.erase_chats() from public, anon, authenticated;
create trigger profiles_erase_chats after update of status on public.profiles
  for each row execute function private.erase_chats();

create function private.purge_old_chats(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_deleted integer;
begin
  delete from public.chat_messages m
   using public.orders o
   where o.id = m.order_id
     and coalesce(o.delivered_at, o.cancelled_at, o.rejected_at, o.failed_at) < p_now - interval '30 days';
  get diagnostics v_deleted = row_count;
  delete from public.chat_reads r
   using public.orders o
   where o.id = r.order_id
     and coalesce(o.delivered_at, o.cancelled_at, o.rejected_at, o.failed_at) < p_now - interval '30 days';
  return v_deleted;
end;
$$;
revoke all on function private.purge_old_chats(timestamptz) from public, anon, authenticated;
select cron.schedule('purge-old-chats', '17 19 * * *', $$select private.purge_old_chats()$$);
