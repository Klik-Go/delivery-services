-- Phase 14.2b — manual ledger adjustments (admin console → Sales → Record adjustment).
--
-- An admin credits a store or rider (KlikGo owes them more, e.g. goodwill for a missing item) or
-- charges them (takes money back, e.g. an overpayment). Each adjustment writes one balanced
-- ledger transaction, so the next weekly settlement pays or nets it automatically:
--   credit  debit manual_adjustments              credit merchant_payable / rider_payable
--   charge  debit merchant_payable / rider_payable credit manual_adjustments
-- Like the ledger, adjustments are append-only. A mistake is undone by a reversal: a new
-- adjustment for the opposite amount that points at the original (at most one per original).

create sequence public.ledger_adjustment_number start 1001;

create table public.ledger_adjustments (
  id uuid primary key default gen_random_uuid(),
  number integer not null unique default nextval('public.ledger_adjustment_number'),
  party_type public.ledger_party not null check (party_type in ('merchant', 'rider')),
  party_id uuid not null,
  order_id uuid references public.orders (id) on delete restrict,
  amount_centavos integer not null
    check (amount_centavos <> 0 and abs(amount_centavos) <= 10000000),
  reason text not null check (char_length(reason) between 3 and 400),
  txn_id uuid not null unique,
  reverses_id uuid unique references public.ledger_adjustments (id) on delete restrict,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint ledger_adjustments_not_self check (reverses_id is null or reverses_id <> id)
);
alter sequence public.ledger_adjustment_number owned by public.ledger_adjustments.number;
create index ledger_adjustments_party_idx
  on public.ledger_adjustments (party_type, party_id, created_at desc);
create index ledger_adjustments_created_idx on public.ledger_adjustments (created_at desc);
create trigger ledger_adjustments_append_only before update or delete on public.ledger_adjustments
  for each row execute function private.forbid_change();

-- The party must be a real store or rider (party_id cannot carry a foreign key to two tables).
create function private.ledger_adjustments_party_exists() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.party_type = 'merchant' and not exists (select 1 from public.merchants where id = new.party_id))
     or (new.party_type = 'rider' and not exists (select 1 from public.riders where id = new.party_id)) then
    raise exception 'ledger_adjustment_unknown_party' using errcode = 'foreign_key_violation';
  end if;
  return new;
end;
$$;
create trigger ledger_adjustments_party before insert on public.ledger_adjustments
  for each row execute function private.ledger_adjustments_party_exists();

-- Same visibility as the ledger: admins, and each store owner or rider for their own money.
-- Written by the server only (no insert grant for signed-in users).
alter table public.ledger_adjustments enable row level security;
create policy ledger_adjustments_select on public.ledger_adjustments for select to authenticated
  using (
    private.is_admin()
    or (party_type = 'merchant' and private.is_merchant_owner(party_id))
    or (party_type = 'rider' and party_id = private.current_rider_id())
  );
grant select on public.ledger_adjustments to authenticated;
comment on table public.ledger_adjustments is
  'Manual credits/charges to stores and riders, each with a balanced ledger txn (server writes only).';
