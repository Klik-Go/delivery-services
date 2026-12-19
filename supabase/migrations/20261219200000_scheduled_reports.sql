-- Phase 14.2e — admin console Reports: run a report now, or have it made on a schedule.
--
-- 1. report_schedules: a named report (one of six kinds) made daily, weekly or monthly at an hour
--    in Manila time, for every area or one area, in CSV, Excel or PDF, for chosen console users.
--    Paused schedules skip their runs; stopped schedules are kept (with their runs) and can be
--    restored, so nothing is deleted. The background job claims due schedules through
--    next_run_at.
-- 2. report_runs: every file made, by a schedule or by someone pressing "Run now": which report,
--    which days it covers, how it went, and where the file is. Files live in the private
--    "reports" bucket and are only ever read by the server for a person who may download them.
--
-- Reports is an admin module (coordinators hold no reports.* permission), so admins read both
-- tables and only the server writes them.

create type public.report_kind as enum (
  'sales_summary', 'rider_performance', 'merchant_performance', 'promo_performance',
  'area_demand', 'payout_statement'
);
create type public.report_format as enum ('csv', 'xlsx', 'pdf');
create type public.report_frequency as enum ('daily', 'weekly', 'monthly');
create type public.report_run_status as enum ('running', 'delivered', 'failed');

create table public.report_schedules (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  kind public.report_kind not null,
  format public.report_format not null,
  frequency public.report_frequency not null,
  -- ISO weekday (1 = Monday) for weekly reports; day of the month (1–28) for monthly ones.
  weekday smallint check (weekday between 1 and 7),
  month_day smallint check (month_day between 1 and 28),
  -- Hour of the day in Asia/Manila.
  hour smallint not null check (hour between 0 and 23),
  -- Null: every area.
  zone_id uuid references public.zones (id) on delete restrict,
  -- Console users who get the report (profile ids; checked by the service when saved).
  recipients uuid[] not null
    check (cardinality(recipients) between 1 and 20 and array_position(recipients, null) is null),
  next_run_at timestamptz not null,
  paused_at timestamptz,
  stopped_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint report_schedules_weekday check ((frequency = 'weekly') = (weekday is not null)),
  constraint report_schedules_month_day check ((frequency = 'monthly') = (month_day is not null))
);
create unique index report_schedules_name_key on public.report_schedules (lower(btrim(name)))
  where stopped_at is null;
-- The background job looks for schedules that are due.
create index report_schedules_due_idx on public.report_schedules (next_run_at)
  where paused_at is null and stopped_at is null;
create trigger report_schedules_updated_at before update on public.report_schedules
  for each row execute function private.set_updated_at();

alter table public.report_schedules enable row level security;
create policy report_schedules_select_admin on public.report_schedules for select to authenticated
  using (private.is_admin());
grant select on public.report_schedules to authenticated;
comment on table public.report_schedules is
  'Scheduled reports for the admin console: kind, format, frequency, area and recipients; stopped, never deleted.';

create table public.report_runs (
  id uuid primary key default gen_random_uuid(),
  -- Null for "Run now".
  schedule_id uuid references public.report_schedules (id) on delete set null,
  kind public.report_kind not null,
  format public.report_format not null,
  zone_id uuid references public.zones (id) on delete set null,
  -- The Manila days the report covers (inclusive).
  period_start date not null,
  period_end date not null,
  status public.report_run_status not null default 'running',
  row_count integer check (row_count >= 0),
  -- Object path in the private "reports" bucket; cleared when the file is purged.
  file_path text check (char_length(file_path) <= 300),
  byte_size integer check (byte_size >= 0),
  -- A short code (never personal data) when the run failed.
  error text check (char_length(error) <= 120),
  recipient_count integer not null default 0 check (recipient_count >= 0),
  -- Who pressed "Run now"; null for a scheduled run.
  requested_by uuid references public.profiles (id) on delete set null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  constraint report_runs_period check (period_end >= period_start),
  constraint report_runs_finished check ((status = 'running') = (finished_at is null))
);
create index report_runs_schedule_idx on public.report_runs (schedule_id, started_at desc);
create index report_runs_started_idx on public.report_runs (started_at desc);

alter table public.report_runs enable row level security;
create policy report_runs_select_admin on public.report_runs for select to authenticated
  using (private.is_admin());
grant select on public.report_runs to authenticated;
comment on table public.report_runs is
  'Every report file made (scheduled or Run now): period, status and the private file it produced.';

-- Report files: private, written and read by the server only (downloads stream through the BFF,
-- which checks the person's permission and records the download). 10 MB is far above any report
-- the pilot can produce.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('reports', 'reports', false, 10485760, array[
  'text/csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/pdf'
])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
