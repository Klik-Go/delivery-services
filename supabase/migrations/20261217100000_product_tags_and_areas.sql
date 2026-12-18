-- Phase 14.2c — admin console catalog and coverage.
--
-- 1. Product tags: one platform-wide list of tags (cuisine, dietary, category, badge) that power
--    search, filters and badges in the customer app. Admins keep the list; stores attach tags to
--    their own menu items. Tags are never hard-deleted: "deleting" archives the tag, which hides
--    it (and every link to it) from customers and stores until an admin restores it.
-- 2. Allowed areas: zones gain the city and region they sit in (for the console's filters) and an
--    optional launch date, so an inactive zone with a future launch date reads as "coming soon"
--    instead of "paused".

create type public.product_tag_type as enum ('cuisine', 'dietary', 'category', 'badge');
create type public.product_tag_color as enum
  ('purple', 'indigo', 'sky', 'green', 'amber', 'pink', 'red', 'brown');

create table public.product_tags (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 40),
  slug text not null unique
    check (char_length(slug) between 2 and 48 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  type public.product_tag_type not null,
  color public.product_tag_color not null default 'purple',
  is_visible boolean not null default true,
  description text check (description is null or char_length(description) between 1 and 200),
  archived_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index product_tags_type_idx on public.product_tags (type, name);
create trigger product_tags_updated_at before update on public.product_tags
  for each row execute function private.set_updated_at();

-- Customers and stores see live, visible tags; admins see every tag. Written by the server only.
alter table public.product_tags enable row level security;
create policy product_tags_select on public.product_tags for select to anon, authenticated
  using ((is_visible and archived_at is null) or private.is_admin());
grant select on public.product_tags to anon, authenticated;
comment on table public.product_tags is
  'Platform-wide product tags (admin console → Product tags); archived, never deleted.';

create table public.menu_item_tags (
  menu_item_id uuid not null references public.menu_items (id) on delete cascade,
  tag_id uuid not null references public.product_tags (id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (menu_item_id, tag_id)
);
create index menu_item_tags_tag_idx on public.menu_item_tags (tag_id);

-- A link is visible when both its menu item and its tag are (their own policies decide).
-- Store members tag their own items with live tags and remove tags from them.
alter table public.menu_item_tags enable row level security;
create policy menu_item_tags_select on public.menu_item_tags for select to anon, authenticated
  using (
    exists (select 1 from public.menu_items i where i.id = menu_item_id)
    and exists (select 1 from public.product_tags t where t.id = tag_id)
  );
create policy menu_item_tags_member_insert on public.menu_item_tags for insert to authenticated
  with check (
    exists (
      select 1 from public.menu_items i
      where i.id = menu_item_id and private.is_merchant_member(i.merchant_id)
    )
    and exists (
      select 1 from public.product_tags t
      where t.id = tag_id and t.is_visible and t.archived_at is null
    )
  );
create policy menu_item_tags_member_delete on public.menu_item_tags for delete to authenticated
  using (
    exists (
      select 1 from public.menu_items i
      where i.id = menu_item_id and private.is_merchant_member(i.merchant_id)
    )
  );
grant select on public.menu_item_tags to anon, authenticated;
grant insert, delete on public.menu_item_tags to authenticated;
comment on table public.menu_item_tags is 'Which product tags each menu item carries.';

alter table public.zones
  add column city text check (city is null or char_length(city) between 2 and 80),
  add column region text check (region is null or char_length(region) between 2 and 80),
  add column launches_on date;
comment on column public.zones.launches_on is
  'Planned launch day (Asia/Manila). An inactive zone with a future launch day is "coming soon".';

-- The launch zones (20261108100000_launch_zones.sql) get their city and region.
update public.zones set city = 'Makati City', region = 'Metro Manila' where slug = 'makati';
update public.zones set city = 'City of San Fernando', region = 'Pampanga'
  where slug = 'san-fernando-pampanga';
update public.zones set city = 'San Marcelino', region = 'Zambales'
  where slug = 'san-marcelino-zambales';
