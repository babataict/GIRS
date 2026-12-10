-- Phase 5: staff processing, assessments and objections
-- SRS: FR-STAFF-01 to 05, FR-ASMT-01 to 05, PR-13, SR-07, UC-04, UC-09. Rules 1, 4, 5, 6, 7, 8.
-- Every write goes through a service-role-only function called by an Edge Function; clients only read.

-- ---------------------------------------------------------------------------
-- Settings an administrator can change. First use: the supervisor-approval threshold.
-- ---------------------------------------------------------------------------

create table public.app_settings (
  key text primary key,
  value_kobo bigint check (value_kobo >= 0),
  is_template boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);
alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, authenticated;
grant select on public.app_settings to authenticated;
create policy app_settings_select_staff on public.app_settings for select to authenticated
  using (public.current_app_role() in ('tax_officer', 'supervisor', 'system_admin') and public.has_aal2());

-- TEMPLATE default (NGN 500,000). An administrator replaces it from the Tax rules screen.
insert into public.app_settings (key, value_kobo, is_template)
values ('assessment_approval_threshold_kobo', 50000000, true);

create trigger audit_app_settings after insert or update or delete on public.app_settings
  for each row execute function public.audit_row_change('key');

create function public.admin_save_setting(p_actor uuid, p_key text, p_value_kobo bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('app.actor_id', p_actor::text, true);
  update public.app_settings
     set value_kobo = p_value_kobo, is_template = false, updated_at = now(), updated_by = p_actor
   where key = p_key;
  if not found then raise exception 'setting_not_found'; end if;
end;
$$;
revoke all on function public.admin_save_setting(uuid, text, bigint) from public, anon, authenticated;
grant execute on function public.admin_save_setting(uuid, text, bigint) to service_role;

-- ---------------------------------------------------------------------------
-- Scope: LGA assignment OR a case assigned to the officer [FR-STAFF-01, SR-06]
-- ---------------------------------------------------------------------------

-- Used by Edge Functions (service role), which have no JWT of the staff member.
create function public.staff_in_scope(p_user uuid, p_taxpayer uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.user_roles ur where ur.user_id = p_user and ur.role in ('tax_officer', 'supervisor'))
     and (
       exists (select 1 from public.taxpayers t join public.staff_assignments sa on sa.lga = t.lga and sa.user_id = p_user where t.id = p_taxpayer)
       or exists (select 1 from public.returns r where r.taxpayer_id = p_taxpayer and r.assigned_officer = p_user)
     )
$$;
revoke all on function public.staff_in_scope(uuid, uuid) from public, anon, authenticated;
grant execute on function public.staff_in_scope(uuid, uuid) to service_role;

-- Same rule for RLS, from the caller's JWT.
create or replace function public.staff_can_see_taxpayer(tid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.current_app_role() in ('tax_officer', 'supervisor')
     and public.has_aal2()
     and (
       exists (select 1 from public.taxpayers t where t.id = tid and public.has_lga_scope(t.lga))
       or exists (select 1 from public.returns r where r.taxpayer_id = tid and r.assigned_officer = (select auth.uid()))
     )
$$;

-- ---------------------------------------------------------------------------
-- Free text must stay out of the audit payload (Rule 6)
-- ---------------------------------------------------------------------------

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
             and key not in ('details', 'notes', 'reason', 'remarks', 'decision_note', 'resolution_note', 'review_note')) end
$$;

-- ---------------------------------------------------------------------------
-- Returns and assessments
-- ---------------------------------------------------------------------------

alter table public.returns add column review_note text check (char_length(review_note) <= 500);

alter table public.assessments
  drop constraint assessments_status_check,
  add constraint assessments_status_check
    check (status in ('pending', 'awaiting_approval', 'assessed', 'declined', 'disputed', 'settled')),
  add column proposed_by uuid references auth.users (id),
  add column remarks text check (char_length(remarks) <= 1000),
  add column decision_note text check (char_length(decision_note) <= 500),
  add column issued_at timestamptz,
  add constraint assessments_approver_not_proposer check (approved_by is null or approved_by <> proposed_by);

-- One live assessment per return (a declined one can be redone).
create unique index assessments_one_live_per_return on public.assessments (return_id)
  where return_id is not null and status <> 'declined';

create sequence public.assessment_ref_seq start 10001;
create sequence public.objection_ref_seq start 1001;

-- Taxpayers never see an assessment that is still waiting for, or was refused, approval.
drop policy assessments_select_own on public.assessments;
create policy assessments_select_own on public.assessments for select to authenticated
  using (taxpayer_id in (select public.my_taxpayer_ids()) and status not in ('awaiting_approval', 'declined'));

-- ---------------------------------------------------------------------------
-- Objections [FR-ASMT-05, UC-09]
-- ---------------------------------------------------------------------------

create table public.objections (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  assessment_id uuid not null references public.assessments (id),
  taxpayer_id uuid not null references public.taxpayers (id),
  reason text not null check (char_length(reason) between 10 and 2000),
  status text not null default 'open' check (status in ('open', 'escalated', 'maintained', 'revised')),
  raised_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  escalated_by uuid references auth.users (id),
  previous_amount_kobo bigint,
  new_amount_kobo bigint check (new_amount_kobo >= 0),
  resolved_by uuid references auth.users (id),
  resolved_at timestamptz,
  resolution_note text check (char_length(resolution_note) <= 1000),
  check ((resolved_by is null) = (resolved_at is null)),
  check ((status in ('open', 'escalated')) = (resolved_at is null))
);
create unique index objections_one_unresolved on public.objections (assessment_id) where resolved_at is null;

create trigger audit_objections after insert or update or delete on public.objections
  for each row execute function public.audit_row_change('id');

alter table public.objections enable row level security;
revoke all on public.objections from anon, authenticated;
grant select on public.objections to authenticated;
create policy objections_select_own on public.objections for select to authenticated
  using (taxpayer_id in (select public.my_taxpayer_ids()));
create policy objections_select_staff on public.objections for select to authenticated
  using (public.staff_can_see_taxpayer(taxpayer_id));

-- ---------------------------------------------------------------------------
-- Case operations. Each runs in one transaction, as the acting staff member (app.actor_id).
-- Errors are short codes the Edge Function maps to HTTP statuses.
-- ---------------------------------------------------------------------------

create function public.case_role(p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$ select role::text from public.user_roles where user_id = p_user $$;
revoke all on function public.case_role(uuid) from public, anon, authenticated;

create function public.case_notice(p_taxpayer uuid, p_kind text, p_title text, p_body text)
returns void
language sql
security definer
set search_path = ''
as $$ insert into public.notices (taxpayer_id, kind, title, body) values (p_taxpayer, p_kind, p_title, p_body) $$;
revoke all on function public.case_notice(uuid, text, text, text) from public, anon, authenticated;

create function public.approval_threshold()
returns bigint
language sql
stable
security definer
set search_path = ''
as $$ select coalesce((select value_kobo from public.app_settings where key = 'assessment_approval_threshold_kobo'), 50000000) $$;
revoke all on function public.approval_threshold() from public, anon, authenticated;

-- Take a return into review. Others cannot take a case that is already assigned.
create function public.staff_claim_return(p_actor uuid, p_return uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare r public.returns;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  select * into r from public.returns where id = p_return for update;
  if not found then raise exception 'not_found'; end if;
  if not public.staff_in_scope(p_actor, r.taxpayer_id) then raise exception 'not_in_scope'; end if;
  if r.status not in ('submitted', 'in_review') then raise exception 'invalid_state'; end if;
  if r.assigned_officer is not null and r.assigned_officer <> p_actor then raise exception 'already_assigned'; end if;
  update public.returns set assigned_officer = p_actor, status = 'in_review' where id = p_return;
end;
$$;

-- A supervisor hands a case to an officer, even outside the officer's LGAs (case assignment).
create function public.staff_assign_return(p_actor uuid, p_return uuid, p_assignee uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare r public.returns;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  if public.case_role(p_actor) <> 'supervisor' then raise exception 'not_supervisor'; end if;
  select * into r from public.returns where id = p_return for update;
  if not found then raise exception 'not_found'; end if;
  if not public.staff_in_scope(p_actor, r.taxpayer_id) then raise exception 'not_in_scope'; end if;
  if r.status not in ('submitted', 'in_review') then raise exception 'invalid_state'; end if;
  if coalesce(public.case_role(p_assignee), '') not in ('tax_officer', 'supervisor') then raise exception 'invalid_assignee'; end if;
  update public.returns set assigned_officer = p_assignee, status = 'in_review' where id = p_return;
end;
$$;

-- Send a return back to the taxpayer for correction.
create function public.staff_query_return(p_actor uuid, p_return uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare r public.returns;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  select * into r from public.returns where id = p_return for update;
  if not found then raise exception 'not_found'; end if;
  if not public.staff_in_scope(p_actor, r.taxpayer_id) then raise exception 'not_in_scope'; end if;
  if r.status not in ('submitted', 'in_review') then raise exception 'invalid_state'; end if;
  if r.assigned_officer is not null and r.assigned_officer <> p_actor and public.case_role(p_actor) <> 'supervisor' then
    raise exception 'already_assigned';
  end if;
  update public.returns set status = 'rejected', review_note = p_note, assigned_officer = coalesce(assigned_officer, p_actor)
   where id = p_return;
  perform public.case_notice(r.taxpayer_id, 'return_query', 'Your return needs correction',
    'A return you filed was sent back for correction. Open Returns to see what to fix, then file it again.');
end;
$$;

-- Issue an assessment. At or above the threshold it waits for a supervisor who is not its author.
create function public.staff_issue_assessment(p_actor uuid, p_return uuid, p_amount_kobo bigint, p_remarks text, p_due date)
returns table (id uuid, reference text, status text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.returns;
  new_status text;
  aid uuid;
  ref text;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  select * into r from public.returns where public.returns.id = p_return for update;
  if not found then raise exception 'not_found'; end if;
  if not public.staff_in_scope(p_actor, r.taxpayer_id) then raise exception 'not_in_scope'; end if;
  if r.status not in ('submitted', 'in_review') then raise exception 'invalid_state'; end if;
  if r.assigned_officer is not null and r.assigned_officer <> p_actor and public.case_role(p_actor) <> 'supervisor' then
    raise exception 'already_assigned';
  end if;
  if p_amount_kobo < 0 then raise exception 'invalid_amount'; end if;

  new_status := case when p_amount_kobo >= public.approval_threshold() then 'awaiting_approval' else 'assessed' end;
  ref := 'ASM-' || to_char(now(), 'YY') || '-' || nextval('public.assessment_ref_seq');

  insert into public.assessments (reference, taxpayer_id, return_id, tax_type_id, period_label, amount_kobo, due_date,
                                  status, created_by, proposed_by, remarks, issued_at)
  values (ref, r.taxpayer_id, r.id, r.tax_type_id, r.period_label, p_amount_kobo, p_due,
          new_status, p_actor, p_actor, p_remarks, case when new_status = 'assessed' then now() end)
  returning public.assessments.id into aid;

  update public.returns
     set assigned_officer = coalesce(assigned_officer, p_actor),
         status = case when new_status = 'assessed' then 'assessed' else 'in_review' end
   where public.returns.id = p_return;

  if new_status = 'assessed' then
    perform public.case_notice(r.taxpayer_id, 'assessment', 'A notice of assessment was issued',
      'An assessment ' || ref || ' was issued. Open Assessments to see the amount and due date.');
  end if;
  return query select aid, ref, new_status;
end;
$$;

-- Supervisor decision on an assessment waiting for approval [Rule 8].
create function public.staff_decide_assessment(p_actor uuid, p_assessment uuid, p_approve boolean, p_note text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare a public.assessments;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  if public.case_role(p_actor) <> 'supervisor' then raise exception 'not_supervisor'; end if;
  select * into a from public.assessments where id = p_assessment for update;
  if not found then raise exception 'not_found'; end if;
  if not public.staff_in_scope(p_actor, a.taxpayer_id) then raise exception 'not_in_scope'; end if;
  if a.status <> 'awaiting_approval' then raise exception 'invalid_state'; end if;
  if p_actor in (a.created_by, a.proposed_by) then raise exception 'self_approval'; end if;

  if p_approve then
    update public.assessments
       set status = 'assessed', approved_by = p_actor, approved_at = now(), issued_at = now(), decision_note = p_note
     where id = p_assessment;
    perform public.case_notice(a.taxpayer_id, 'assessment', 'A notice of assessment was issued',
      'An assessment ' || a.reference || ' was issued. Open Assessments to see the amount and due date.');
    return 'assessed';
  end if;

  update public.assessments set status = 'declined', decision_note = p_note where id = p_assessment;
  if a.return_id is not null then
    update public.returns set status = 'in_review' where id = a.return_id;
  end if;
  return 'declined';
end;
$$;

-- Taxpayer objection within 30 days of issue; it goes to officer review.
create function public.raise_objection(p_actor uuid, p_assessment uuid, p_reason text)
returns table (id uuid, reference text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.assessments;
  oid uuid;
  ref text;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  select * into a from public.assessments where public.assessments.id = p_assessment for update;
  if not found then raise exception 'not_found'; end if;
  if not exists (
    select 1 from public.taxpayers t where t.id = a.taxpayer_id and t.user_id = p_actor
    union all
    select 1 from public.business_agents ba
     where ba.business_taxpayer_id = a.taxpayer_id and ba.agent_user_id = p_actor and ba.status = 'active'
  ) then raise exception 'not_found'; end if;
  if a.status <> 'assessed' then raise exception 'invalid_state'; end if;
  if a.issued_at is null or now() > a.issued_at + interval '30 days' then raise exception 'objection_window_closed'; end if;

  ref := 'OBJ-' || to_char(now(), 'YY') || '-' || nextval('public.objection_ref_seq');
  insert into public.objections (reference, assessment_id, taxpayer_id, reason, raised_by, previous_amount_kobo)
  values (ref, a.id, a.taxpayer_id, p_reason, p_actor, a.amount_kobo)
  returning public.objections.id into oid;
  update public.assessments set status = 'disputed' where public.assessments.id = a.id;
  perform public.case_notice(a.taxpayer_id, 'objection', 'Your objection was received',
    'Objection ' || ref || ' was received and will be reviewed by an officer.');
  return query select oid, ref;
end;
$$;

-- Officers maintain or escalate. Only a supervisor can change the amount, and never on their own assessment.
create function public.staff_resolve_objection(p_actor uuid, p_objection uuid, p_outcome text, p_new_amount_kobo bigint, p_note text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.objections;
  a public.assessments;
  role text := public.case_role(p_actor);
begin
  perform set_config('app.actor_id', p_actor::text, true);
  select * into o from public.objections where id = p_objection for update;
  if not found then raise exception 'not_found'; end if;
  if not public.staff_in_scope(p_actor, o.taxpayer_id) then raise exception 'not_in_scope'; end if;
  if o.resolved_at is not null then raise exception 'invalid_state'; end if;
  select * into a from public.assessments where id = o.assessment_id for update;

  if p_outcome = 'escalate' then
    if o.status = 'escalated' then raise exception 'invalid_state'; end if;
    update public.objections set status = 'escalated', escalated_by = p_actor, resolution_note = p_note where id = o.id;
    return 'escalated';
  end if;

  if p_outcome = 'maintain' then
    -- Independent review: the author of the assessment hands it on rather than judging it alone.
    if p_actor in (a.created_by, a.proposed_by) and role <> 'supervisor' then raise exception 'conflict'; end if;
    update public.objections set status = 'maintained', resolved_by = p_actor, resolved_at = now(), resolution_note = p_note where id = o.id;
    update public.assessments set status = 'assessed' where id = a.id;
    perform public.case_notice(o.taxpayer_id, 'objection', 'Your objection was decided',
      'Objection ' || o.reference || ' was reviewed and the assessment stands. Open Assessments for details.');
    return 'maintained';
  end if;

  if p_outcome = 'revise' then
    if role <> 'supervisor' then raise exception 'not_supervisor'; end if;
    if p_actor in (a.created_by, a.proposed_by) then raise exception 'self_approval'; end if;
    if p_new_amount_kobo is null or p_new_amount_kobo < 0 then raise exception 'invalid_amount'; end if;
    update public.assessments
       set amount_kobo = p_new_amount_kobo, status = 'assessed', approved_by = p_actor, approved_at = now(), decision_note = p_note
     where id = a.id;
    update public.objections
       set status = 'revised', resolved_by = p_actor, resolved_at = now(), new_amount_kobo = p_new_amount_kobo, resolution_note = p_note
     where id = o.id;
    perform public.case_notice(o.taxpayer_id, 'objection', 'Your objection was decided',
      'Objection ' || o.reference || ' was reviewed and the assessment was revised. Open Assessments for details.');
    return 'revised';
  end if;

  raise exception 'invalid_outcome';
end;
$$;

revoke all on function
  public.staff_claim_return(uuid, uuid), public.staff_assign_return(uuid, uuid, uuid),
  public.staff_query_return(uuid, uuid, text), public.staff_issue_assessment(uuid, uuid, bigint, text, date),
  public.staff_decide_assessment(uuid, uuid, boolean, text), public.raise_objection(uuid, uuid, text),
  public.staff_resolve_objection(uuid, uuid, text, bigint, text)
  from public, anon, authenticated;
grant execute on function
  public.staff_claim_return(uuid, uuid), public.staff_assign_return(uuid, uuid, uuid),
  public.staff_query_return(uuid, uuid, text), public.staff_issue_assessment(uuid, uuid, bigint, text, date),
  public.staff_decide_assessment(uuid, uuid, boolean, text), public.raise_objection(uuid, uuid, text),
  public.staff_resolve_objection(uuid, uuid, text, bigint, text)
  to service_role;

-- ---------------------------------------------------------------------------
-- Supervisor analytics with small-cell suppression [FR-STAFF-05, PR-13]
-- Groups with 1 to 4 records show no count or amount, so no individual can be inferred.
-- ---------------------------------------------------------------------------

create function public.analytics_min_cell()
returns integer
language sql
immutable
set search_path = ''
as $$ select 5 $$;

create function public.analytics_assessments_by_lga()
returns table (lga text, assessments_count integer, total_kobo bigint, suppressed boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.current_app_role() not in ('supervisor', 'dpo', 'system_admin') or not public.has_aal2() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
    with g as (
      select l.name as lga, count(a.id)::integer as n, coalesce(sum(a.amount_kobo), 0)::bigint as total
        from public.lgas l
        left join public.taxpayers t on t.lga = l.name
        left join public.assessments a on a.taxpayer_id = t.id and a.status in ('assessed', 'disputed', 'settled')
       group by l.name)
    select g.lga,
           case when g.n between 1 and public.analytics_min_cell() - 1 then null else g.n end,
           case when g.n between 1 and public.analytics_min_cell() - 1 then null else g.total end,
           g.n between 1 and public.analytics_min_cell() - 1
      from g order by g.lga;
end;
$$;

create function public.analytics_assessments_by_tax_type()
returns table (tax_type_id text, assessments_count integer, total_kobo bigint, suppressed boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.current_app_role() not in ('supervisor', 'dpo', 'system_admin') or not public.has_aal2() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
    with g as (
      select tt.id as tax_type_id, count(a.id)::integer as n, coalesce(sum(a.amount_kobo), 0)::bigint as total
        from public.tax_types tt
        left join public.assessments a on a.tax_type_id = tt.id and a.status in ('assessed', 'disputed', 'settled')
       group by tt.id)
    select g.tax_type_id,
           case when g.n between 1 and public.analytics_min_cell() - 1 then null else g.n end,
           case when g.n between 1 and public.analytics_min_cell() - 1 then null else g.total end,
           g.n between 1 and public.analytics_min_cell() - 1
      from g order by g.tax_type_id;
end;
$$;

revoke all on function public.analytics_assessments_by_lga(), public.analytics_assessments_by_tax_type() from public, anon;
grant execute on function public.analytics_assessments_by_lga(), public.analytics_assessments_by_tax_type() to authenticated;
