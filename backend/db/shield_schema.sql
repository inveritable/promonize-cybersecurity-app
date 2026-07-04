create extension if not exists pgcrypto;

create table if not exists public.shield_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  event_type text not null,
  payload jsonb not null default '{}'::jsonb,
  risk_score integer not null default 0,
  severity text not null default 'safe',
  summary text,
  source text not null default 'mobile_shield',
  created_at timestamptz not null default now()
);

create table if not exists public.user_protection_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  sms_enabled boolean not null default false,
  call_enabled boolean not null default false,
  url_guard_enabled boolean not null default true,
  device_scan_enabled boolean not null default true,
  last_device_scan_at timestamptz,
  status text not null default 'active',
  updated_at timestamptz not null default now()
);

create table if not exists public.device_security_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  security_score integer not null,
  findings jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists shield_events_user_created_idx on public.shield_events (user_id, created_at desc);
create index if not exists shield_events_type_created_idx on public.shield_events (event_type, created_at desc);
create index if not exists device_reports_user_created_idx on public.device_security_reports (user_id, created_at desc);

alter table public.shield_events enable row level security;
alter table public.user_protection_state enable row level security;
alter table public.device_security_reports enable row level security;

drop policy if exists shield_events_select_own on public.shield_events;
drop policy if exists shield_events_insert_own on public.shield_events;
drop policy if exists shield_events_update_own on public.shield_events;
drop policy if exists shield_events_delete_own on public.shield_events;

create policy shield_events_select_own on public.shield_events
  for select using (auth.uid() = user_id);
create policy shield_events_insert_own on public.shield_events
  for insert with check (auth.uid() = user_id);
create policy shield_events_update_own on public.shield_events
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy shield_events_delete_own on public.shield_events
  for delete using (auth.uid() = user_id);

drop policy if exists protection_state_select_own on public.user_protection_state;
drop policy if exists protection_state_insert_own on public.user_protection_state;
drop policy if exists protection_state_update_own on public.user_protection_state;

create policy protection_state_select_own on public.user_protection_state
  for select using (auth.uid() = user_id);
create policy protection_state_insert_own on public.user_protection_state
  for insert with check (auth.uid() = user_id);
create policy protection_state_update_own on public.user_protection_state
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists device_reports_select_own on public.device_security_reports;
drop policy if exists device_reports_insert_own on public.device_security_reports;
drop policy if exists device_reports_delete_own on public.device_security_reports;

create policy device_reports_select_own on public.device_security_reports
  for select using (auth.uid() = user_id);
create policy device_reports_insert_own on public.device_security_reports
  for insert with check (auth.uid() = user_id);
create policy device_reports_delete_own on public.device_security_reports
  for delete using (auth.uid() = user_id);
