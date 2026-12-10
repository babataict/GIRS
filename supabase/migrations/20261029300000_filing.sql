-- Phase 4: taxpayer filing, configurable tax rules, documents
-- SRS: FR-PROF-01 to 03, FR-FILE-01 to 05, SR-12, FR-ADM-05. Rules 1, 6, 7.

create extension if not exists btree_gist with schema extensions;

-- ---------------------------------------------------------------------------
-- Tax rules: configurable by a system administrator (through an Edge Function).
-- Model per tax type and period: tax = max(0, base - threshold) * rate + flat.
-- ---------------------------------------------------------------------------

alter table public.tax_rules
  add column label text,
  add column is_template boolean not null default false,
  add column updated_at timestamptz not null default now(),
  add column updated_by uuid references auth.users (id);

-- One rule per tax type at any date.
alter table public.tax_rules
  add constraint tax_rules_no_overlap
  exclude using gist (tax_type_id with =, daterange(effective_from, effective_to, '[]') with &&);

-- TEMPLATE rates so the system works out of the box. They are placeholders, NOT official rates:
-- a system administrator replaces them from the Tax rules screen (editing clears the template flag).
insert into public.tax_rules (tax_type_id, effective_from, rate_bps, flat_amount_kobo, threshold_kobo, label, is_template, note) values
  ('paye', date '2026-01-01', 1000, null, 0,          'PAYE (template)',                   true, 'TEMPLATE placeholder, not an official rate. Replace in Tax rules.'),
  ('da',   date '2026-01-01', 1500, null, 80000000,    'Direct Assessment (template)',      true, 'TEMPLATE placeholder, not an official rate. Replace in Tax rules.'),
  ('wht',  date '2026-01-01', 1000, null, 0,          'Withholding Tax (template)',        true, 'TEMPLATE placeholder, not an official rate. Replace in Tax rules.'),
  ('dl',   date '2026-01-01', null, 200000, null,      'Development Levy (template)',       true, 'TEMPLATE placeholder, not an official rate. Replace in Tax rules.'),
  ('bpl',  date '2026-01-01', null, 2500000, null,     'Business Premises Levy (template)', true, 'TEMPLATE placeholder, not an official rate. Replace in Tax rules.');

-- Liability estimate, computed in the database so every client gets the same answer [FR-FILE-02].
create function public.estimate_liability(p_tax_type text, p_base_kobo bigint, p_on date default current_date)
returns table (estimated_kobo bigint, rule_id uuid, is_template boolean)
language sql
stable
set search_path = ''
as $$
  select (round(greatest(0, p_base_kobo - coalesce(r.threshold_kobo, 0))::numeric * coalesce(r.rate_bps, 0) / 10000)
          + coalesce(r.flat_amount_kobo, 0))::bigint,
         r.id,
         r.is_template
  from public.tax_rules r
  where p_base_kobo >= 0
    and r.tax_type_id = p_tax_type
    and r.effective_from <= p_on
    and (r.effective_to is null or r.effective_to >= p_on)
  order by r.effective_from desc
  limit 1
$$;
grant execute on function public.estimate_liability(text, bigint, date) to anon, authenticated;

-- Administrator edits, attributed to the acting admin in the audit log. Service role only.
create function public.admin_save_tax_rule(
  p_actor uuid, p_id uuid, p_tax_type text, p_effective_from date, p_effective_to date,
  p_rate_bps integer, p_flat_kobo bigint, p_threshold_kobo bigint, p_label text, p_note text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  rid uuid := p_id;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  if rid is null then
    insert into public.tax_rules (tax_type_id, effective_from, effective_to, rate_bps, flat_amount_kobo, threshold_kobo, label, note, is_template, updated_by)
    values (p_tax_type, p_effective_from, p_effective_to, p_rate_bps, p_flat_kobo, p_threshold_kobo, p_label, p_note, false, p_actor)
    returning id into rid;
  else
    update public.tax_rules
       set tax_type_id = p_tax_type, effective_from = p_effective_from, effective_to = p_effective_to,
           rate_bps = p_rate_bps, flat_amount_kobo = p_flat_kobo, threshold_kobo = p_threshold_kobo,
           label = p_label, note = p_note, is_template = false, updated_at = now(), updated_by = p_actor
     where id = rid;
    if not found then raise exception 'rule_not_found'; end if;
  end if;
  return rid;
end;
$$;
revoke all on function public.admin_save_tax_rule(uuid, uuid, text, date, date, integer, bigint, bigint, text, text) from public, anon, authenticated;
grant execute on function public.admin_save_tax_rule(uuid, uuid, text, date, date, integer, bigint, bigint, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- Returns
-- ---------------------------------------------------------------------------

alter table public.returns
  add column details jsonb not null default '{}'::jsonb,        -- whitelisted per tax type by the Edge Function
  add column estimated_kobo bigint check (estimated_kobo >= 0),
  add column rule_id uuid references public.tax_rules (id),
  add column estimate_is_template boolean not null default false;

-- A period can only be filed once (drafts excluded).
create unique index returns_one_filing_per_period
  on public.returns (taxpayer_id, tax_type_id, period_label)
  where status in ('submitted', 'in_review', 'assessed');

create sequence public.return_ack_seq start 100001;

-- Free-text details can hold anything the taxpayer types, so they stay out of the audit payload (Rule 6).
create or replace function public.audit_strip_pii(j jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case when j is null then null
    else (select coalesce(jsonb_object_agg(key, value), '{}'::jsonb)
            from jsonb_each(j) where key !~ '(_enc|_bidx|_hint)$' and key not in ('details', 'notes')) end
$$;

-- Draft, update and submit in one transaction. Service role only; the Edge Function resolves the taxpayer.
create function public.save_return(
  p_actor uuid, p_taxpayer_id uuid, p_return_id uuid, p_tax_type text, p_period text,
  p_declared_kobo bigint, p_details jsonb, p_submit boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  tp_status text;
  base bigint;
  est record;
  rid uuid := p_return_id;
  ack text;
  ret public.returns;
begin
  perform set_config('app.actor_id', p_actor::text, true);

  select status into tp_status from public.taxpayers where id = p_taxpayer_id;
  if tp_status is distinct from 'active' then raise exception 'taxpayer_not_active'; end if;
  if p_declared_kobo < 0 then raise exception 'invalid_amount'; end if;

  base := case p_tax_type
    when 'da' then greatest(0, p_declared_kobo - coalesce((p_details ->> 'reliefs_kobo')::bigint, 0))
    when 'paye' then p_declared_kobo
    when 'wht' then p_declared_kobo
    else 0
  end;
  select * into est from public.estimate_liability(p_tax_type, base, current_date);

  if rid is null then
    insert into public.returns (taxpayer_id, tax_type_id, period_label, declared_kobo, details, estimated_kobo, rule_id, estimate_is_template)
    values (p_taxpayer_id, p_tax_type, p_period, p_declared_kobo, p_details, est.estimated_kobo, est.rule_id, coalesce(est.is_template, false))
    returning id into rid;
  else
    update public.returns
       set tax_type_id = p_tax_type, period_label = p_period, declared_kobo = p_declared_kobo, details = p_details,
           estimated_kobo = est.estimated_kobo, rule_id = est.rule_id, estimate_is_template = coalesce(est.is_template, false)
     where id = rid and taxpayer_id = p_taxpayer_id and status = 'draft';
    if not found then raise exception 'return_not_editable'; end if;
  end if;

  if p_submit then
    ack := 'ACK-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.return_ack_seq')::text, 6, '0');
    update public.returns set status = 'submitted', submitted_at = now(), ack_number = ack where id = rid;
  end if;

  select * into ret from public.returns where id = rid;
  return jsonb_build_object(
    'id', ret.id, 'status', ret.status, 'ack_number', ret.ack_number,
    'estimated_kobo', ret.estimated_kobo, 'estimate_is_template', ret.estimate_is_template
  );
end;
$$;
revoke all on function public.save_return(uuid, uuid, uuid, text, text, bigint, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.save_return(uuid, uuid, uuid, text, text, bigint, jsonb, boolean) to service_role;

-- ---------------------------------------------------------------------------
-- Documents: metadata here, bytes in a private bucket. Clients get no direct storage access:
-- storage.objects has RLS on and no policy for anon or authenticated, so every upload and
-- download goes through a short-lived signed URL issued by an Edge Function after checks [SR-12].
-- ---------------------------------------------------------------------------

alter table public.documents
  add column original_name text,
  add column confirmed_at timestamptz;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('taxpayer-documents', 'taxpayer-documents', false, 5242880,
        array['application/pdf', 'image/jpeg', 'image/png', 'text/csv'])
on conflict (id) do update
  set public = false, file_size_limit = 5242880,
      allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png', 'text/csv'];
