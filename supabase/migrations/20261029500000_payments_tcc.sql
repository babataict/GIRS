-- Phase 6: payments (Paystack) and tax clearance certificates
-- SRS: FR-PAY-01 to 05, FR-TCC-01 to 04, UC-05, UC-06. Rules 1, 5, 6, 7, 8.
-- Clients only read. Every write goes through a service-role function called by an Edge Function.

-- ---------------------------------------------------------------------------
-- Payments
-- ---------------------------------------------------------------------------

alter table public.payments
  add column receipt_no text unique,
  add column needs_refund boolean not null default false,   -- paid twice for one assessment; handled by staff
  add column confirmed_via text check (confirmed_via in ('webhook', 'verify'));

-- One effective payment per assessment.
create unique index payments_one_paid_per_assessment on public.payments (assessment_id)
  where status = 'paid' and not needs_refund;

create sequence public.payment_receipt_seq start 100001;
create sequence public.tcc_ref_seq start 1001;

-- Webhook idempotency: each gateway event is processed once. Nobody but the service role touches this table.
create table public.payment_events (
  event_key text primary key,
  payment_reference text,
  received_at timestamptz not null default now()
);
alter table public.payment_events enable row level security;
revoke all on public.payment_events from anon, authenticated;

-- Start a payment: the amount always comes from the assessment, never from the client.
create function public.create_payment(p_actor uuid, p_assessment uuid, p_method text, p_reference text)
returns table (id uuid, amount_kobo bigint, taxpayer_id uuid, assessment_reference text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.assessments;
  pid uuid;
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
  if a.amount_kobo <= 0 then raise exception 'nothing_to_pay'; end if;
  if exists (select 1 from public.payments p where p.assessment_id = a.id and p.status = 'paid' and not p.needs_refund) then
    raise exception 'already_paid';
  end if;
  -- Earlier unfinished attempts are abandoned (a late confirmation of one is still handled safely).
  update public.payments set status = 'failed' where assessment_id = a.id and status = 'pending';

  insert into public.payments (reference, assessment_id, taxpayer_id, amount_kobo, method)
  values (p_reference, a.id, a.taxpayer_id, a.amount_kobo, p_method)
  returning public.payments.id into pid;
  return query select pid, a.amount_kobo, a.taxpayer_id, a.reference;
end;
$$;

-- Confirm a payment from a verified gateway event. Safe to call repeatedly and concurrently.
-- Returns: paid | duplicate_event | already_paid | amount_mismatch | not_found | duplicate_payment
create function public.confirm_payment(p_reference text, p_amount_kobo bigint, p_gateway_ref text, p_channel text, p_event_key text, p_via text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.payments;
  a public.assessments;
  m text;
  inserted int;
begin
  insert into public.payment_events (event_key, payment_reference) values (p_event_key, p_reference) on conflict do nothing;
  get diagnostics inserted = row_count;
  if inserted = 0 then return 'duplicate_event'; end if;

  select * into p from public.payments where reference = p_reference for update;
  if not found then return 'not_found'; end if;
  perform set_config('app.actor_id', '', true);
  if p.status = 'paid' then return 'already_paid'; end if;
  if p.amount_kobo <> p_amount_kobo then return 'amount_mismatch'; end if;

  select * into a from public.assessments where id = p.assessment_id for update;
  m := case p_channel when 'card' then 'card' when 'bank_transfer' then 'bank_transfer' when 'bank' then 'bank_transfer' when 'ussd' then 'ussd' else p.method end;

  -- A second payment for an assessment that was settled meanwhile is kept, flagged for refund, and not applied.
  if a.status = 'settled' or exists (select 1 from public.payments o where o.assessment_id = a.id and o.status = 'paid' and not o.needs_refund) then
    update public.payments
       set status = 'paid', needs_refund = true, paid_at = now(), gateway_reference = p_gateway_ref, method = m, confirmed_via = p_via,
           receipt_no = 'RCT-' || to_char(now(), 'YY') || '-' || lpad(nextval('public.payment_receipt_seq')::text, 6, '0')
     where id = p.id;
    return 'duplicate_payment';
  end if;

  update public.payments
     set status = 'paid', paid_at = now(), gateway_reference = p_gateway_ref, method = m, confirmed_via = p_via,
         receipt_no = 'RCT-' || to_char(now(), 'YY') || '-' || lpad(nextval('public.payment_receipt_seq')::text, 6, '0')
   where id = p.id;
  update public.assessments set status = 'settled' where id = a.id;
  insert into public.notices (taxpayer_id, kind, title, body)
  values (p.taxpayer_id, 'payment', 'Payment received', 'Your payment for assessment ' || a.reference || ' was received. Your receipt is in Payments.');
  return 'paid';
end;
$$;

create function public.fail_payment(p_reference text, p_event_key text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare inserted int;
begin
  insert into public.payment_events (event_key, payment_reference) values (p_event_key, p_reference) on conflict do nothing;
  get diagnostics inserted = row_count;
  if inserted = 0 then return; end if;
  update public.payments set status = 'failed' where reference = p_reference and status = 'pending';
end;
$$;

-- ---------------------------------------------------------------------------
-- Tax clearance certificates
-- ---------------------------------------------------------------------------

alter table public.tccs
  add column reference text unique not null
    default ('TCC-' || to_char(now(), 'YY') || '-' || lpad(nextval('public.tcc_ref_seq')::text, 4, '0')),
  add column refusal_reason text check (char_length(refusal_reason) <= 500),
  add column issued_at timestamptz,
  add column compliance jsonb;

-- At most one open request per taxpayer.
create unique index tccs_one_open_request on public.tccs (taxpayer_id) where status = 'requested';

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
             and key not in ('details', 'notes', 'reason', 'remarks', 'decision_note', 'resolution_note', 'review_note', 'refusal_reason')) end
$$;

-- Three-year compliance check: for each of the three previous calendar years, no assessment may be unpaid
-- (awaiting approval, assessed or disputed) and no submitted return may still be waiting for assessment.
-- The year is read from the period label ('2025', 'Sep 2025', '2025 Q3').
create function public.tcc_compliance(p_taxpayer uuid)
returns table (tax_year integer, assessments_count integer, unsettled_count integer, open_returns_count integer, ok boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare y integer := extract(year from current_date)::integer;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role'
     and not (p_taxpayer in (select public.my_taxpayer_ids()) or public.staff_can_see_taxpayer(p_taxpayer)) then
    return;
  end if;
  return query
    select g.yr,
           (select count(*)::integer from public.assessments a
             where a.taxpayer_id = p_taxpayer and a.status <> 'declined' and substring(a.period_label from '(20[0-9][0-9])')::integer = g.yr),
           (select count(*)::integer from public.assessments a
             where a.taxpayer_id = p_taxpayer and a.status in ('awaiting_approval', 'assessed', 'disputed') and substring(a.period_label from '(20[0-9][0-9])')::integer = g.yr),
           (select count(*)::integer from public.returns r
             where r.taxpayer_id = p_taxpayer and r.status in ('submitted', 'in_review') and substring(r.period_label from '(20[0-9][0-9])')::integer = g.yr),
           not exists (select 1 from public.assessments a
             where a.taxpayer_id = p_taxpayer and a.status in ('awaiting_approval', 'assessed', 'disputed') and substring(a.period_label from '(20[0-9][0-9])')::integer = g.yr)
           and not exists (select 1 from public.returns r
             where r.taxpayer_id = p_taxpayer and r.status in ('submitted', 'in_review') and substring(r.period_label from '(20[0-9][0-9])')::integer = g.yr)
      from generate_series(y - 3, y - 1) as g (yr)
     order by g.yr;
end;
$$;
revoke all on function public.tcc_compliance(uuid) from public, anon;
grant execute on function public.tcc_compliance(uuid) to authenticated, service_role;

create function public.tcc_request(p_actor uuid, p_purpose text)
returns table (id uuid, reference text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  tp public.taxpayers;
  snap jsonb;
  tid uuid;
  tref text;
  y integer := extract(year from current_date)::integer;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  select t.* into tp from public.taxpayers t
   where t.user_id = p_actor
      or t.id in (select ba.business_taxpayer_id from public.business_agents ba where ba.agent_user_id = p_actor and ba.status = 'active')
   limit 1;
  if not found then raise exception 'not_found'; end if;
  if tp.status <> 'active' then raise exception 'account_not_active'; end if;
  select jsonb_agg(to_jsonb(c)) into snap from public.tcc_compliance(tp.id) c;
  if snap is null or exists (select 1 from jsonb_array_elements(snap) e where (e ->> 'ok')::boolean is not true) then
    raise exception 'not_eligible';
  end if;
  insert into public.tccs (taxpayer_id, years_covered, purpose, compliance)
  values (tp.id, (y - 3) || '-' || (y - 1), p_purpose, snap)
  returning public.tccs.id, public.tccs.reference into tid, tref;
  return query select tid, tref;
end;
$$;

-- Officer decision [Rule 8: a person decides and is recorded]. Eligibility is checked again at decision time.
create function public.tcc_decide(p_actor uuid, p_tcc uuid, p_approve boolean, p_reason text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.tccs;
  snap jsonb;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  select * into t from public.tccs where id = p_tcc for update;
  if not found then raise exception 'not_found'; end if;
  if not public.staff_in_scope(p_actor, t.taxpayer_id) then raise exception 'not_in_scope'; end if;
  if t.status <> 'requested' then raise exception 'invalid_state'; end if;

  if p_approve then
    select jsonb_agg(to_jsonb(c)) into snap from public.tcc_compliance(t.taxpayer_id) c;
    if snap is null or exists (select 1 from jsonb_array_elements(snap) e where (e ->> 'ok')::boolean is not true) then
      raise exception 'not_eligible';
    end if;
    update public.tccs
       set status = 'issued', certificate_no = t.reference, decided_by = p_actor, decided_at = now(), issued_at = now(),
           valid_until = make_date(extract(year from current_date)::integer, 12, 31), compliance = snap
     where id = t.id;
    insert into public.notices (taxpayer_id, kind, title, body)
    values (t.taxpayer_id, 'tcc', 'Your tax clearance certificate was issued', 'Certificate ' || t.reference || ' is ready. Open Tax Clearance to download it.');
    return 'issued';
  end if;

  update public.tccs set status = 'refused', decided_by = p_actor, decided_at = now(), refusal_reason = p_reason where id = t.id;
  insert into public.notices (taxpayer_id, kind, title, body)
  values (t.taxpayer_id, 'tcc', 'Your tax clearance request was refused', 'Request ' || t.reference || ' was refused. Open Tax Clearance to see why.');
  return 'refused';
end;
$$;

revoke all on function
  public.create_payment(uuid, uuid, text, text),
  public.confirm_payment(text, bigint, text, text, text, text),
  public.fail_payment(text, text),
  public.tcc_request(uuid, text),
  public.tcc_decide(uuid, uuid, boolean, text)
  from public, anon, authenticated;
grant execute on function
  public.create_payment(uuid, uuid, text, text),
  public.confirm_payment(text, bigint, text, text, text, text),
  public.fail_payment(text, text),
  public.tcc_request(uuid, text),
  public.tcc_decide(uuid, uuid, boolean, text)
  to service_role;
