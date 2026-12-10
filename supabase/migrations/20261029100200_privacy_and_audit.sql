-- Phase 2 (3/3): privacy registers, tamper-evident audit log, data catalog
-- SRS: Section 8, SR-02, SR-03, SR-04, SR-07, SR-08, PR-19. Rules 1, 5, 6.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Privacy and compliance tables
-- ---------------------------------------------------------------------------

create table public.consents (
  id uuid primary key default gen_random_uuid(),
  taxpayer_id uuid not null references public.taxpayers (id),
  purpose text not null,
  required boolean not null default false,
  granted boolean not null,
  notice_version text not null,                 -- privacy notice version shown when consent was given
  given_at timestamptz,
  withdrawn_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (taxpayer_id, purpose)
);
create trigger consents_touch_updated_at before update on public.consents
  for each row execute function public.touch_updated_at();

create table public.dsr_requests (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  taxpayer_id uuid not null references public.taxpayers (id),
  request_type text not null
    check (request_type in ('access', 'rectification', 'erasure', 'restriction', 'objection', 'portability')),
  status text not null default 'pending' check (status in ('pending', 'in_review', 'completed', 'rejected')),
  details text,
  submitted_at timestamptz not null default now(),
  due_at timestamptz not null default (now() + interval '30 days'),
  extended_until timestamptz,                   -- one documented extension (Phase 8)
  completed_at timestamptz,
  handled_by uuid references auth.users (id),
  response_note text
);

-- Append-only record of every reveal of full PII (Rule 4). Shown to the data subject by role and purpose.
create table public.access_log (
  id bigint generated always as identity primary key,
  taxpayer_id uuid not null references public.taxpayers (id),
  actor_id uuid,
  actor_role text not null,
  purpose text not null,
  case_ref text,
  fields text[] not null,                       -- names of the fields revealed, never their values
  created_at timestamptz not null default now()
);

create table public.breaches (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  title text not null,
  description text,
  detected_at timestamptz not null,             -- starts the 72-hour NDPC clock
  severity text not null check (severity in ('low', 'medium', 'high', 'critical')),
  records_affected integer not null default 0 check (records_affected >= 0),
  status text not null default 'investigating'
    check (status in ('investigating', 'contained', 'notified', 'closed')),
  ndpc_notified_at timestamptz,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);

create table public.dpias (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  project text not null,
  owner_unit text not null,
  risk text not null check (risk in ('low', 'medium', 'high')),
  status text not null default 'draft' check (status in ('draft', 'in_review', 'approved')),
  assessed_on date,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);

create table public.processing_activities (
  id uuid primary key default gen_random_uuid(),
  activity text not null unique,
  purpose text not null,
  lawful_basis text not null,
  data_categories text not null,
  recipients text not null,
  transfer_note text not null default 'None',
  created_at timestamptz not null default now()
);

-- Record of processing (ROPA). Organisation records, not personal data.
insert into public.processing_activities (activity, purpose, lawful_basis, data_categories, recipients, transfer_note) values
  ('Taxpayer registration & TIN issuance', 'Identify taxpayers', 'Legal obligation', 'Name, NIN, BVN, address', 'JTB, NIMC', 'None'),
  ('Tax assessment', 'Determine liability', 'Public task', 'Income, returns', 'Internal', 'None'),
  ('e-Payment processing', 'Collect revenue', 'Contract / legal', 'Payment ref, amount', 'Payment gateway, banks', 'None'),
  ('Deadline reminders', 'Taxpayer engagement', 'Consent', 'Phone, email', 'SMS provider', 'None'),
  ('Hosting on Supabase Cloud', 'Business continuity and service delivery', 'Legitimate interest',
   'All system data (PII field-encrypted)', 'Supabase (processor), eu-north-1 Stockholm',
   'Cross-border transfer outside Nigeria (PR-17): basis to be approved by the DPO');

-- ---------------------------------------------------------------------------
-- Append-only guard shared by audit_log and access_log
-- ---------------------------------------------------------------------------

create function public.forbid_modification()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% is append-only', tg_table_name using errcode = '42501';
end;
$$;

create trigger access_log_no_update_delete
  before update or delete on public.access_log
  for each row execute function public.forbid_modification();
create trigger access_log_no_truncate
  before truncate on public.access_log
  for each statement execute function public.forbid_modification();

-- ---------------------------------------------------------------------------
-- Hash-chained audit log [SR-07, SR-08]
-- ---------------------------------------------------------------------------

create table public.audit_log (
  seq bigint primary key,
  at timestamptz not null,
  actor_id uuid,
  actor_role text,
  action text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  table_name text not null,
  record_id text,
  changed_columns text[],
  old_data jsonb,                               -- PII columns (_enc, _bidx, _hint) are stripped (Rule 6)
  new_data jsonb,
  prev_hash text not null,
  row_hash text not null
);

create function public.audit_row_hash(r public.audit_log)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(
    extensions.digest(
      concat_ws('|',
        r.seq::text,
        to_char(r.at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'),
        coalesce(r.actor_id::text, ''),
        coalesce(r.actor_role, ''),
        r.action,
        r.table_name,
        coalesce(r.record_id, ''),
        coalesce(array_to_string(r.changed_columns, ','), ''),
        coalesce(r.old_data::text, ''),
        coalesce(r.new_data::text, ''),
        r.prev_hash),
      'sha256'),
    'hex')
$$;

-- Serialises inserts so the chain has one total order.
create function public.audit_log_chain()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  last_seq bigint;
  last_hash text;
begin
  perform pg_advisory_xact_lock(hashtext('public.audit_log'));
  select seq, row_hash into last_seq, last_hash from public.audit_log order by seq desc limit 1;
  new.seq := coalesce(last_seq, 0) + 1;
  new.at := clock_timestamp();
  new.prev_hash := coalesce(last_hash, repeat('0', 64));
  new.row_hash := public.audit_row_hash(new);
  return new;
end;
$$;

create trigger audit_log_chain_insert
  before insert on public.audit_log
  for each row execute function public.audit_log_chain();
create trigger audit_log_no_update_delete
  before update or delete on public.audit_log
  for each row execute function public.forbid_modification();
create trigger audit_log_no_truncate
  before truncate on public.audit_log
  for each statement execute function public.forbid_modification();

create function public.audit_strip_pii(j jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case when j is null then null
    else (select coalesce(jsonb_object_agg(key, value), '{}'::jsonb)
            from jsonb_each(j) where key !~ '(_enc|_bidx|_hint)$') end
$$;

-- Generic row trigger. Argument 0 is the primary-key column holding the record id.
-- Edge Functions acting for a user can set `app.actor_id` for the transaction.
create function public.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_j jsonb;
  new_j jsonb;
  changed text[];
begin
  if tg_op in ('UPDATE', 'DELETE') then old_j := to_jsonb(old); end if;
  if tg_op in ('INSERT', 'UPDATE') then new_j := to_jsonb(new); end if;

  if tg_op = 'UPDATE' then
    select coalesce(array_agg(n.key order by n.key), '{}') into changed
      from jsonb_each(new_j) n where n.value is distinct from (old_j -> n.key);
    if changed = '{}' then return null; end if;   -- no-op updates are not logged
  end if;

  insert into public.audit_log (actor_id, actor_role, action, table_name, record_id, changed_columns, old_data, new_data)
  values (
    coalesce((select auth.uid()), nullif(current_setting('app.actor_id', true), '')::uuid),
    public.current_app_role()::text,
    tg_op,
    tg_table_name,
    coalesce(new_j ->> tg_argv[0], old_j ->> tg_argv[0]),
    changed,
    public.audit_strip_pii(old_j),
    public.audit_strip_pii(new_j)
  );
  return null;
end;
$$;

-- Walks the chain and reports the first broken row. A missing row shows up as a gap in `seq`.
create function public.verify_audit_chain()
returns table (ok boolean, checked bigint, first_bad_seq bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r public.audit_log;
  expected_prev text := repeat('0', 64);
  n bigint := 0;
  bad bigint;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role'
     and not (public.current_app_role() in ('dpo', 'system_admin') and public.has_aal2()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  for r in select * from public.audit_log order by seq loop
    n := n + 1;
    if r.seq <> n or r.prev_hash <> expected_prev or r.row_hash <> public.audit_row_hash(r) then
      bad := r.seq;
      exit;
    end if;
    expected_prev := r.row_hash;
  end loop;

  return query select bad is null, n, bad;
end;
$$;

revoke execute on function public.verify_audit_chain() from public, anon;
grant execute on function public.verify_audit_chain() to authenticated, service_role;

-- Attach the audit trigger to every table holding sensitive or legally relevant data.
do $$
declare
  t record;
begin
  for t in
    select * from (values
      ('taxpayers', 'id'), ('business_agents', 'id'), ('returns', 'id'), ('documents', 'id'),
      ('assessments', 'id'), ('payments', 'id'), ('tccs', 'id'), ('consents', 'id'),
      ('dsr_requests', 'id'), ('breaches', 'id'), ('dpias', 'id'), ('processing_activities', 'id'),
      ('tax_rules', 'id'), ('retention_rules', 'id'),
      ('profiles', 'id'), ('user_roles', 'user_id'), ('staff_assignments', 'user_id')
    ) as v (tbl, pk)
  loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I
         for each row execute function public.audit_row_change(%L)',
      'audit_' || t.tbl, t.tbl, t.pk);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.consents enable row level security;
alter table public.dsr_requests enable row level security;
alter table public.access_log enable row level security;
alter table public.breaches enable row level security;
alter table public.dpias enable row level security;
alter table public.processing_activities enable row level security;
alter table public.audit_log enable row level security;

revoke all on public.consents, public.dsr_requests, public.access_log, public.breaches,
  public.dpias, public.processing_activities, public.audit_log from anon, authenticated;

grant select on public.consents, public.dsr_requests, public.breaches, public.dpias,
  public.processing_activities, public.audit_log to authenticated;
-- Data subjects see who accessed their data by role and purpose; never staff identities (PR-12).
grant select (id, taxpayer_id, actor_role, purpose, created_at) on public.access_log to authenticated;

create policy consents_select_own on public.consents for select to authenticated
  using (taxpayer_id in (select public.my_taxpayer_ids()));
create policy consents_select_dpo on public.consents for select to authenticated
  using (public.is_dpo());

create policy dsr_select_own on public.dsr_requests for select to authenticated
  using (taxpayer_id in (select public.my_taxpayer_ids()));
create policy dsr_select_dpo on public.dsr_requests for select to authenticated
  using (public.is_dpo());

create policy access_log_select_own on public.access_log for select to authenticated
  using (taxpayer_id in (select public.my_taxpayer_ids()));
create policy access_log_select_dpo on public.access_log for select to authenticated
  using (public.is_dpo());

create policy breaches_select_dpo on public.breaches for select to authenticated using (public.is_dpo());
create policy dpias_select_dpo on public.dpias for select to authenticated using (public.is_dpo());
create policy processing_activities_select_dpo on public.processing_activities
  for select to authenticated using (public.is_dpo());

create policy audit_log_select_oversight on public.audit_log for select to authenticated
  using (public.is_dpo() or public.is_system_admin());

-- ---------------------------------------------------------------------------
-- Data catalog (PR-19): purpose, lawful basis and retention recorded on each personal-data column.
-- ---------------------------------------------------------------------------

comment on column public.taxpayers.tin is 'purpose=Unique taxpayer identifier; basis=Legal obligation; retention=6 years after last activity';
comment on column public.taxpayers.display_name is 'purpose=Identify the taxpayer on notices and screens; basis=Legal obligation; retention=6 years after last activity';
comment on column public.taxpayers.lga is 'purpose=Route work to the right revenue office and scope staff access; basis=Public task; retention=6 years after last activity';
comment on column public.taxpayers.nin_enc is 'purpose=Verify identity and prevent duplicate TINs; basis=Legal obligation; retention=6 years after last activity; protection=AES-256-GCM, blind index nin_bidx, hint nin_hint';
comment on column public.taxpayers.bvn_enc is 'purpose=Match bank-transfer payments (optional); basis=Consent; retention=Until consent withdrawn; protection=AES-256-GCM, blind index bvn_bidx, hint bvn_hint';
comment on column public.taxpayers.phone_enc is 'purpose=OTP verification and deadline reminders; basis=Legal obligation (OTP), Consent (reminders); retention=6 years after last activity; protection=AES-256-GCM, blind index phone_bidx, hint phone_hint';
comment on column public.taxpayers.email_enc is 'purpose=Account recovery and notices; basis=Legal obligation; retention=6 years after last activity; protection=AES-256-GCM, blind index email_bidx, hint email_hint';
comment on column public.taxpayers.rc_enc is 'purpose=Verify a business with CAC; basis=Legal obligation; retention=6 years after last activity; protection=AES-256-GCM, blind index rc_bidx, hint rc_hint';
comment on column public.taxpayers.address_enc is 'purpose=Locate the taxpayer and serve notices; basis=Legal obligation; retention=6 years after last activity; protection=AES-256-GCM';
comment on column public.taxpayers.dob_enc is 'purpose=Confirm age (18+) and identity; basis=Legal obligation; retention=6 years after last activity; protection=AES-256-GCM';
comment on column public.payments.amount_kobo is 'purpose=Record tax collected; basis=Legal obligation; retention=6 years';
comment on column public.access_log.purpose is 'purpose=Show data subjects why their data was accessed; basis=Legal obligation (accountability); retention=3 years';

create view public.data_catalog with (security_invoker = true) as
  select c.relname::text as table_name,
         a.attname::text as column_name,
         d.description as description
  from pg_catalog.pg_description d
  join pg_catalog.pg_class c on c.oid = d.objoid and c.relkind = 'r'
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
  join pg_catalog.pg_attribute a on a.attrelid = c.oid and a.attnum = d.objsubid
  where d.objsubid > 0 and d.description like 'purpose=%';

revoke all on public.data_catalog from anon;
grant select on public.data_catalog to authenticated;
