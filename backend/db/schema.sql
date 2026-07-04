-- Postgres reference schema for Promonize v1

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists scan_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id) on delete set null,
  source text not null default 'manual',
  scan_type text not null,
  input_text text not null,
  normalized_input text,
  risk_score int not null check (risk_score between 0 and 100),
  risk_label text not null,
  verdict text not null,
  reasons jsonb not null default '[]'::jsonb,
  explanation text not null,
  recommended_action text not null,
  model_name text,
  latency_ms int,
  created_at timestamptz not null default now()
);

create index if not exists idx_scan_history_user_created on scan_history(user_id, created_at desc);
create index if not exists idx_scan_history_type on scan_history(scan_type);

create table if not exists phishing_domains (
  id bigserial primary key,
  domain text not null unique,
  source text not null,
  confidence int not null check (confidence between 0 and 100),
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  is_active boolean not null default true
);

create table if not exists reported_numbers (
  id bigserial primary key,
  phone_e164 text not null unique,
  report_count int not null default 1,
  severity text not null default 'suspicious',
  last_reported_at timestamptz not null default now()
);

create table if not exists scam_patterns (
  id bigserial primary key,
  pattern_key text not null unique,
  category text not null,
  pattern_text text not null,
  weight int not null default 10,
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists user_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id) on delete set null,
  scan_id uuid references scan_history(id) on delete set null,
  report_type text not null,
  notes text,
  created_at timestamptz not null default now()
);
