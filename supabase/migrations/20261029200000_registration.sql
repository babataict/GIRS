-- Phase 3: registration, identity, TIN and consent
-- SRS: FR-REG-01 to 08, PR-03, PR-04, PR-08, UC-01. Rules 1, 3, 6.

-- ---------------------------------------------------------------------------
-- Privacy notice versions and consent purposes
-- ---------------------------------------------------------------------------

create table public.privacy_notice_versions (
  version text primary key,
  effective_from date not null,
  summary text not null,
  is_current boolean not null default false,
  created_at timestamptz not null default now()
);
-- Exactly one current notice at a time.
create unique index privacy_notice_one_current on public.privacy_notice_versions (is_current) where is_current;

create table public.consent_purposes (
  key text primary key,
  label text not null,
  required boolean not null default false,
  sort_order smallint not null default 0
);

insert into public.privacy_notice_versions (version, effective_from, summary, is_current)
values ('1.0', date '2026-10-29', 'Initial privacy notice for GIRS e-Tax.', true);

insert into public.consent_purposes (key, label, required, sort_order) values
  ('identity_processing', 'Processing of identity data (NIN/BVN/CAC) to verify the taxpayer and generate the TIN', true, 1),
  ('privacy_notice_ack', 'Privacy Notice read and understood', true, 2),
  ('reminders', 'SMS & email reminders for tax deadlines', false, 3),
  ('research', 'Use of anonymised data for revenue research & statistics', false, 4),
  ('jtb_sharing', 'Sharing data with FIRS for Joint Tax Board reconciliation', false, 5),
  ('marketing', 'Marketing of new GIRS e-services', false, 6);

alter table public.privacy_notice_versions enable row level security;
alter table public.consent_purposes enable row level security;
revoke all on public.privacy_notice_versions, public.consent_purposes from anon, authenticated;
grant select on public.privacy_notice_versions, public.consent_purposes to anon, authenticated;
create policy privacy_notice_versions_read on public.privacy_notice_versions for select to anon, authenticated using (true);
create policy consent_purposes_read on public.consent_purposes for select to anon, authenticated using (true);

-- ---------------------------------------------------------------------------
-- "Why we need this" tooltips come from the data catalog, which is public (no personal data in it).
-- ---------------------------------------------------------------------------

grant select on public.data_catalog to anon;

-- ---------------------------------------------------------------------------
-- Accounts that registered but have not yet verified their OTP
-- ---------------------------------------------------------------------------

alter table public.taxpayers drop constraint taxpayers_status_check;
alter table public.taxpayers add constraint taxpayers_status_check
  check (status in ('pending', 'active', 'restricted', 'closed'));

-- One-time codes. Only an HMAC of the code is stored. Service role only: no grants, no policies.
create table public.registration_otps (
  user_id uuid primary key references auth.users (id) on delete cascade,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts smallint not null default 0,
  last_sent_at timestamptz not null default now()
);
alter table public.registration_otps enable row level security;
revoke all on public.registration_otps from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Atomic registration. PII arrives already encrypted from the Edge Function.
-- Callable by the service role only.
-- ---------------------------------------------------------------------------

create function public.register_taxpayer(
  p_user_id uuid,
  p_taxpayer jsonb,
  p_consents jsonb,
  p_notice_version text,
  p_otp_hash text,
  p_otp_expires timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  tid uuid;
begin
  if not exists (select 1 from public.privacy_notice_versions where version = p_notice_version and is_current) then
    raise exception 'notice_outdated' using errcode = 'P0001';
  end if;

  insert into public.taxpayers (
    user_id, tin, taxpayer_type, lga, status, display_name, business_name,
    nin_enc, nin_bidx, nin_hint, bvn_enc, bvn_bidx, bvn_hint,
    phone_enc, phone_bidx, phone_hint, email_enc, email_bidx, email_hint,
    rc_enc, rc_bidx, rc_hint, address_enc, address_hint, dob_enc, dob_hint
  )
  select
    p_user_id, x.tin, x.taxpayer_type, x.lga, 'pending', x.display_name, x.business_name,
    x.nin_enc, x.nin_bidx, x.nin_hint, x.bvn_enc, x.bvn_bidx, x.bvn_hint,
    x.phone_enc, x.phone_bidx, x.phone_hint, x.email_enc, x.email_bidx, x.email_hint,
    x.rc_enc, x.rc_bidx, x.rc_hint, x.address_enc, x.address_hint, x.dob_enc, x.dob_hint
  from jsonb_to_record(p_taxpayer) as x(
    tin text, taxpayer_type text, lga text, display_name text, business_name text,
    nin_enc text, nin_bidx text, nin_hint text, bvn_enc text, bvn_bidx text, bvn_hint text,
    phone_enc text, phone_bidx text, phone_hint text, email_enc text, email_bidx text, email_hint text,
    rc_enc text, rc_bidx text, rc_hint text, address_enc text, address_hint text, dob_enc text, dob_hint text
  )
  returning id into tid;

  -- Every consent purpose gets a row, granted or not, tied to the notice version shown (PR-08).
  insert into public.consents (taxpayer_id, purpose, required, granted, notice_version, given_at)
  select tid, cp.key, cp.required, coalesce(c.granted, false), p_notice_version,
         case when coalesce(c.granted, false) then now() end
  from public.consent_purposes cp
  left join jsonb_to_recordset(p_consents) as c(purpose text, granted boolean) on c.purpose = cp.key;

  -- A business account is operated by an agent linked to the business record.
  if (p_taxpayer ->> 'taxpayer_type') = 'business' then
    update public.user_roles set role = 'business_agent' where user_id = p_user_id;
    insert into public.business_agents (business_taxpayer_id, agent_user_id) values (tid, p_user_id);
  end if;

  insert into public.registration_otps (user_id, code_hash, expires_at)
  values (p_user_id, p_otp_hash, p_otp_expires);

  return tid;
end;
$$;

revoke all on function public.register_taxpayer(uuid, jsonb, jsonb, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.register_taxpayer(uuid, jsonb, jsonb, text, text, timestamptz) to service_role;
