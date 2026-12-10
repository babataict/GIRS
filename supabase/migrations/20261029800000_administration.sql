-- Phase 9: administration
-- SRS: FR-ADM-01 to 06, SR-07, SR-16. Rules 1, 4, 5, 6.
-- Admin writes go through the `admin-users` / `admin-security` Edge Functions (system admin with MFA), which call the
-- service-role functions below as the acting admin.

-- ---------------------------------------------------------------------------
-- Staff accounts: lifecycle and second-approver role changes [FR-ADM-01, FR-ADM-02]
-- ---------------------------------------------------------------------------

alter table public.profiles drop constraint profiles_status_check;
alter table public.profiles add constraint profiles_status_check check (status in ('pending', 'active', 'suspended', 'deactivated'));

create table public.role_change_requests (
  id uuid primary key default gen_random_uuid(),
  target_user uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('grant', 'reactivate')),          -- grant: new staff or a role / LGA change
  requested_role public.app_role,
  requested_lgas text[] not null default '{}',
  previous_role public.app_role,
  previous_lgas text[],
  requested_by uuid not null references auth.users (id),
  reason text check (char_length(reason) <= 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  decided_by uuid references auth.users (id),
  decided_at timestamptz,
  decision_note text check (char_length(decision_note) <= 500),
  created_at timestamptz not null default now(),
  -- Four eyes: the person who asked can never be the person who approves.
  check (decided_by is null or decided_by <> requested_by),
  check ((decided_by is null) = (decided_at is null)),
  check (kind <> 'grant' or requested_role in ('tax_officer', 'supervisor', 'dpo', 'system_admin'))
);
create unique index role_change_one_pending on public.role_change_requests (target_user) where status = 'pending';
alter table public.role_change_requests enable row level security;
revoke all on public.role_change_requests from anon, authenticated;
grant select on public.role_change_requests to authenticated;
create policy role_change_requests_select_admin on public.role_change_requests for select to authenticated using (public.is_system_admin());
create trigger audit_role_change_requests after insert or update or delete on public.role_change_requests
  for each row execute function public.audit_row_change('id');

create function public.is_active_admin(p_user uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles ur join public.profiles p on p.id = ur.user_id
                  where ur.user_id = p_user and ur.role = 'system_admin' and p.status = 'active')
$$;

create function public.admin_request(p_actor uuid, p_target uuid, p_kind text, p_role public.app_role, p_lgas text[], p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  rid uuid;
  cur_role public.app_role;
  cur_lgas text[];
begin
  perform set_config('app.actor_id', p_actor::text, true);
  if not public.is_active_admin(p_actor) then raise exception 'not_admin'; end if;
  if p_actor = p_target then raise exception 'self_change'; end if;
  -- Only staff accounts (or accounts being set up as staff) are managed here; taxpayer accounts are out of reach.
  select role into cur_role from public.user_roles where user_id = p_target;
  if cur_role in ('taxpayer', 'business_agent')
     and exists (select 1 from public.taxpayers t where t.user_id = p_target) then raise exception 'not_staff'; end if;
  if p_lgas is not null and exists (select 1 from unnest(p_lgas) l where l not in (select name from public.lgas)) then raise exception 'invalid_lga'; end if;
  select coalesce(array_agg(lga order by lga), '{}') into cur_lgas from public.staff_assignments where user_id = p_target;
  insert into public.role_change_requests (target_user, kind, requested_role, requested_lgas, previous_role, previous_lgas, requested_by, reason)
  values (p_target, p_kind, p_role, coalesce(p_lgas, '{}'), cur_role, cur_lgas, p_actor, p_reason)
  returning id into rid;
  return rid;
end;
$$;

-- Applies an approved request. Returns the target user so the Edge Function can lift the sign-in ban.
create function public.admin_decide(p_actor uuid, p_request uuid, p_approve boolean, p_note text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare r public.role_change_requests;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  if not public.is_active_admin(p_actor) then raise exception 'not_admin'; end if;
  select * into r from public.role_change_requests where id = p_request for update;
  if not found then raise exception 'not_found'; end if;
  if r.status <> 'pending' then raise exception 'invalid_state'; end if;
  if r.requested_by = p_actor then raise exception 'self_approval'; end if;
  if r.target_user = p_actor then raise exception 'self_change'; end if;

  if not p_approve then
    update public.role_change_requests set status = 'rejected', decided_by = p_actor, decided_at = now(), decision_note = p_note where id = r.id;
    return r.target_user;
  end if;

  if r.kind = 'grant' then
    insert into public.user_roles (user_id, role) values (r.target_user, r.requested_role)
      on conflict (user_id) do update set role = excluded.role;
    delete from public.staff_assignments where user_id = r.target_user;
    insert into public.staff_assignments (user_id, lga) select r.target_user, l from unnest(r.requested_lgas) l;
    update public.profiles set status = 'active', updated_at = now() where id = r.target_user and status = 'pending';
  else
    update public.profiles set status = 'active', updated_at = now() where id = r.target_user and status in ('suspended', 'deactivated');
  end if;
  update public.role_change_requests set status = 'approved', decided_by = p_actor, decided_at = now(), decision_note = p_note where id = r.id;
  return r.target_user;
end;
$$;

-- Removing access needs only one admin (it is the safe direction), but never the last active admin, and never oneself.
create function public.admin_set_status(p_actor uuid, p_target uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.app_role;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  if not public.is_active_admin(p_actor) then raise exception 'not_admin'; end if;
  if p_actor = p_target then raise exception 'self_change'; end if;
  if p_status not in ('suspended', 'deactivated') then raise exception 'invalid_status'; end if;
  select ur.role into v_role from public.user_roles ur where ur.user_id = p_target;
  if v_role is null or v_role in ('taxpayer', 'business_agent') then raise exception 'not_staff'; end if;
  if v_role = 'system_admin' and (select count(*) from public.user_roles ur join public.profiles p on p.id = ur.user_id
                                  where ur.role = 'system_admin' and p.status = 'active' and ur.user_id <> p_target) = 0 then
    raise exception 'last_admin';
  end if;
  update public.profiles set status = p_status, updated_at = now() where id = p_target;
  update public.role_change_requests set status = 'cancelled' where target_user = p_target and status = 'pending';
end;
$$;

create function public.admin_cancel_request(p_actor uuid, p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('app.actor_id', p_actor::text, true);
  if not public.is_active_admin(p_actor) then raise exception 'not_admin'; end if;
  update public.role_change_requests set status = 'cancelled' where id = p_request and status = 'pending' and requested_by = p_actor;
  if not found then raise exception 'not_found'; end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Security settings [FR-ADM-04, SR-11]
-- ---------------------------------------------------------------------------

create table public.security_settings (
  key text primary key,
  value integer not null,
  min_value integer not null,
  max_value integer not null,
  description text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id),
  check (value between min_value and max_value)
);
insert into public.security_settings (key, value, min_value, max_value, description) values
  ('staff_idle_minutes', 15, 5, 60, 'Staff sessions end after this many minutes without activity'),
  ('taxpayer_idle_minutes', 30, 5, 120, 'Taxpayer sessions end after this many minutes without activity');
alter table public.security_settings enable row level security;
revoke all on public.security_settings from anon, authenticated;
grant select on public.security_settings to authenticated;
-- Every signed-in user reads the timeouts (the browser enforces idle sign-out); only admins change them.
create policy security_settings_read on public.security_settings for select to authenticated using (true);
create trigger audit_security_settings after insert or update or delete on public.security_settings
  for each row execute function public.audit_row_change('key');

create function public.admin_save_security_setting(p_actor uuid, p_key text, p_value integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('app.actor_id', p_actor::text, true);
  if not public.is_active_admin(p_actor) then raise exception 'not_admin'; end if;
  update public.security_settings set value = p_value, updated_at = now(), updated_by = p_actor where key = p_key;
  if not found then raise exception 'not_found'; end if;
end;
$$;

-- Staff MFA overview for the security screen (counts only).
create function public.staff_mfa_summary()
returns table (role text, total integer, with_mfa integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.is_system_admin() or public.is_dpo()) then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
    select ur.role::text, count(*)::integer,
           count(*) filter (where exists (select 1 from auth.mfa_factors f where f.user_id = ur.user_id and f.status = 'verified'))::integer
      from public.user_roles ur where ur.role in ('tax_officer', 'supervisor', 'dpo', 'system_admin')
     group by ur.role order by ur.role;
end;
$$;
revoke all on function public.staff_mfa_summary() from public, anon;
grant execute on function public.staff_mfa_summary() to authenticated;

-- ---------------------------------------------------------------------------
-- Audit log: admins see it only through a redacting search [FR-ADM-05, FR-ADM-06, SR-07]
-- ---------------------------------------------------------------------------

-- New audit rows no longer carry names or TINs of taxpayers (record ids identify the row).
create or replace function public.audit_strip_pii(j jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case when j is null then null
    else (select coalesce(jsonb_object_agg(key, value), '{}'::jsonb)
            from jsonb_each(j)
           where key !~ '(_enc|_bidx|_hint)$'
             and key not in ('details', 'notes', 'reason', 'remarks', 'decision_note', 'resolution_note', 'review_note',
                             'refusal_reason', 'response_note', 'restriction_reason', 'display_name', 'business_name', 'tin',
                             'full_name', 'extension_reason')) end
$$;

-- Older rows may still hold such keys, and the chain forbids rewriting them, so reads for admins are redacted.
create function public.audit_redact(j jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case when j is null then null
    else (select coalesce(jsonb_object_agg(key, case when key in ('display_name', 'business_name', 'tin', 'full_name', 'title', 'body', 'purpose', 'case_ref')
                                                     then to_jsonb('[redacted]'::text) else value end), '{}'::jsonb)
            from jsonb_each(j)) end
$$;

-- Direct reads of the audit log are now for the DPO only.
drop policy audit_log_select_oversight on public.audit_log;
create policy audit_log_select_dpo on public.audit_log for select to authenticated using (public.is_dpo());

create function public.audit_search(
  p_table text default null, p_action text default null, p_actor_role text default null,
  p_from timestamptz default null, p_to timestamptz default null, p_record text default null,
  p_limit integer default 50, p_before bigint default null
)
returns table (seq bigint, at timestamptz, actor_id uuid, actor_role text, action text, table_name text, record_id text,
               changed_columns text[], old_data jsonb, new_data jsonb, row_hash text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.is_system_admin() or public.is_dpo()) then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
    select a.seq, a.at, a.actor_id, a.actor_role, a.action, a.table_name, a.record_id, a.changed_columns,
           case when public.is_dpo() then a.old_data else public.audit_redact(a.old_data) end,
           case when public.is_dpo() then a.new_data else public.audit_redact(a.new_data) end,
           a.row_hash
      from public.audit_log a
     where (p_table is null or a.table_name = p_table)
       and (p_action is null or a.action = p_action)
       and (p_actor_role is null or a.actor_role = p_actor_role)
       and (p_from is null or a.at >= p_from)
       and (p_to is null or a.at < p_to)
       and (p_record is null or a.record_id = p_record)
       and (p_before is null or a.seq < p_before)
     order by a.seq desc
     limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;
revoke all on function public.audit_search(text, text, text, timestamptz, timestamptz, text, integer, bigint) from public, anon;
grant execute on function public.audit_search(text, text, text, timestamptz, timestamptz, text, integer, bigint) to authenticated;

revoke all on function public.is_active_admin(uuid), public.admin_request(uuid, uuid, text, public.app_role, text[], text),
  public.admin_decide(uuid, uuid, boolean, text), public.admin_set_status(uuid, uuid, text), public.admin_cancel_request(uuid, uuid),
  public.admin_save_security_setting(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.admin_request(uuid, uuid, text, public.app_role, text[], text),
  public.admin_decide(uuid, uuid, boolean, text), public.admin_set_status(uuid, uuid, text), public.admin_cancel_request(uuid, uuid),
  public.admin_save_security_setting(uuid, text, integer) to service_role;
