-- Phase 1: authentication and roles
-- SRS: FR-AUTH-01 to 06, SR-05, SR-06, SR-10, SR-11
-- Rule 1: every table has RLS enabled and explicit policies in this migration (deny by default).

create type public.app_role as enum (
  'taxpayer', 'business_agent', 'tax_officer', 'supervisor', 'dpo', 'system_admin'
);

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- Non-sensitive account data only. PII (NIN, phone, address, ...) arrives in Phase 2
-- as field-encrypted columns on `taxpayers`.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  status text not null default 'active' check (status in ('active', 'suspended', 'deactivated')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One role per account. Written only by the service role (admin API) or the signup trigger.
create table public.user_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role public.app_role not null,
  created_at timestamptz not null default now()
);

-- LGA scope for staff. A staff member can be assigned several LGAs.
create table public.staff_assignments (
  user_id uuid not null references auth.users (id) on delete cascade,
  lga text not null check (lga in (
    'Akko', 'Balanga', 'Billiri', 'Dukku', 'Funakaye', 'Gombe',
    'Kaltungo', 'Kwami', 'Nafada', 'Shongom', 'Yamaltu/Deba'
  )),
  created_at timestamptz not null default now(),
  primary key (user_id, lga)
);

-- Failed-login counter for account lockout (SR-10). Keyed by a hash of the identifier so no
-- email address is stored here. Only the service role (the login API) touches this table.
create table public.auth_attempts (
  identifier_hash text primary key,
  failed_count integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.staff_assignments enable row level security;
alter table public.auth_attempts enable row level security;

revoke all on public.profiles, public.user_roles, public.staff_assignments, public.auth_attempts
  from anon, authenticated;

-- profiles: read own row; update only full_name on own row.
grant select on public.profiles to authenticated;
grant update (full_name) on public.profiles to authenticated;

create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- user_roles / staff_assignments: read own rows only. No client writes at all.
grant select on public.user_roles to authenticated;
grant select on public.staff_assignments to authenticated;

create policy user_roles_select_own on public.user_roles
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy staff_assignments_select_own on public.staff_assignments
  for select to authenticated
  using (user_id = (select auth.uid()));

-- The access-token hook runs as supabase_auth_admin and must read these tables.
grant usage on schema public to supabase_auth_admin;
grant select on public.user_roles, public.staff_assignments, public.profiles to supabase_auth_admin;

create policy user_roles_auth_admin on public.user_roles
  for select to supabase_auth_admin using (true);
create policy staff_assignments_auth_admin on public.staff_assignments
  for select to supabase_auth_admin using (true);
create policy profiles_auth_admin on public.profiles
  for select to supabase_auth_admin using (true);

-- auth_attempts: no policies and no grants = unreachable except via the service role.

-- ---------------------------------------------------------------------------
-- New accounts: profile + default taxpayer role. Staff roles are never self-assigned.
-- ---------------------------------------------------------------------------

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, nullif(left(new.raw_user_meta_data ->> 'full_name', 120), ''));

  insert into public.user_roles (user_id, role)
  values (new.id, 'taxpayer');

  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Custom access token hook: adds `app_role` and `lga_ids` to the JWT.
-- (The reserved `role` claim must stay `authenticated` for PostgREST, so the app role
--  lives in `app_role`.) Inactive accounts cannot obtain a token.
-- Enable in the dashboard: Authentication > Hooks > Custom Access Token.
-- ---------------------------------------------------------------------------

create function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
as $$
declare
  uid uuid := (event ->> 'user_id')::uuid;
  claims jsonb := event -> 'claims';
  account_status text;
  account_role public.app_role;
  lgas text[];
begin
  select status into account_status from public.profiles where id = uid;
  if account_status is distinct from 'active' then
    return jsonb_build_object(
      'error', jsonb_build_object('http_code', 403, 'message', 'Account is not active')
    );
  end if;

  select role into account_role from public.user_roles where user_id = uid;
  select coalesce(array_agg(lga order by lga), '{}') into lgas
    from public.staff_assignments where user_id = uid;

  claims := jsonb_set(claims, '{app_role}', coalesce(to_jsonb(account_role::text), 'null'::jsonb));
  claims := jsonb_set(claims, '{lga_ids}', to_jsonb(lgas));

  return jsonb_set(event, '{claims}', claims);
end;
$$;

grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;
revoke execute on function public.custom_access_token_hook(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Helpers for later RLS policies. They read the signed JWT, never client input.
-- ---------------------------------------------------------------------------

create function public.current_app_role()
returns public.app_role
language sql
stable
set search_path = ''
as $$
  select nullif(auth.jwt() ->> 'app_role', '')::public.app_role
$$;

-- True only after a TOTP challenge (SR-05: staff must pass MFA).
create function public.has_aal2()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;

create function public.has_lga_scope(target_lga text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select target_lga in (select jsonb_array_elements_text(coalesce(auth.jwt() -> 'lga_ids', '[]'::jsonb)))
$$;
