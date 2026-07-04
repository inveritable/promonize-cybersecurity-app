-- Supabase schema for Promonize paid entitlements (server source of truth).
-- Run in Supabase Dashboard → SQL Editor after creating a project.
--
-- IMPORTANT: this table is the authoritative record of what a user has paid for.
-- Clients may READ their own row, but they may NEVER write it. All writes must
-- come from trusted server code using the service-role key (e.g. a RevenueCat /
-- Stripe webhook handler). The mobile app treats AsyncStorage only as a cache of
-- the last-known server value.

create table if not exists public.entitlements (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'premium', 'family')),
  -- Premium+ add-on: in-app recovery / dispute guidance.
  incident_protection boolean not null default false,
  -- Optional free trial window.
  premium_trial_ends_at timestamptz,
  -- Lifecycle of the recurring subscription.
  status text not null default 'active'
    check (status in ('active', 'trialing', 'past_due', 'canceled', 'expired')),
  -- End of the currently paid-for period; null for lifetime/no subscription.
  current_period_ends_at timestamptz,
  -- Billing provider metadata (RevenueCat / Stripe / App Store / Play).
  provider text,
  provider_customer_id text,
  updated_at timestamptz not null default now()
);

alter table public.entitlements enable row level security;

-- Users may read ONLY their own entitlement.
create policy "Users can read own entitlement"
  on public.entitlements for select
  using (auth.uid() = user_id);

-- Intentionally NO insert/update/delete policies: only the service role
-- (which bypasses RLS) may mutate entitlements. This prevents a client from
-- granting itself premium by writing local state.

-- Keep updated_at fresh on every write.
create or replace function public.set_entitlements_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_entitlements_updated_at on public.entitlements;
create trigger trg_entitlements_updated_at
  before update on public.entitlements
  for each row execute function public.set_entitlements_updated_at();

-- Optional convenience: auto-create a free-tier row when a user signs up so the
-- client always has a row to read. Safe to omit if you prefer lazy creation.
create or replace function public.handle_new_user_entitlement()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.entitlements (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists trg_new_user_entitlement on auth.users;
create trigger trg_new_user_entitlement
  after insert on auth.users
  for each row execute function public.handle_new_user_entitlement();
