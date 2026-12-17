-- Phase 14.2d — admin console access: custom console roles and disabled accounts.
--
-- 1. Console roles: an admin can make a custom role (for example "Marketing" or "Area lead") on
--    top of the admin role (every area) or the coordinator role (the zone of the person's grant).
--    A custom role only ever NARROWS what its base role may do in the console: it lists the
--    console permissions (module.view/create/edit/delete) the person keeps. The BFF checks the
--    list on every /api/admin route and console page; the base role still decides everything
--    else, including RLS, so a custom role can never grant more than its base role.
-- 2. Disabled accounts: a profile whose status is not 'active' holds no role anywhere. The role
--    helpers behind every RLS policy now ignore such profiles, and the server's role loader does
--    the same, so disabling someone ends their access on their next request.
-- 3. Activity logs: an index for reading the audit log newest first.

-- Every console permission, in module order. Mirrors CONSOLE_PERMISSIONS in
-- packages/types/src/console-access.ts (packages/db/test/console-permissions.db.test.ts checks).
create function private.console_permissions() returns text[]
language sql immutable set search_path = '' as $$
  select array[
    'orders.view', 'orders.create', 'orders.edit', 'orders.delete',
    'sales.view', 'sales.create', 'sales.edit', 'sales.delete',
    'riders.view', 'riders.create', 'riders.edit', 'riders.delete',
    'merchants.view', 'merchants.create', 'merchants.edit', 'merchants.delete',
    'tags.view', 'tags.create', 'tags.edit', 'tags.delete',
    'promos.view', 'promos.create', 'promos.edit', 'promos.delete',
    'areas.view', 'areas.create', 'areas.edit', 'areas.delete',
    'payouts.view', 'payouts.create', 'payouts.edit', 'payouts.delete',
    'users.view', 'users.create', 'users.edit', 'users.delete',
    'roles.view', 'roles.create', 'roles.edit', 'roles.delete',
    'reports.view', 'reports.create', 'reports.edit', 'reports.delete',
    'logs.view'
  ]::text[];
$$;
comment on function private.console_permissions is
  'Every console permission (module.operation); custom console roles pick from this list.';

create table public.console_roles (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 40),
  description text check (description is null or char_length(description) between 1 and 200),
  base_role public.app_role not null check (base_role in ('admin', 'coordinator')),
  permissions text[] not null default '{}'
    check (permissions <@ private.console_permissions() and array_position(permissions, null) is null),
  archived_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index console_roles_name_key on public.console_roles (lower(btrim(name)));
create trigger console_roles_updated_at before update on public.console_roles
  for each row execute function private.set_updated_at();

-- Admins read them (the console); written by the server only. Nobody else needs to see them.
alter table public.console_roles enable row level security;
create policy console_roles_select_admin on public.console_roles for select to authenticated
  using (private.is_admin());
grant select on public.console_roles to authenticated;
comment on table public.console_roles is
  'Custom console roles: narrow an admin or coordinator grant to some console modules; archived, never deleted.';

-- A grant may carry a custom console role of the same base role. Archiving a role that people
-- still hold is refused by the service; the foreign key stops a hard delete.
alter table public.user_roles
  add column console_role_id uuid references public.console_roles (id) on delete restrict,
  add constraint user_roles_console_role_base check (
    console_role_id is null or role in ('admin', 'coordinator')
  );
create index user_roles_console_role_idx on public.user_roles (console_role_id)
  where console_role_id is not null;
comment on column public.user_roles.console_role_id is
  'Custom console role narrowing this admin or coordinator grant; null = the full built-in role.';

create function private.check_console_role_base() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_base public.app_role;
begin
  if new.console_role_id is null then
    return new;
  end if;
  select base_role into v_base from public.console_roles where id = new.console_role_id;
  if v_base is distinct from new.role then
    raise exception 'console role % is for %, not %', new.console_role_id, v_base, new.role
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger user_roles_console_role_base before insert or update of console_role_id, role
  on public.user_roles for each row execute function private.check_console_role_base();

-- Disabled (or deleted) people hold no role in RLS. Same signatures, so every policy that uses
-- these helpers picks the change up.
create or replace function private.has_role(p_role public.app_role, p_merchant_id uuid default null, p_zone_id uuid default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_roles ur
    join public.profiles p on p.id = ur.user_id and p.status = 'active'
    where ur.user_id = (select auth.uid())
      and ur.role = p_role
      and (p_merchant_id is null or ur.merchant_id = p_merchant_id)
      and (p_zone_id is null or ur.zone_id = p_zone_id)
  );
$$;

create or replace function private.is_merchant_member(p_merchant_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_roles ur
    join public.profiles p on p.id = ur.user_id and p.status = 'active'
    where ur.user_id = (select auth.uid())
      and ur.merchant_id = p_merchant_id
      and ur.role in ('merchant_owner', 'merchant_staff')
  );
$$;

create index audit_logs_created_idx on public.audit_logs (created_at desc, id desc);
