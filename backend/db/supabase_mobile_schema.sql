-- Supabase schema for Promonize mobile auth + scan history sync.
-- Run in Supabase Dashboard → SQL Editor after creating a project.

create table if not exists public.scan_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null default 'mobile',
  scan_type text not null check (scan_type in ('text', 'link')),
  input_text text not null,
  risk_score int not null check (risk_score between 0 and 100),
  risk_label text,
  verdict text not null,
  reasons jsonb not null default '[]'::jsonb,
  explanation text not null,
  recommended_action text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_scan_history_user_created
  on public.scan_history (user_id, created_at desc);

alter table public.scan_history enable row level security;

create policy "Users can read own scan history"
  on public.scan_history for select
  using (auth.uid() = user_id);

create policy "Users can insert own scan history"
  on public.scan_history for insert
  with check (auth.uid() = user_id);

create policy "Users can delete own scan history"
  on public.scan_history for delete
  using (auth.uid() = user_id);
