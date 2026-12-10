-- Admin console simplification (project owner's decision, 2026-11-03)
-- SRS: FR-ADM-01, FR-ADM-02 (second approver dropped), FR-ADM-06. Rules 1, 5.
-- A single system admin now creates staff, changes roles/LGAs and restores access directly. Each change is still
-- recorded in role_change_requests (as an applied entry) and in the hash-chained audit log, attributed to the admin.

alter table public.role_change_requests drop constraint if exists role_change_requests_check;

-- Grant a staff role and LGAs, or restore a suspended/deactivated account, in one step.
create function public.admin_apply(p_actor uuid, p_target uuid, p_kind text, p_role public.app_role, p_lgas text[], p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  cur_role public.app_role;
  cur_lgas text[];
begin
  perform set_config('app.actor_id', p_actor::text, true);
  if not public.is_active_admin(p_actor) then raise exception 'not_admin'; end if;
  if p_actor = p_target then raise exception 'self_change'; end if;
  select role into cur_role from public.user_roles where user_id = p_target;
  if cur_role in ('taxpayer', 'business_agent')
     and exists (select 1 from public.taxpayers t where t.user_id = p_target) then raise exception 'not_staff'; end if;
  if p_kind not in ('grant', 'reactivate') then raise exception 'invalid_kind'; end if;
  if p_lgas is not null and exists (select 1 from unnest(p_lgas) l where l not in (select name from public.lgas)) then raise exception 'invalid_lga'; end if;
  select coalesce(array_agg(lga order by lga), '{}') into cur_lgas from public.staff_assignments where user_id = p_target;

  if p_kind = 'grant' then
    insert into public.user_roles (user_id, role) values (p_target, p_role)
      on conflict (user_id) do update set role = excluded.role;
    delete from public.staff_assignments where user_id = p_target;
    insert into public.staff_assignments (user_id, lga) select p_target, l from unnest(coalesce(p_lgas, '{}')) l;
    update public.profiles set status = 'active', updated_at = now() where id = p_target and status = 'pending';
  else
    if not exists (select 1 from public.profiles where id = p_target and status in ('suspended', 'deactivated')) then raise exception 'invalid_state'; end if;
    update public.profiles set status = 'active', updated_at = now() where id = p_target;
  end if;

  -- Any request left pending from the two-approver period is closed.
  update public.role_change_requests set status = 'cancelled' where target_user = p_target and status = 'pending';
  insert into public.role_change_requests (target_user, kind, requested_role, requested_lgas, previous_role, previous_lgas, requested_by, reason, status, decided_by, decided_at)
  values (p_target, p_kind, case when p_kind = 'grant' then p_role end, coalesce(p_lgas, '{}'), cur_role, cur_lgas, p_actor, p_reason, 'approved', p_actor, now());
end;
$$;
revoke all on function public.admin_apply(uuid, uuid, text, public.app_role, text[], text) from public, anon, authenticated;
grant execute on function public.admin_apply(uuid, uuid, text, public.app_role, text[], text) to service_role;

-- Platform figures for the admin overview: counts and totals only, never a taxpayer's details [FR-ADM-06].
create function public.admin_platform_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_system_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return jsonb_build_object(
    'generatedAt', now(),
    'usersByRole', coalesce((select jsonb_object_agg(role, n) from (select role::text, count(*) n from public.user_roles group by 1) x), '{}'::jsonb),
    'staffByStatus', coalesce((select jsonb_object_agg(status, n) from (
        select p.status, count(*) n from public.profiles p join public.user_roles ur on ur.user_id = p.id
         where ur.role in ('tax_officer', 'supervisor', 'dpo', 'system_admin') group by 1) x), '{}'::jsonb),
    'staffWithMfa', (select count(distinct ur.user_id) from public.user_roles ur join auth.mfa_factors f on f.user_id = ur.user_id and f.status = 'verified'
                      where ur.role in ('tax_officer', 'supervisor', 'dpo', 'system_admin')),
    'signInsLast7Days', (select count(*) from auth.users where last_sign_in_at > now() - interval '7 days'),
    'taxpayers', jsonb_build_object(
      'total', (select count(*) from public.taxpayers),
      'active', (select count(*) from public.taxpayers where status = 'active'),
      'individuals', (select count(*) from public.taxpayers where taxpayer_type = 'individual'),
      'businesses', (select count(*) from public.taxpayers where taxpayer_type = 'business'),
      'newLast30Days', (select count(*) from public.taxpayers where created_at > now() - interval '30 days')),
    'returns', jsonb_build_object(
      'submitted', (select count(*) from public.returns where status <> 'draft'),
      'awaitingReview', (select count(*) from public.returns where status in ('submitted', 'in_review'))),
    'assessments', jsonb_build_object(
      'issued', (select count(*) from public.assessments where status in ('assessed', 'disputed', 'settled')),
      'awaitingApproval', (select count(*) from public.assessments where status = 'awaiting_approval'),
      'outstandingKobo', (select coalesce(sum(amount_kobo), 0) from public.assessments where status in ('assessed', 'disputed'))),
    'payments', jsonb_build_object(
      'count', (select count(*) from public.payments where status = 'paid'),
      'collectedKobo', (select coalesce(sum(amount_kobo), 0) from public.payments where status = 'paid' and not needs_refund),
      'needsRefund', (select count(*) from public.payments where needs_refund)),
    'tccsIssued', (select count(*) from public.tccs where status = 'issued'),
    'privacy', jsonb_build_object(
      'openRequests', (select count(*) from public.dsr_requests where status in ('pending', 'in_review')),
      'openBreaches', (select count(*) from public.breaches where status in ('investigating', 'contained')),
      'openAlerts', (select count(*) from public.security_alerts where acknowledged_at is null)),
    'auditEntries', (select count(*) from public.audit_log),
    'emailOutbox', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from public.notification_outbox group by 1) x), '{}'::jsonb)
  );
end;
$$;
revoke all on function public.admin_platform_stats() from public, anon;
grant execute on function public.admin_platform_stats() to authenticated;
