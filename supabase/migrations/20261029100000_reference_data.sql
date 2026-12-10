-- Phase 2 (1/3): reference data
-- SRS: Section 8, SR-02. Rule 1: RLS + explicit policies in this migration. Rule 7: money is integer kobo.

create table public.lgas (
  name text primary key
);

create table public.tax_types (
  id text primary key,
  name text not null,
  description text not null,
  active boolean not null default true
);

-- Configurable rates (FR-ADM-05). Amounts in kobo, rates in basis points (100 bps = 1%).
create table public.tax_rules (
  id uuid primary key default gen_random_uuid(),
  tax_type_id text not null references public.tax_types (id),
  effective_from date not null,
  effective_to date,
  rate_bps integer check (rate_bps between 0 and 10000),
  flat_amount_kobo bigint check (flat_amount_kobo >= 0),
  threshold_kobo bigint check (threshold_kobo >= 0),
  note text,
  created_at timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from),
  check (rate_bps is not null or flat_amount_kobo is not null)
);

create table public.retention_rules (
  id uuid primary key default gen_random_uuid(),
  data_category text not null unique,
  retention_months integer not null check (retention_months > 0),
  legal_basis text not null,
  action text not null check (action in ('purge', 'anonymise', 'archive')),
  created_at timestamptz not null default now()
);

insert into public.lgas (name) values
  ('Akko'), ('Balanga'), ('Billiri'), ('Dukku'), ('Funakaye'), ('Gombe'),
  ('Kaltungo'), ('Kwami'), ('Nafada'), ('Shongom'), ('Yamaltu/Deba');

insert into public.tax_types (id, name, description) values
  ('paye', 'PAYE', 'Pay-As-You-Earn deducted from employee salaries.'),
  ('da', 'Direct Assessment', 'For self-employed individuals and professionals.'),
  ('wht', 'Withholding Tax', 'Advance tax deducted on contract payments.'),
  ('dl', 'Development Levy', 'Annual levy on taxable adults in Gombe State.'),
  ('bpl', 'Business Premises Levy', 'Registration & renewal of business premises.');

-- Organisation policy, not personal data. The DPO adjusts these in Phase 8.
insert into public.retention_rules (data_category, retention_months, legal_basis, action) values
  ('Taxpayer identity records', 72, 'Tax law obligation', 'anonymise'),
  ('Payment transactions', 72, 'Legal obligation', 'anonymise'),
  ('Support tickets', 24, 'Legitimate interest', 'purge'),
  ('Access & audit logs', 36, 'Security / accountability', 'archive'),
  ('Cookie / analytics data', 13, 'Consent', 'purge'),
  ('Rejected registrations', 3, 'Data minimisation', 'purge');

-- ---------------------------------------------------------------------------
-- RLS: public reference data is readable by everyone (registration needs it before sign-in).
-- Nobody writes through the client; changes come from migrations or admin Edge Functions.
-- ---------------------------------------------------------------------------

alter table public.lgas enable row level security;
alter table public.tax_types enable row level security;
alter table public.tax_rules enable row level security;
alter table public.retention_rules enable row level security;

revoke all on public.lgas, public.tax_types, public.tax_rules, public.retention_rules from anon, authenticated;
grant select on public.lgas, public.tax_types, public.tax_rules to anon, authenticated;
grant select on public.retention_rules to authenticated;

create policy lgas_read on public.lgas for select to anon, authenticated using (true);
create policy tax_types_read on public.tax_types for select to anon, authenticated using (true);
create policy tax_rules_read on public.tax_rules for select to anon, authenticated using (true);

-- Retention policy is visible to the DPO only (with MFA).
create policy retention_rules_dpo on public.retention_rules
  for select to authenticated
  using (public.current_app_role() = 'dpo' and public.has_aal2());
