-- Daily assistant chat quota (server-side only; clients never write this table).
-- Run in Supabase Dashboard → SQL Editor after entitlements_schema.sql.

create table if not exists public.assistant_usage_daily (
  user_id uuid not null references auth.users (id) on delete cascade,
  usage_date date not null default ((now() at time zone 'utc')::date),
  message_count integer not null default 0 check (message_count >= 0),
  primary key (user_id, usage_date)
);

create index if not exists idx_assistant_usage_daily_date
  on public.assistant_usage_daily (usage_date);

alter table public.assistant_usage_daily enable row level security;

-- No client policies: only the backend service role may read/write.
