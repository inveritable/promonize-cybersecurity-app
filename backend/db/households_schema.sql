-- Supabase schema for Promonize Family households (shared plan seats).
-- Run in Supabase Dashboard → SQL Editor after entitlements_schema.sql.
--
-- Model: a user with an active `family` entitlement owns a household and shares
-- a short invite code. Up to `max_seats` people (owner included) can be members.
-- Members inherit the owner's Family entitlement while it stays active.
--
-- Security: the tables have RLS enabled with NO policies, so clients cannot read
-- or write them directly. ALL access goes through the SECURITY DEFINER functions
-- below, which enforce ownership, seat limits, and entitlement checks.

create table if not exists public.households (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users (id) on delete cascade,
  invite_code text not null unique,
  max_seats int not null default 3 check (max_seats between 1 and 10),
  created_at timestamptz not null default now()
);

create table if not exists public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id),
  -- A user can belong to at most one household.
  unique (user_id)
);

alter table public.households enable row level security;
alter table public.household_members enable row level security;
-- No RLS policies on purpose: all access is mediated by the functions below.

-- Helper: is the owner's family entitlement currently active?
create or replace function public.has_active_family(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.entitlements e
    where e.user_id = p_user_id
      and e.plan = 'family'
      and e.status in ('active', 'trialing', 'past_due')
      and (e.current_period_ends_at is null or e.current_period_ends_at > now())
  );
$$;

-- Create (or fetch) the caller's household. Requires an active Family plan.
create or replace function public.ensure_household()
returns table (id uuid, invite_code text, max_seats int)
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  v_id uuid;
  v_code text;
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  if not public.has_active_family(uid) then
    raise exception 'family plan required';
  end if;

  select h.id into v_id from public.households h where h.owner_id = uid;

  if v_id is null then
    loop
      v_code := upper(substr(md5(random()::text), 1, 6));
      exit when not exists (select 1 from public.households where invite_code = v_code);
    end loop;

    insert into public.households (owner_id, invite_code)
    values (uid, v_code)
    returning households.id into v_id;

    insert into public.household_members (household_id, user_id, role)
    values (v_id, uid, 'owner')
    on conflict (user_id) do nothing;
  end if;

  return query
  select h.id, h.invite_code, h.max_seats from public.households h where h.id = v_id;
end;
$$;

-- Join an existing household by invite code. Enforces the seat limit.
create or replace function public.join_household(p_code text)
returns table (household_id uuid, role text)
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  v_id uuid;
  v_max int;
  v_count int;
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;

  select h.id, h.max_seats into v_id, v_max
  from public.households h
  where h.invite_code = upper(trim(p_code));

  if v_id is null then
    raise exception 'invalid invite code';
  end if;

  if exists (select 1 from public.household_members m where m.user_id = uid) then
    raise exception 'already in a household';
  end if;

  select count(*) into v_count from public.household_members m where m.household_id = v_id;
  if v_count >= v_max then
    raise exception 'household is full';
  end if;

  insert into public.household_members (household_id, user_id, role)
  values (v_id, uid, 'member');

  return query select v_id, 'member'::text;
end;
$$;

-- Leave the household the caller is a member of. Owners must cancel the plan instead.
create or replace function public.leave_household()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  if exists (select 1 from public.households h where h.owner_id = uid) then
    raise exception 'owner cannot leave; cancel the subscription instead';
  end if;
  delete from public.household_members m where m.user_id = uid;
end;
$$;

-- Owner removes a member from their household.
create or replace function public.remove_household_member(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  delete from public.household_members m
  using public.households h
  where m.household_id = h.id
    and h.owner_id = uid
    and m.user_id = p_user_id
    and m.role <> 'owner';
end;
$$;

-- Return the caller's household with its members. Invite code is only revealed
-- to the owner. Returns no rows if the caller isn't in a household.
create or replace function public.get_household()
returns table (
  household_id uuid,
  invite_code text,
  max_seats int,
  is_owner boolean,
  member_user_id uuid,
  member_email text,
  member_role text,
  member_joined_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  v_id uuid;
begin
  if uid is null then
    return;
  end if;

  select m.household_id into v_id from public.household_members m where m.user_id = uid;
  if v_id is null then
    return;
  end if;

  return query
  select
    h.id,
    case when h.owner_id = uid then h.invite_code else null end,
    h.max_seats,
    (h.owner_id = uid),
    m.user_id,
    u.email::text,
    m.role,
    m.joined_at
  from public.households h
  join public.household_members m on m.household_id = h.id
  join auth.users u on u.id = m.user_id
  where h.id = v_id
  order by (m.role = 'owner') desc, m.joined_at;
end;
$$;

-- The caller's *effective* entitlement: their own paid plan if any, otherwise a
-- Family plan inherited from the household owner, otherwise their raw row.
create or replace function public.get_effective_entitlement()
returns table (
  plan text,
  status text,
  current_period_ends_at timestamptz,
  premium_trial_ends_at timestamptz,
  is_household_member boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    return;
  end if;

  -- 1) Own active paid plan.
  return query
  select e.plan, e.status, e.current_period_ends_at, e.premium_trial_ends_at, false
  from public.entitlements e
  where e.user_id = uid
    and e.plan <> 'free'
    and e.status in ('active', 'trialing', 'past_due')
    and (e.current_period_ends_at is null or e.current_period_ends_at > now());
  if found then
    return;
  end if;

  -- 2) Family inherited from the household owner.
  return query
  select 'family'::text, owner_e.status, owner_e.current_period_ends_at, owner_e.premium_trial_ends_at, true
  from public.household_members m
  join public.households h on h.id = m.household_id
  join public.entitlements owner_e on owner_e.user_id = h.owner_id
  where m.user_id = uid
    and h.owner_id <> uid
    and owner_e.plan = 'family'
    and owner_e.status in ('active', 'trialing', 'past_due')
    and (owner_e.current_period_ends_at is null or owner_e.current_period_ends_at > now());
  if found then
    return;
  end if;

  -- 3) Fall back to the raw own row (free/expired) so callers always get a value.
  return query
  select e.plan, e.status, e.current_period_ends_at, e.premium_trial_ends_at, false
  from public.entitlements e
  where e.user_id = uid;
end;
$$;

grant execute on function public.ensure_household() to authenticated;
grant execute on function public.join_household(text) to authenticated;
grant execute on function public.leave_household() to authenticated;
grant execute on function public.remove_household_member(uuid) to authenticated;
grant execute on function public.get_household() to authenticated;
grant execute on function public.get_effective_entitlement() to authenticated;
