-- Phase 2 (2/3): taxpayers and money tables
-- SRS: Section 8, SR-02, SR-03, SR-04. Rules 1, 3, 7, 8.
--
-- PII columns follow one pattern: <field>_enc  = AES-256-GCM ciphertext (written only by Edge Functions)
--                                 <field>_bidx = HMAC-SHA256 blind index (searchable identifiers only)
--                                 <field>_hint = masked display value, so masking never needs decryption
-- No client role can select the _enc or _bidx columns (column grants below).

-- ---------------------------------------------------------------------------
-- Taxpayers
-- ---------------------------------------------------------------------------

create table public.taxpayers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users (id) on delete set null,
  tin text not null unique,
  taxpayer_type text not null check (taxpayer_type in ('individual', 'business')),
  lga text not null references public.lgas (name),
  status text not null default 'active' check (status in ('active', 'restricted', 'closed')),
  display_name text not null,
  business_name text,

  nin_enc text,       nin_bidx text,       nin_hint text,
  bvn_enc text,       bvn_bidx text,       bvn_hint text,
  phone_enc text,     phone_bidx text,     phone_hint text,
  email_enc text,     email_bidx text,     email_hint text,
  rc_enc text,        rc_bidx text,        rc_hint text,       -- CAC / RC number (businesses)
  address_enc text,                        address_hint text,
  dob_enc text,                            dob_hint text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- Duplicate detection (FR-REG) runs on the blind indexes.
  constraint taxpayers_nin_bidx_key unique (nin_bidx),
  constraint taxpayers_bvn_bidx_key unique (bvn_bidx),
  constraint taxpayers_phone_bidx_key unique (phone_bidx),
  constraint taxpayers_email_bidx_key unique (email_bidx),
  constraint taxpayers_rc_bidx_key unique (rc_bidx),
  -- A ciphertext without its hint (or vice versa) would break masking.
  check ((nin_enc is null) = (nin_hint is null)),
  check ((bvn_enc is null) = (bvn_hint is null)),
  check ((phone_enc is null) = (phone_hint is null)),
  check ((email_enc is null) = (email_hint is null))
);

create trigger taxpayers_touch_updated_at
  before update on public.taxpayers
  for each row execute function public.touch_updated_at();

create table public.business_agents (
  id uuid primary key default gen_random_uuid(),
  business_taxpayer_id uuid not null references public.taxpayers (id) on delete cascade,
  agent_user_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'revoked')),
  created_at timestamptz not null default now(),
  unique (business_taxpayer_id, agent_user_id)
);

-- ---------------------------------------------------------------------------
-- Access helpers for policies (security definer so they never recurse through RLS)
-- ---------------------------------------------------------------------------

-- Taxpayer records the caller owns, or acts for as an active business agent.
create function public.my_taxpayer_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select t.id from public.taxpayers t where t.user_id = (select auth.uid())
  union
  select ba.business_taxpayer_id from public.business_agents ba
   where ba.agent_user_id = (select auth.uid()) and ba.status = 'active'
$$;

-- Officers and supervisors, with MFA, within their assigned LGAs [SR-05, SR-06].
create function public.staff_can_see_taxpayer(tid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.current_app_role() in ('tax_officer', 'supervisor')
     and public.has_aal2()
     and exists (select 1 from public.taxpayers t where t.id = tid and public.has_lga_scope(t.lga))
$$;

create function public.is_dpo()
returns boolean
language sql
stable
set search_path = ''
as $$ select public.current_app_role() = 'dpo' and public.has_aal2() $$;

create function public.is_system_admin()
returns boolean
language sql
stable
set search_path = ''
as $$ select public.current_app_role() = 'system_admin' and public.has_aal2() $$;

revoke execute on function public.my_taxpayer_ids(), public.staff_can_see_taxpayer(uuid) from public, anon;
grant execute on function public.my_taxpayer_ids(), public.staff_can_see_taxpayer(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Returns, documents, assessments, payments, TCCs, notices
-- ---------------------------------------------------------------------------

create table public.returns (
  id uuid primary key default gen_random_uuid(),
  taxpayer_id uuid not null references public.taxpayers (id),
  tax_type_id text not null references public.tax_types (id),
  period_label text not null,
  declared_kobo bigint not null default 0 check (declared_kobo >= 0),
  status text not null default 'draft'
    check (status in ('draft', 'submitted', 'in_review', 'assessed', 'rejected')),
  ack_number text unique,
  submitted_at timestamptz,
  assigned_officer uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger returns_touch_updated_at before update on public.returns
  for each row execute function public.touch_updated_at();

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  taxpayer_id uuid not null references public.taxpayers (id),
  return_id uuid references public.returns (id),
  doc_type text not null,
  storage_path text not null unique,          -- random object name in a private bucket
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  sha256 text not null,
  scan_status text not null default 'pending' check (scan_status in ('pending', 'clean', 'infected')),
  uploaded_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);

create table public.assessments (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  taxpayer_id uuid not null references public.taxpayers (id),
  return_id uuid references public.returns (id),
  tax_type_id text not null references public.tax_types (id),
  period_label text not null,
  amount_kobo bigint not null check (amount_kobo >= 0),
  due_date date not null,
  status text not null default 'pending'
    check (status in ('pending', 'assessed', 'disputed', 'settled')),
  created_by uuid not null references auth.users (id),
  -- Rule 8: a person confirms every legal-effect decision, and never their own.
  approved_by uuid references auth.users (id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (approved_by is null or approved_by <> created_by),
  check ((approved_by is null) = (approved_at is null))
);
create trigger assessments_touch_updated_at before update on public.assessments
  for each row execute function public.touch_updated_at();

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  assessment_id uuid not null references public.assessments (id),
  taxpayer_id uuid not null references public.taxpayers (id),
  amount_kobo bigint not null check (amount_kobo > 0),
  method text not null check (method in ('card', 'bank_transfer', 'ussd')),
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed')),
  gateway_reference text unique,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.tccs (
  id uuid primary key default gen_random_uuid(),
  taxpayer_id uuid not null references public.taxpayers (id),
  certificate_no text unique,
  years_covered text not null,
  purpose text,
  status text not null default 'requested'
    check (status in ('requested', 'approved', 'refused', 'issued')),
  requested_at timestamptz not null default now(),
  decided_by uuid references auth.users (id),   -- Rule 8: who confirmed
  decided_at timestamptz,
  valid_until date,
  check ((decided_by is null) = (decided_at is null))
);

create table public.notices (
  id uuid primary key default gen_random_uuid(),
  taxpayer_id uuid not null references public.taxpayers (id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null,                             -- never PII or amounts for SMS copies (Rule 6)
  created_at timestamptz not null default now(),
  read_at timestamptz
);

-- ---------------------------------------------------------------------------
-- RLS. Clients only read; every write goes through an Edge Function with the service role.
-- ---------------------------------------------------------------------------

alter table public.taxpayers enable row level security;
alter table public.business_agents enable row level security;
alter table public.returns enable row level security;
alter table public.documents enable row level security;
alter table public.assessments enable row level security;
alter table public.payments enable row level security;
alter table public.tccs enable row level security;
alter table public.notices enable row level security;

revoke all on public.taxpayers, public.business_agents, public.returns, public.documents,
  public.assessments, public.payments, public.tccs, public.notices from anon, authenticated;

-- taxpayers: only display-safe columns are selectable. _enc and _bidx are never granted.
grant select (
  id, user_id, tin, taxpayer_type, lga, status, display_name, business_name,
  nin_hint, bvn_hint, phone_hint, email_hint, rc_hint, address_hint, dob_hint, created_at
) on public.taxpayers to authenticated;

create policy taxpayers_select_own on public.taxpayers
  for select to authenticated
  using (id in (select public.my_taxpayer_ids()));
create policy taxpayers_select_staff on public.taxpayers
  for select to authenticated
  using (public.staff_can_see_taxpayer(id));
create policy taxpayers_select_dpo on public.taxpayers
  for select to authenticated
  using (public.is_dpo());
-- System admins get no policy: administrators cannot read taxpayer data (Phase 9).

-- Masked view for staff screens (policies of the caller still apply).
create view public.taxpayers_masked with (security_invoker = true) as
  select id, tin, taxpayer_type, lga, status, display_name, business_name,
         nin_hint, bvn_hint, phone_hint, email_hint, rc_hint, created_at
  from public.taxpayers;
revoke all on public.taxpayers_masked from anon;
grant select on public.taxpayers_masked to authenticated;

grant select on public.business_agents to authenticated;
create policy business_agents_select_own on public.business_agents
  for select to authenticated
  using (agent_user_id = (select auth.uid()));

grant select on public.returns, public.documents, public.assessments, public.payments,
  public.tccs, public.notices to authenticated;

-- Owners (and active business agents) read their own records.
create policy returns_select_own on public.returns for select to authenticated
  using (taxpayer_id in (select public.my_taxpayer_ids()));
create policy documents_select_own on public.documents for select to authenticated
  using (taxpayer_id in (select public.my_taxpayer_ids()));
create policy assessments_select_own on public.assessments for select to authenticated
  using (taxpayer_id in (select public.my_taxpayer_ids()));
create policy payments_select_own on public.payments for select to authenticated
  using (taxpayer_id in (select public.my_taxpayer_ids()));
create policy tccs_select_own on public.tccs for select to authenticated
  using (taxpayer_id in (select public.my_taxpayer_ids()));
create policy notices_select_own on public.notices for select to authenticated
  using (taxpayer_id in (select public.my_taxpayer_ids()));

-- Officers and supervisors read records for taxpayers in their LGAs (MFA required).
create policy returns_select_staff on public.returns for select to authenticated
  using (public.staff_can_see_taxpayer(taxpayer_id));
create policy documents_select_staff on public.documents for select to authenticated
  using (public.staff_can_see_taxpayer(taxpayer_id));
create policy assessments_select_staff on public.assessments for select to authenticated
  using (public.staff_can_see_taxpayer(taxpayer_id));
create policy payments_select_staff on public.payments for select to authenticated
  using (public.staff_can_see_taxpayer(taxpayer_id));
create policy tccs_select_staff on public.tccs for select to authenticated
  using (public.staff_can_see_taxpayer(taxpayer_id));
