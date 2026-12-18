-- Phase 14.7 — a ready-made console role for each module ("1 control per module", owner 2026-12-18).
--
-- Each ready-made role is a console_roles row built on the admin role with every operation of
-- one module and nothing else ("Riders admin": riders.view/create/edit/delete). Like a custom
-- role it only ever narrows the admin role, so row-level security stays the outer limit. People
-- get one the same way as a custom role (user_roles.console_role_id); sign-in needs no change.
--
-- Ready-made roles cannot be edited, archived or deleted: the column check pins each row's
-- permissions to its module, and a trigger refuses any other change, so the database holds the
-- line even if the server's own check were skipped.

-- One module's permissions, in the order of private.console_permissions().
create function private.console_module_permissions(p_module text) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(t.permission order by t.ord), '{}'::text[])
    from unnest(private.console_permissions()) with ordinality as t(permission, ord)
   where split_part(t.permission, '.', 1) = p_module;
$$;
comment on function private.console_module_permissions is
  'Every console permission of one module ("riders" -> riders.view, riders.create, ...).';

alter table public.console_roles
  add column module text unique,
  add constraint console_roles_module_check check (
    module is null or (
      base_role = 'admin'
      and cardinality(private.console_module_permissions(module)) > 0
      and permissions = private.console_module_permissions(module)
    )
  );
comment on column public.console_roles.module is
  'Set on the ready-made role of one console module (read-only); null for a custom role.';

create function private.protect_module_roles() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.module is not null then
      raise exception 'ready-made console role % cannot be deleted', old.name
        using errcode = 'check_violation';
    end if;
    return old;
  end if;
  if old.module is null and new.module is not null then
    raise exception 'a custom console role cannot become a ready-made role'
      using errcode = 'check_violation';
  end if;
  if old.module is not null
     and (new.name, new.description, new.base_role, new.permissions, new.archived_at, new.module)
         is distinct from
         (old.name, old.description, old.base_role, old.permissions, old.archived_at, old.module)
  then
    raise exception 'ready-made console role % cannot be changed', old.name
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger console_roles_protect_module before update or delete on public.console_roles
  for each row execute function private.protect_module_roles();

-- A custom role an admin already named like a ready-made one keeps working under a new name.
update public.console_roles
   set name = left(btrim(name), 31) || ' (custom)'
 where module is null
   and lower(btrim(name)) in (
     'orders admin', 'sales admin', 'riders admin', 'merchants admin', 'product tags admin',
     'promo codes admin', 'allowed areas admin', 'payouts admin', 'users admin', 'roles admin',
     'reports admin', 'activity logs admin'
   );

-- The ready-made roles, in module order. Names mirror MODULE_ROLE_NAMES in
-- packages/types/src/console-access.ts (packages/db/test/enums.db.test.ts checks).
insert into public.console_roles (name, description, base_role, permissions, module)
select v.name, v.description, 'admin', private.console_module_permissions(v.module), v.module
  from (values
    ('orders', 'Orders admin', 'Everything in Orders: view, create, edit and cancel. Nothing else in the console.'),
    ('sales', 'Sales admin', 'Everything in Sales: view, create, edit and reverse. Nothing else in the console.'),
    ('riders', 'Riders admin', 'Everything in Riders: view, add, edit and suspend. Nothing else in the console.'),
    ('merchants', 'Merchants admin', 'Everything in Merchants: view, add, edit and suspend. Nothing else in the console.'),
    ('tags', 'Product tags admin', 'Everything in Product tags: view, add, edit and archive. Nothing else in the console.'),
    ('promos', 'Promo codes admin', 'Everything in Promo codes: view, add, edit and pause. Nothing else in the console.'),
    ('areas', 'Allowed areas admin', 'Everything in Allowed areas: view, add, edit and pause. Nothing else in the console.'),
    ('payouts', 'Payouts admin', 'Everything in Payouts: view, settle, mark paid and record cash. Nothing else in the console.'),
    ('users', 'Users admin', 'Everything in Users: view, invite, edit and disable. Nothing else in the console.'),
    ('roles', 'Roles admin', 'Everything in Roles and permissions: view, add, edit and archive. Nothing else in the console.'),
    ('reports', 'Reports admin', 'Everything in Reports. Nothing else in the console.'),
    ('logs', 'Activity logs admin', 'Reads the activity logs. Nothing else in the console.')
  ) as v(module, name, description);
