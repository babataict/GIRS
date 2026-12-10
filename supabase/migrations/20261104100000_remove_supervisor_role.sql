-- The Supervisor role is removed (project owner's decision, 2026-11-04): roles are taxpayer (individual or business),
-- tax officer, DPO and system admin. The supervisor's duties move to the system admin:
--   * approve or reject assessments at or above the approval threshold (never one the admin raised: admins raise none)
--   * change the amount on an escalated or open objection
--   * analytics (already open to admins) and case assignment
-- Admins decide from queues that show references, tax type, period and amounts, and NEVER a taxpayer's name, TIN or
-- identifiers (SR-16 holds). Rules 1, 5, 8.

-- Existing supervisors become tax officers; the value stays in the enum (Postgres cannot drop one) but can no longer be assigned.
update public.user_roles set role = 'tax_officer' where role = 'supervisor';
alter table public.user_roles add constraint user_roles_no_supervisor check (role <> 'supervisor');

-- ---------------------------------------------------------------------------
-- Approving an assessment: system admin, no taxpayer scope needed (they see no taxpayers)
-- ---------------------------------------------------------------------------
create or replace function public.staff_decide_assessment(p_actor uuid, p_assessment uuid, p_approve boolean, p_note text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare a public.assessments;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  if not public.is_active_admin(p_actor) then raise exception 'not_admin'; end if;
  select * into a from public.assessments where id = p_assessment for update;
  if not found then raise exception 'not_found'; end if;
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

-- ---------------------------------------------------------------------------
-- Objections: officers maintain or escalate; only the admin changes the amount
-- ---------------------------------------------------------------------------
create or replace function public.staff_resolve_objection(p_actor uuid, p_objection uuid, p_outcome text, p_new_amount_kobo bigint, p_note text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.objections;
  a public.assessments;
  v_role text := public.case_role(p_actor);
  v_admin boolean := public.is_active_admin(p_actor);
begin
  perform set_config('app.actor_id', p_actor::text, true);
  select * into o from public.objections where id = p_objection for update;
  if not found then raise exception 'not_found'; end if;
  if not v_admin and not public.staff_in_scope(p_actor, o.taxpayer_id) then raise exception 'not_in_scope'; end if;
  if o.resolved_at is not null then raise exception 'invalid_state'; end if;
  select * into a from public.assessments where id = o.assessment_id for update;

  if p_outcome = 'escalate' then
    if v_admin or v_role <> 'tax_officer' then raise exception 'not_officer'; end if;
    if o.status = 'escalated' then raise exception 'invalid_state'; end if;
    update public.objections set status = 'escalated', escalated_by = p_actor, resolution_note = p_note where id = o.id;
    return 'escalated';
  end if;

  if p_outcome = 'maintain' then
    -- Independent review: the officer who raised the assessment hands it on rather than judging it alone.
    if not v_admin and p_actor in (a.created_by, a.proposed_by) then raise exception 'conflict'; end if;
    update public.objections set status = 'maintained', resolved_by = p_actor, resolved_at = now(), resolution_note = p_note where id = o.id;
    update public.assessments set status = 'assessed' where id = a.id;
    perform public.case_notice(o.taxpayer_id, 'objection', 'Your objection was decided',
      'Objection ' || o.reference || ' was reviewed and the assessment stands. Open Assessments for details.');
    return 'maintained';
  end if;

  if p_outcome = 'revise' then
    if not v_admin then raise exception 'not_admin'; end if;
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

-- Hand a case to an officer (also outside the officer's LGAs). Admin only; no taxpayer data is read.
create or replace function public.staff_assign_return(p_actor uuid, p_return uuid, p_assignee uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare r public.returns;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  if not public.is_active_admin(p_actor) then raise exception 'not_admin'; end if;
  select * into r from public.returns where id = p_return for update;
  if not found then raise exception 'not_found'; end if;
  if r.status not in ('submitted', 'in_review') then raise exception 'invalid_state'; end if;
  if coalesce(public.case_role(p_assignee), '') <> 'tax_officer' then raise exception 'invalid_assignee'; end if;
  update public.returns set assigned_officer = p_assignee, status = 'in_review' where id = p_return;
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin queues: pseudonymous (no taxpayer id, name, TIN or identifiers)
-- ---------------------------------------------------------------------------
create function public.admin_approval_queue()
returns table (id uuid, reference text, tax_type_id text, period_label text, amount_kobo bigint, declared_kobo bigint,
               estimated_kobo bigint, estimate_is_template boolean, remarks text, raised_by text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_system_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
    select a.id, a.reference, a.tax_type_id, a.period_label, a.amount_kobo, r.declared_kobo, r.estimated_kobo,
           coalesce(r.estimate_is_template, false), a.remarks, coalesce(public.case_role(a.proposed_by), 'staff'), a.created_at
      from public.assessments a left join public.returns r on r.id = a.return_id
     where a.status = 'awaiting_approval'
     order by a.created_at;
end;
$$;

create function public.admin_objection_queue()
returns table (id uuid, reference text, status text, reason text, escalation_note text, previous_amount_kobo bigint,
               assessment_reference text, tax_type_id text, period_label text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_system_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
    select o.id, o.reference, o.status, o.reason, case when o.status = 'escalated' then o.resolution_note end, o.previous_amount_kobo,
           a.reference, a.tax_type_id, a.period_label, o.created_at
      from public.objections o join public.assessments a on a.id = o.assessment_id
     where o.resolved_at is null
     order by (o.status = 'escalated') desc, o.created_at;
end;
$$;
revoke all on function public.admin_approval_queue(), public.admin_objection_queue() from public, anon;
grant execute on function public.admin_approval_queue(), public.admin_objection_queue() to authenticated;
