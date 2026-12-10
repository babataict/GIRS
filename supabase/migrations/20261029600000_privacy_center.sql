-- Phase 7: Privacy Center and data subject rights
-- SRS: FR-PRIV-01 to 07, PR-10 to PR-14, UC-07, UC-08. Rules 1, 3, 4, 5, 6.
-- Clients only read. Every write goes through a service-role function called by an Edge Function.

-- ---------------------------------------------------------------------------
-- Consent history [FR-PRIV-01]: every change of a consent is recorded, append-only.
-- ---------------------------------------------------------------------------

create table public.consent_events (
  id bigint generated always as identity primary key,
  taxpayer_id uuid not null references public.taxpayers (id),
  purpose text not null,
  granted boolean not null,
  notice_version text not null,
  created_at timestamptz not null default now()
);
create index consent_events_taxpayer on public.consent_events (taxpayer_id, created_at desc);

create trigger consent_events_no_update_delete before update or delete on public.consent_events
  for each row execute function public.forbid_modification();
create trigger consent_events_no_truncate before truncate on public.consent_events
  for each statement execute function public.forbid_modification();

create function public.consents_record_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.granted = old.granted then return null; end if;
  end if;
  insert into public.consent_events (taxpayer_id, purpose, granted, notice_version)
  values (new.taxpayer_id, new.purpose, new.granted, new.notice_version);
  return null;
end;
$$;
create trigger consents_history after insert or update of granted on public.consents
  for each row execute function public.consents_record_event();

-- Existing consents become the first entry of their history.
insert into public.consent_events (taxpayer_id, purpose, granted, notice_version, created_at)
select taxpayer_id, purpose, granted, notice_version, coalesce(given_at, created_at) from public.consents;

alter table public.consent_events enable row level security;
revoke all on public.consent_events from anon, authenticated;
grant select on public.consent_events to authenticated;
create policy consent_events_select_own on public.consent_events for select to authenticated
  using (taxpayer_id in (select public.my_taxpayer_ids()));
create policy consent_events_select_dpo on public.consent_events for select to authenticated
  using (public.is_dpo());

-- True while the taxpayer's consent for a purpose is in force. Optional processing must ask this first.
create function public.consent_granted(p_taxpayer uuid, p_purpose text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select coalesce((select granted from public.consents where taxpayer_id = p_taxpayer and purpose = p_purpose), false) $$;
revoke all on function public.consent_granted(uuid, text) from public, anon, authenticated;
grant execute on function public.consent_granted(uuid, text) to service_role;

-- The only way a deadline reminder reaches a taxpayer. Without the `reminders` consent nothing is created,
-- so a withdrawal stops the processing at once. Returns whether the reminder was queued.
create function public.queue_reminder(p_taxpayer uuid, p_title text, p_body text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.consent_granted(p_taxpayer, 'reminders') then return false; end if;
  insert into public.notices (taxpayer_id, kind, title, body) values (p_taxpayer, 'reminder', p_title, p_body);
  return true;
end;
$$;
revoke all on function public.queue_reminder(uuid, text, text) from public, anon, authenticated;
grant execute on function public.queue_reminder(uuid, text, text) to service_role;

-- Give or withdraw an optional consent. Takes effect in the same transaction.
create function public.set_consent(p_actor uuid, p_purpose text, p_granted boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  tp uuid;
  c public.consents;
  v text;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  select t.id into tp from public.taxpayers t
   where t.user_id = p_actor
      or t.id in (select ba.business_taxpayer_id from public.business_agents ba where ba.agent_user_id = p_actor and ba.status = 'active')
   limit 1;
  if tp is null then raise exception 'not_found'; end if;
  select * into c from public.consents where taxpayer_id = tp and purpose = p_purpose for update;
  if not found then raise exception 'not_found'; end if;
  if c.required then raise exception 'required_consent'; end if;
  if c.granted = p_granted then return; end if;
  select version into v from public.privacy_notice_versions where is_current;
  update public.consents
     set granted = p_granted, notice_version = coalesce(v, notice_version),
         given_at = case when p_granted then now() else given_at end,
         withdrawn_at = case when p_granted then null else now() end
   where id = c.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Re-authentication codes for sensitive actions (DSR submission, data export) [FR-PRIV-02]
-- Only an HMAC of the code is stored; delivery is mocked like registration (OTP_MODE).
-- ---------------------------------------------------------------------------

create table public.reauth_otps (
  user_id uuid not null references auth.users (id) on delete cascade,
  purpose text not null check (purpose in ('dsr', 'export')),
  code_hash text not null,
  expires_at timestamptz not null,
  attempts smallint not null default 0,
  last_sent_at timestamptz not null default now(),
  primary key (user_id, purpose)
);
alter table public.reauth_otps enable row level security;
revoke all on public.reauth_otps from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Data subject requests [FR-PRIV-02..05, UC-07]
-- ---------------------------------------------------------------------------

create sequence public.dsr_ref_seq start 1001;
alter table public.taxpayers
  add column restricted_at timestamptz,
  add column restriction_reason text;

-- One open request per type.
create unique index dsr_one_open_per_type on public.dsr_requests (taxpayer_id, request_type)
  where status in ('pending', 'in_review');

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
                             'refusal_reason', 'response_note', 'restriction_reason')) end
$$;

create function public.dsr_submit(p_actor uuid, p_type text, p_details text)
returns table (id uuid, reference text, due_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  tp uuid;
  rid uuid;
  ref text;
  due timestamptz;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  select t.id into tp from public.taxpayers t
   where t.user_id = p_actor
      or t.id in (select ba.business_taxpayer_id from public.business_agents ba where ba.agent_user_id = p_actor and ba.status = 'active')
   limit 1;
  if tp is null then raise exception 'not_found'; end if;
  ref := 'DSR-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.dsr_ref_seq')::text, 4, '0');
  insert into public.dsr_requests (reference, taxpayer_id, request_type, details)
  values (ref, tp, p_type, p_details)
  returning public.dsr_requests.id, public.dsr_requests.due_at into rid, due;
  return query select rid, ref, due;
end;
$$;

-- DPO actions. Erasure of tax records becomes restriction with an explanation (retention duty) [FR-PRIV-04].
create function public.dsr_decide(p_actor uuid, p_request uuid, p_action text, p_note text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.dsr_requests;
  expl text;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  if public.case_role(p_actor) <> 'dpo' then raise exception 'not_dpo'; end if;
  select * into r from public.dsr_requests where id = p_request for update;
  if not found then raise exception 'not_found'; end if;
  if r.status in ('completed', 'rejected') then raise exception 'invalid_state'; end if;

  if p_action = 'review' then
    update public.dsr_requests set status = 'in_review', handled_by = p_actor where id = r.id;
    return 'in_review';
  end if;

  if p_action = 'reject' then
    if coalesce(char_length(p_note), 0) < 5 then raise exception 'note_required'; end if;
    update public.dsr_requests set status = 'rejected', handled_by = p_actor, completed_at = now(), response_note = p_note where id = r.id;
    insert into public.notices (taxpayer_id, kind, title, body)
    values (r.taxpayer_id, 'dsr', 'Your request was decided', 'Request ' || r.reference || ' was not granted. Open the Privacy Center to see why.');
    return 'rejected';
  end if;

  if p_action <> 'complete' then raise exception 'invalid_action'; end if;

  if r.request_type = 'erasure' then
    -- Tax records must be kept (6 years). Optional data is removed and the account is restricted instead.
    expl := 'Your tax records must be kept for 6 years under tax law, so they were not deleted. Processing of your account is now restricted, optional data (BVN) was removed and optional consents were withdrawn.';
    update public.taxpayers
       set status = 'restricted', restricted_at = now(), restriction_reason = 'Erasure request ' || r.reference,
           bvn_enc = null, bvn_bidx = null, bvn_hint = null
     where id = r.taxpayer_id and status <> 'closed';
    update public.consents set granted = false, withdrawn_at = now() where taxpayer_id = r.taxpayer_id and not required and granted;
    p_note := coalesce(nullif(p_note, ''), expl);
  elsif r.request_type = 'restriction' then
    update public.taxpayers
       set status = 'restricted', restricted_at = now(), restriction_reason = 'Restriction request ' || r.reference
     where id = r.taxpayer_id and status = 'active';
  elsif r.request_type = 'objection' then
    update public.consents set granted = false, withdrawn_at = now() where taxpayer_id = r.taxpayer_id and not required and granted;
  end if;
  -- access, portability and rectification are fulfilled before completion (export, or a corrected profile).

  update public.dsr_requests set status = 'completed', handled_by = p_actor, completed_at = now(), response_note = p_note where id = r.id;
  insert into public.notices (taxpayer_id, kind, title, body)
  values (r.taxpayer_id, 'dsr', 'Your request was completed', 'Request ' || r.reference || ' was completed. Open the Privacy Center for the response.');
  return 'completed';
end;
$$;

-- Rectification: the DPO supplies corrected values, already encrypted by the Edge Function. Only whitelisted columns change.
create function public.dsr_apply_rectification(p_actor uuid, p_request uuid, p_cols jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare r public.dsr_requests;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  if public.case_role(p_actor) <> 'dpo' then raise exception 'not_dpo'; end if;
  select * into r from public.dsr_requests where id = p_request for update;
  if not found then raise exception 'not_found'; end if;
  if r.request_type <> 'rectification' or r.status in ('completed', 'rejected') then raise exception 'invalid_state'; end if;
  update public.taxpayers t set
    phone_enc = coalesce(p_cols ->> 'phone_enc', t.phone_enc), phone_bidx = coalesce(p_cols ->> 'phone_bidx', t.phone_bidx), phone_hint = coalesce(p_cols ->> 'phone_hint', t.phone_hint),
    email_enc = coalesce(p_cols ->> 'email_enc', t.email_enc), email_bidx = coalesce(p_cols ->> 'email_bidx', t.email_bidx), email_hint = coalesce(p_cols ->> 'email_hint', t.email_hint),
    address_enc = coalesce(p_cols ->> 'address_enc', t.address_enc), address_hint = coalesce(p_cols ->> 'address_hint', t.address_hint),
    dob_enc = coalesce(p_cols ->> 'dob_enc', t.dob_enc), dob_hint = coalesce(p_cols ->> 'dob_hint', t.dob_hint)
   where t.id = r.taxpayer_id;
end;
$$;

-- Completes an open access or portability request once the taxpayer has received their export.
create function public.dsr_export_delivered(p_actor uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare n integer;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  update public.dsr_requests r
     set status = 'completed', completed_at = now(), response_note = 'Your data export was delivered through the Privacy Center.'
   where r.request_type in ('access', 'portability') and r.status in ('pending', 'in_review')
     and r.taxpayer_id in (select t.id from public.taxpayers t where t.user_id = p_actor
                           union select ba.business_taxpayer_id from public.business_agents ba where ba.agent_user_id = p_actor and ba.status = 'active');
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.set_consent(uuid, text, boolean), public.dsr_submit(uuid, text, text),
  public.dsr_decide(uuid, uuid, text, text), public.dsr_export_delivered(uuid), public.dsr_apply_rectification(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.set_consent(uuid, text, boolean), public.dsr_submit(uuid, text, text),
  public.dsr_decide(uuid, uuid, text, text), public.dsr_export_delivered(uuid), public.dsr_apply_rectification(uuid, uuid, jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- Private bucket for data exports; no client policies, signed URLs only [FR-PRIV-05]
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('data-exports', 'data-exports', false, 10485760, array['application/json', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 10485760, allowed_mime_types = array['application/json', 'application/pdf'];
