-- Phase 8: DPO console
-- SRS: FR-DPO-01 to 08, PR-05, PR-06, PR-16, PR-17, PR-18, UC-10, UC-11. Rules 1, 5, 6.
-- The DPO writes through the `dpo` Edge Function, which calls the service-role functions below as the acting DPO.

-- ---------------------------------------------------------------------------
-- Registers: breaches, DPIAs, ROPA, processors
-- ---------------------------------------------------------------------------

alter table public.breaches
  add column data_categories text,
  add column consequences text,
  add column measures text,
  add column ndpc_draft text,
  add column subject_notice_draft text,
  add column contained_at timestamptz,
  add column closed_at timestamptz;

alter table public.dpias
  add column necessity text,
  add column mitigations text,
  add column residual_risk text check (residual_risk in ('low', 'medium', 'high'));

create sequence public.breach_ref_seq start 1;
create sequence public.dpia_ref_seq start 1;

create table public.processors (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  service text not null,
  data_categories text not null,
  location text not null,
  transfer_mechanism text not null default 'None',
  dpa_signed boolean not null default false,
  notes text,
  created_at timestamptz not null default now()
);
alter table public.processors enable row level security;
revoke all on public.processors from anon, authenticated;
grant select on public.processors to authenticated;
create policy processors_select_dpo on public.processors for select to authenticated using (public.is_dpo());
create trigger audit_processors after insert or update or delete on public.processors
  for each row execute function public.audit_row_change('id');

insert into public.processors (name, service, data_categories, location, transfer_mechanism, dpa_signed, notes) values
  ('Supabase', 'Database, authentication, storage and functions hosting', 'All system data (PII field-encrypted)', 'eu-north-1 (Stockholm, Sweden)',
   'Cross-border transfer (PR-17): basis to be approved by the DPO', false, 'No Nigerian region available; see ROPA and DPIA.'),
  ('Paystack', 'Card, bank transfer and USSD payment processing', 'Payment reference, amount, pseudonymous customer email', 'Nigeria', 'None', false,
   'Hosted checkout: card data never reaches GIRS systems.');

update public.processing_activities
   set recipients = 'Paystack (processor), banks', data_categories = 'Payment reference, amount, pseudonymous customer email'
 where activity = 'e-Payment processing';

-- One generic, whitelisted save for the DPO registers. Column names come from the validated Edge Function payload and
-- are quoted; the table must be on the list. Runs as the acting DPO so the audit log names them.
create function public.dpo_save(p_actor uuid, p_table text, p_id uuid, p_row jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  cols text;
  rid uuid;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  if public.case_role(p_actor) <> 'dpo' then raise exception 'not_dpo'; end if;
  if p_table not in ('breaches', 'dpias', 'processing_activities', 'processors', 'retention_rules') then raise exception 'invalid_table'; end if;
  select string_agg(quote_ident(k), ', ') into cols from jsonb_object_keys(p_row) k;
  if cols is null then raise exception 'invalid_row'; end if;
  if p_id is null then
    execute format('insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I, $1) returning id', p_table, cols, cols, p_table)
      using p_row into rid;
  else
    execute format('update public.%I set (%s) = (select %s from jsonb_populate_record(null::public.%I, $1)) where id = $2 returning id', p_table, cols, cols, p_table)
      using p_row, p_id into rid;
    if rid is null then raise exception 'not_found'; end if;
  end if;
  return rid;
end;
$$;

create function public.next_breach_reference() returns text language sql security definer set search_path = '' as
$$ select 'BR-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.breach_ref_seq')::text, 3, '0') $$;
create function public.next_dpia_reference() returns text language sql security definer set search_path = '' as
$$ select 'DPIA-' || lpad(nextval('public.dpia_ref_seq')::text, 2, '0') $$;

-- ---------------------------------------------------------------------------
-- DSR: one documented extension [FR-DPO-02]
-- ---------------------------------------------------------------------------

alter table public.dsr_requests add column extension_reason text check (char_length(extension_reason) <= 500);

create function public.dsr_extend(p_actor uuid, p_request uuid, p_reason text)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.dsr_requests;
  until_at timestamptz;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  if public.case_role(p_actor) <> 'dpo' then raise exception 'not_dpo'; end if;
  select * into r from public.dsr_requests where id = p_request for update;
  if not found then raise exception 'not_found'; end if;
  if r.status in ('completed', 'rejected') then raise exception 'invalid_state'; end if;
  if r.extended_until is not null then raise exception 'already_extended'; end if;
  if coalesce(char_length(p_reason), 0) < 10 then raise exception 'reason_required'; end if;
  until_at := r.due_at + interval '30 days';
  update public.dsr_requests set extended_until = until_at, extension_reason = p_reason where id = r.id;
  insert into public.notices (taxpayer_id, kind, title, body)
  values (r.taxpayer_id, 'dsr', 'We need more time for your request', 'Request ' || r.reference || ' was extended once. Open the Privacy Center for the new date and the reason.');
  return until_at;
end;
$$;

-- ---------------------------------------------------------------------------
-- Anomaly alert: more than 50 reveals in an hour by one user [FR-DPO-06, SR-07]
-- ---------------------------------------------------------------------------

create table public.security_alerts (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  actor_id uuid,
  actor_role text,
  observed_count integer not null,
  window_start timestamptz not null,
  created_at timestamptz not null default now(),
  acknowledged_by uuid references auth.users (id),
  acknowledged_at timestamptz,
  check ((acknowledged_by is null) = (acknowledged_at is null))
);
alter table public.security_alerts enable row level security;
revoke all on public.security_alerts from anon, authenticated;
grant select on public.security_alerts to authenticated;
create policy security_alerts_select_oversight on public.security_alerts for select to authenticated
  using (public.is_dpo() or public.is_system_admin());
create trigger audit_security_alerts after insert or update or delete on public.security_alerts
  for each row execute function public.audit_row_change('id');

create function public.reveal_alert_threshold() returns integer language sql immutable set search_path = '' as $$ select 50 $$;

create function public.access_log_anomaly()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare n integer;
begin
  if new.actor_id is null then return null; end if;
  select count(*) into n from public.access_log where actor_id = new.actor_id and created_at > now() - interval '1 hour';
  if n > public.reveal_alert_threshold()
     and not exists (select 1 from public.security_alerts a where a.kind = 'reveal_rate' and a.actor_id = new.actor_id and a.created_at > now() - interval '1 hour') then
    insert into public.security_alerts (kind, actor_id, actor_role, observed_count, window_start)
    values ('reveal_rate', new.actor_id, new.actor_role, n, now() - interval '1 hour');
  end if;
  return null;
end;
$$;
create trigger access_log_anomaly after insert on public.access_log
  for each row execute function public.access_log_anomaly();

create function public.acknowledge_alert(p_actor uuid, p_alert uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('app.actor_id', p_actor::text, true);
  if public.case_role(p_actor) <> 'dpo' then raise exception 'not_dpo'; end if;
  update public.security_alerts set acknowledged_by = p_actor, acknowledged_at = now() where id = p_alert and acknowledged_at is null;
  if not found then raise exception 'not_found'; end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Retention: a daily job flags expired records; nothing is removed until the DPO approves [FR-DPO-05, PR-16]
-- ---------------------------------------------------------------------------

create table public.retention_candidates (
  id uuid primary key default gen_random_uuid(),
  category text not null,
  action text not null check (action in ('purge', 'anonymise')),
  record_table text not null,
  record_id uuid not null,
  flagged_at timestamptz not null default now(),
  status text not null default 'flagged' check (status in ('flagged', 'approved', 'rejected', 'done')),
  decided_by uuid references auth.users (id),
  decided_at timestamptz,
  done_at timestamptz,
  unique (record_table, record_id, action)
);
alter table public.retention_candidates enable row level security;
revoke all on public.retention_candidates from anon, authenticated;
grant select on public.retention_candidates to authenticated;
create policy retention_candidates_select_dpo on public.retention_candidates for select to authenticated using (public.is_dpo());
create trigger audit_retention_candidates after insert or update or delete on public.retention_candidates
  for each row execute function public.audit_row_change('id');

create function public.retention_months(p_category text) returns integer language sql stable security definer set search_path = '' as
$$ select retention_months from public.retention_rules where data_category = p_category $$;

-- Flags (never deletes):
--  * Rejected registrations: accounts that never verified their code, older than the rule's period -> purge
--  * Taxpayer identity records: closed accounts with no activity for the rule's period -> anonymise (tax records stay)
-- Expired one-time codes are housekeeping (not records) and are removed directly.
create function public.retention_flag()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n1 integer := 0;
  n2 integer := 0;
  m integer;
begin
  delete from public.reauth_otps where expires_at < now() - interval '1 day';
  delete from public.registration_otps where expires_at < now() - interval '1 day';

  m := public.retention_months('Rejected registrations');
  if m is not null then
    insert into public.retention_candidates (category, action, record_table, record_id)
    select 'Rejected registrations', 'purge', 'taxpayers', t.id from public.taxpayers t
     where t.status = 'pending' and t.created_at < now() - make_interval(months => m)
    on conflict do nothing;
    get diagnostics n1 = row_count;
  end if;

  m := public.retention_months('Taxpayer identity records');
  if m is not null then
    insert into public.retention_candidates (category, action, record_table, record_id)
    select 'Taxpayer identity records', 'anonymise', 'taxpayers', t.id from public.taxpayers t
     where t.status = 'closed' and t.display_name <> 'Anonymised taxpayer'
       and greatest(t.updated_at,
             coalesce((select max(r.updated_at) from public.returns r where r.taxpayer_id = t.id), t.updated_at),
             coalesce((select max(p.created_at) from public.payments p where p.taxpayer_id = t.id), t.updated_at)) < now() - make_interval(months => m)
    on conflict do nothing;
    get diagnostics n2 = row_count;
  end if;
  return n1 + n2;
end;
$$;

create function public.retention_decide(p_actor uuid, p_ids uuid[], p_approve boolean)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare n integer;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  if public.case_role(p_actor) <> 'dpo' then raise exception 'not_dpo'; end if;
  update public.retention_candidates
     set status = case when p_approve then 'approved' else 'rejected' end, decided_by = p_actor, decided_at = now()
   where id = any (p_ids) and status = 'flagged';
  get diagnostics n = row_count;
  return n;
end;
$$;

-- consent_events is append-only except for an approved retention purge in the same transaction.
create or replace function public.consent_events_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and current_setting('app.retention_purge', true) = 'on' then return old; end if;
  raise exception '% is append-only', tg_table_name using errcode = '42501';
end;
$$;
drop trigger consent_events_no_update_delete on public.consent_events;
create trigger consent_events_no_update_delete before update or delete on public.consent_events
  for each row execute function public.consent_events_guard();

-- Carries out approved candidates. Re-checks each one, so a record that changed since flagging is skipped.
create function public.retention_execute(p_actor uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.retention_candidates;
  t public.taxpayers;
  n integer := 0;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  if public.case_role(p_actor) <> 'dpo' then raise exception 'not_dpo'; end if;
  perform set_config('app.retention_purge', 'on', true);
  for c in select * from public.retention_candidates where status = 'approved' for update loop
    select * into t from public.taxpayers where id = c.record_id for update;
    if not found then
      update public.retention_candidates set status = 'done', done_at = now() where id = c.id;
      continue;
    end if;
    if c.action = 'purge' and t.status = 'pending' then
      delete from public.consent_events where taxpayer_id = t.id;
      delete from public.consents where taxpayer_id = t.id;
      delete from public.notices where taxpayer_id = t.id;
      delete from public.taxpayers where id = t.id;
      if t.user_id is not null then delete from auth.users where id = t.user_id; end if;
    elsif c.action = 'anonymise' and t.status = 'closed' then
      update public.taxpayers set
        user_id = null, display_name = 'Anonymised taxpayer', business_name = null, tin = 'ANON-' || left(t.id::text, 8),
        nin_enc = null, nin_bidx = null, nin_hint = null, bvn_enc = null, bvn_bidx = null, bvn_hint = null,
        phone_enc = null, phone_bidx = null, phone_hint = null, email_enc = null, email_bidx = null, email_hint = null,
        rc_enc = null, rc_bidx = null, rc_hint = null, address_enc = null, address_hint = null, dob_enc = null, dob_hint = null,
        restriction_reason = null
       where id = t.id;
      if t.user_id is not null then delete from auth.users where id = t.user_id; end if;
    else
      update public.retention_candidates set status = 'rejected', decided_at = now() where id = c.id; -- no longer eligible
      continue;
    end if;
    update public.retention_candidates set status = 'done', done_at = now() where id = c.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;

revoke all on function public.dpo_save(uuid, text, uuid, jsonb), public.dsr_extend(uuid, uuid, text), public.acknowledge_alert(uuid, uuid),
  public.retention_flag(), public.retention_decide(uuid, uuid[], boolean), public.retention_execute(uuid),
  public.next_breach_reference(), public.next_dpia_reference(), public.retention_months(text)
  from public, anon, authenticated;
grant execute on function public.dpo_save(uuid, text, uuid, jsonb), public.dsr_extend(uuid, uuid, text), public.acknowledge_alert(uuid, uuid),
  public.retention_flag(), public.retention_decide(uuid, uuid[], boolean), public.retention_execute(uuid),
  public.next_breach_reference(), public.next_dpia_reference()
  to service_role;

-- Daily flagging job.
create extension if not exists pg_cron;
select cron.unschedule(jobid) from cron.job where jobname = 'girs-retention-flag';
select cron.schedule('girs-retention-flag', '15 2 * * *', $$select public.retention_flag()$$);

-- ---------------------------------------------------------------------------
-- Compliance metrics for the dashboard and the report [FR-DPO-01, FR-DPO-08]
-- ---------------------------------------------------------------------------

create function public.compliance_metrics()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  staff_total integer;
  staff_mfa integer;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' and not public.is_dpo() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select count(*) into staff_total from public.user_roles where role in ('tax_officer', 'supervisor', 'dpo', 'system_admin');
  select count(distinct ur.user_id) into staff_mfa from public.user_roles ur
    join auth.mfa_factors f on f.user_id = ur.user_id and f.status = 'verified'
   where ur.role in ('tax_officer', 'supervisor', 'dpo', 'system_admin');
  return jsonb_build_object(
    'generatedAt', now(),
    'taxpayers', (select count(*) from public.taxpayers where status in ('active', 'restricted')),
    'dsr', jsonb_build_object(
      'open', (select count(*) from public.dsr_requests where status in ('pending', 'in_review')),
      'overdue', (select count(*) from public.dsr_requests where status in ('pending', 'in_review') and coalesce(extended_until, due_at) < now()),
      'closed', (select count(*) from public.dsr_requests where status in ('completed', 'rejected')),
      'closedOnTime', (select count(*) from public.dsr_requests where status in ('completed', 'rejected') and completed_at <= coalesce(extended_until, due_at)),
      'byType', coalesce((select jsonb_object_agg(request_type, n) from (select request_type, count(*) n from public.dsr_requests group by 1) x), '{}'::jsonb)),
    'breaches', jsonb_build_object(
      'thisYear', (select count(*) from public.breaches where detected_at >= date_trunc('year', now())),
      'open', (select count(*) from public.breaches where status in ('investigating', 'contained')),
      'overdueNotification', (select count(*) from public.breaches where status in ('investigating', 'contained') and detected_at < now() - interval '72 hours'),
      'notifiedLate', (select count(*) from public.breaches where ndpc_notified_at > detected_at + interval '72 hours')),
    'consents', coalesce((select jsonb_agg(jsonb_build_object('purpose', cp.key, 'label', cp.label, 'required', cp.required,
        'granted', (select count(*) from public.consents c where c.purpose = cp.key and c.granted)) order by cp.sort_order)
      from public.consent_purposes cp), '[]'::jsonb),
    'dpias', jsonb_build_object(
      'total', (select count(*) from public.dpias),
      'highRiskUnapproved', (select count(*) from public.dpias where risk = 'high' and status <> 'approved')),
    'ropaEntries', (select count(*) from public.processing_activities),
    'processors', (select count(*) from public.processors),
    'processorsWithoutDpa', (select count(*) from public.processors where not dpa_signed),
    'retentionPending', (select count(*) from public.retention_candidates where status in ('flagged', 'approved')),
    'alertsOpen', (select count(*) from public.security_alerts where acknowledged_at is null),
    'staff', jsonb_build_object('total', staff_total, 'withMfa', staff_mfa)
  );
end;
$$;
revoke all on function public.compliance_metrics() from public, anon;
grant execute on function public.compliance_metrics() to authenticated, service_role;
