-- Phase 14.11 — beta tester numbers (owner request 2026-12-19).
--
-- While SMS is off, the shared test code signs customers in. The owner wants to see which
-- numbers take part in the beta, add new ones and remove them from the admin console, and to
-- choose whether only those numbers may use the test code (owner's answer: "Beta list only").
--
--   * beta_testers: one row per number added to the list. Removing a number marks the row
--     removed (removed_at) instead of deleting it, so the list keeps its history and the number
--     can be added again. The customer's account and orders are never touched.
--   * feature_flags 'beta_list_only': off at first, so nothing changes on the live site until an
--     admin switches it on. When on, the test code works only for numbers on the list.
--
-- The server writes every row (BetaTesterService, admins only, audited); clients only read, and
-- only admins with a second factor. Real SMS codes are not affected: the list only gates the
-- test code, which itself switches off once SMS is set up.

create table public.beta_testers (
  id uuid primary key default gen_random_uuid(),
  phone text not null check (phone ~ '^\+63[89][0-9]{9}$'),
  -- A short label so the owner knows whose number it is ("Ate Lyn, Lucena").
  note text check (note is null or (char_length(note) between 1 and 80 and note = btrim(note))),
  added_by uuid references public.profiles (id) on delete set null,
  added_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid references public.profiles (id) on delete set null,
  constraint beta_testers_removed check (removed_by is null or removed_at is not null)
);
-- A number is on the list at most once at a time; a removed number can be added again.
create unique index beta_testers_active_phone_idx on public.beta_testers (phone)
  where removed_at is null;
create index beta_testers_added_idx on public.beta_testers (added_at desc);
comment on table public.beta_testers is
  'Customer numbers on the beta list (test-code sign-in while SMS is off). Written by the server only.';

alter table public.beta_testers enable row level security;
create policy beta_testers_select_admin on public.beta_testers for select to authenticated
  using (coalesce((select auth.jwt() ->> 'aal'), '') = 'aal2' and private.is_admin());
grant select on public.beta_testers to authenticated;

-- ---------------------------------------------------------------------------
-- Privacy: deleting an account takes its number off the beta list.
-- ---------------------------------------------------------------------------
create function private.erase_beta_tester() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'deleted' and old.status is distinct from 'deleted' and old.phone is not null then
    delete from public.beta_testers where phone = old.phone;
  end if;
  return null;
end;
$$;
revoke all on function private.erase_beta_tester() from public, anon, authenticated;
create trigger profiles_erase_beta_tester after update of status on public.profiles
  for each row execute function private.erase_beta_tester();

-- ---------------------------------------------------------------------------
-- The switch: off until an admin turns it on from the Beta testers page.
-- ---------------------------------------------------------------------------
insert into public.feature_flags (key, description, enabled, rollout)
values
  ('beta_list_only', 'Only numbers on the beta list may sign in with the test code.', false, '{}')
on conflict (key) do nothing;
