-- Admin console: taxpayers, invoices, payment log, MDAs / revenue heads / sub-heads, revenue series
-- Project owner's request, 2026-11-09. Rules 1, 4, 5, 6, 7.
--
-- Invoices: an assessment that is payable IS an invoice (reference ASM-...); fees from the MDA catalogue are
-- `revenue_invoices` (reference INV-...). Admin screens read both through one function, so nothing is duplicated.
-- Taxpayer data for the admin comes only through the functions below: name, TIN, type, LGA, status and MASKED contact
-- hints. Full identifiers are never returned, and every detail view is written to the taxpayer's access history.

-- ---------------------------------------------------------------------------
-- MDAs, revenue heads and sub-heads (fixed or variable amounts)
-- ---------------------------------------------------------------------------

create table public.mdas (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{2,12}$'),
  name text not null check (char_length(name) between 3 and 150),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.revenue_heads (
  id uuid primary key default gen_random_uuid(),
  mda_id uuid not null references public.mdas (id),
  code text not null check (code ~ '^[A-Z0-9]{2,12}$'),
  name text not null check (char_length(name) between 3 and 150),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (mda_id, code)
);
create table public.revenue_subheads (
  id uuid primary key default gen_random_uuid(),
  head_id uuid not null references public.revenue_heads (id),
  code text not null check (code ~ '^[A-Z0-9]{2,12}$'),
  name text not null check (char_length(name) between 3 and 150),
  -- fixed: the amount is set here. variable: the amount is entered on the invoice, within an optional range.
  amount_type text not null check (amount_type in ('fixed', 'variable')),
  fixed_amount_kobo bigint check (fixed_amount_kobo > 0),
  min_amount_kobo bigint check (min_amount_kobo >= 0),
  max_amount_kobo bigint check (max_amount_kobo > 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (head_id, code),
  check ((amount_type = 'fixed' and fixed_amount_kobo is not null) or (amount_type = 'variable' and fixed_amount_kobo is null)),
  check (min_amount_kobo is null or max_amount_kobo is null or min_amount_kobo <= max_amount_kobo)
);
create trigger mdas_touch before update on public.mdas for each row execute function public.touch_updated_at();
create trigger revenue_heads_touch before update on public.revenue_heads for each row execute function public.touch_updated_at();
create trigger revenue_subheads_touch before update on public.revenue_subheads for each row execute function public.touch_updated_at();

-- Starting catalogue: GIRS and its current taxes and levies (amounts are placeholders the admin edits).
with m as (insert into public.mdas (code, name) values ('GIRS', 'Gombe State Internal Revenue Service') returning id),
     h1 as (insert into public.revenue_heads (mda_id, code, name) select id, 'PIT', 'Personal Income Tax' from m returning id),
     h2 as (insert into public.revenue_heads (mda_id, code, name) select id, 'LEVY', 'Levies' from m returning id),
     s1 as (insert into public.revenue_subheads (head_id, code, name, amount_type) select id, 'PAYE', 'PAYE', 'variable' from h1 returning id),
     s2 as (insert into public.revenue_subheads (head_id, code, name, amount_type) select id, 'DA', 'Direct Assessment', 'variable' from h1 returning id),
     s3 as (insert into public.revenue_subheads (head_id, code, name, amount_type, fixed_amount_kobo) select id, 'DEVLEVY', 'Development Levy', 'fixed', 200000 from h2 returning id)
insert into public.revenue_subheads (head_id, code, name, amount_type, fixed_amount_kobo) select id, 'BPL', 'Business Premises Levy', 'fixed', 2500000 from h2;

-- Invoices for catalogue fees. Names are copied onto the invoice so later edits to the catalogue never rewrite history.
create sequence public.invoice_ref_seq start 100001;
create table public.revenue_invoices (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  taxpayer_id uuid not null references public.taxpayers (id),
  subhead_id uuid references public.revenue_subheads (id),
  mda_name text not null,
  head_name text not null,
  subhead_name text not null,
  description text not null,
  amount_kobo bigint not null check (amount_kobo > 0),
  note text check (char_length(note) <= 300),
  status text not null default 'unpaid' check (status in ('unpaid', 'paid', 'cancelled')),
  due_date date not null,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  check ((status = 'paid') = (paid_at is not null))
);
create index revenue_invoices_taxpayer on public.revenue_invoices (taxpayer_id, created_at desc);
create index revenue_invoices_status on public.revenue_invoices (status, created_at desc);

-- A payment settles either an assessment or a catalogue invoice.
alter table public.payments alter column assessment_id drop not null;
alter table public.payments add column revenue_invoice_id uuid references public.revenue_invoices (id);
alter table public.payments add constraint payments_one_target check ((assessment_id is not null) <> (revenue_invoice_id is not null));
create unique index payments_one_paid_per_invoice on public.payments (revenue_invoice_id)
  where status = 'paid' and not needs_refund and revenue_invoice_id is not null;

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
             and key not in ('details', 'notes', 'note', 'reason', 'remarks', 'decision_note', 'resolution_note', 'review_note',
                             'refusal_reason', 'response_note', 'restriction_reason', 'display_name', 'business_name', 'tin',
                             'full_name', 'extension_reason', 'subject', 'body')) end
$$;

create trigger audit_mdas after insert or update or delete on public.mdas for each row execute function public.audit_row_change('id');
create trigger audit_revenue_heads after insert or update or delete on public.revenue_heads for each row execute function public.audit_row_change('id');
create trigger audit_revenue_subheads after insert or update or delete on public.revenue_subheads for each row execute function public.audit_row_change('id');
create trigger audit_revenue_invoices after insert or update or delete on public.revenue_invoices for each row execute function public.audit_row_change('id');

alter table public.mdas enable row level security;
alter table public.revenue_heads enable row level security;
alter table public.revenue_subheads enable row level security;
alter table public.revenue_invoices enable row level security;
revoke all on public.mdas, public.revenue_heads, public.revenue_subheads, public.revenue_invoices from anon, authenticated;
grant select on public.mdas, public.revenue_heads, public.revenue_subheads, public.revenue_invoices to authenticated;
-- The catalogue is reference data for signed-in users; invoices are visible to their own taxpayer only.
create policy mdas_read on public.mdas for select to authenticated using (true);
create policy revenue_heads_read on public.revenue_heads for select to authenticated using (true);
create policy revenue_subheads_read on public.revenue_subheads for select to authenticated using (true);
create policy revenue_invoices_select_own on public.revenue_invoices for select to authenticated
  using (taxpayer_id in (select public.my_taxpayer_ids()));

-- ---------------------------------------------------------------------------
-- Catalogue writes (system admin): one whitelisted save, audited to the acting admin
-- ---------------------------------------------------------------------------
create function public.revenue_save(p_actor uuid, p_table text, p_id uuid, p_row jsonb)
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
  if not public.is_active_admin(p_actor) then raise exception 'not_admin'; end if;
  if p_table not in ('mdas', 'revenue_heads', 'revenue_subheads') then raise exception 'invalid_table'; end if;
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

-- Create an invoice for a taxpayer from a catalogue sub-head.
create function public.admin_create_invoice(p_actor uuid, p_taxpayer uuid, p_subhead uuid, p_amount_kobo bigint, p_note text, p_due date)
returns table (id uuid, reference text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  tp_status text;
  s public.revenue_subheads;
  h public.revenue_heads;
  m public.mdas;
  amt bigint;
  ref text;
  iid uuid;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  if not public.is_active_admin(p_actor) then raise exception 'not_admin'; end if;
  select t.status into tp_status from public.taxpayers t where t.id = p_taxpayer;
  if not found then raise exception 'not_found'; end if;
  if tp_status <> 'active' then raise exception 'account_not_active'; end if;
  select * into s from public.revenue_subheads where revenue_subheads.id = p_subhead;
  if not found then raise exception 'not_found'; end if;
  select * into h from public.revenue_heads where revenue_heads.id = s.head_id;
  select * into m from public.mdas where mdas.id = h.mda_id;
  if not (s.active and h.active and m.active) then raise exception 'inactive_item'; end if;

  if s.amount_type = 'fixed' then
    amt := s.fixed_amount_kobo;
  else
    amt := p_amount_kobo;
    if amt is null or amt <= 0 then raise exception 'invalid_amount'; end if;
    if (s.min_amount_kobo is not null and amt < s.min_amount_kobo) or (s.max_amount_kobo is not null and amt > s.max_amount_kobo) then
      raise exception 'amount_out_of_range';
    end if;
  end if;

  ref := 'INV-' || to_char(now(), 'YY') || '-' || lpad(nextval('public.invoice_ref_seq')::text, 6, '0');
  insert into public.revenue_invoices (reference, taxpayer_id, subhead_id, mda_name, head_name, subhead_name, description, amount_kobo, note, due_date, created_by)
  values (ref, p_taxpayer, s.id, m.name, h.name, s.name, m.code || ' - ' || h.name || ' - ' || s.name, amt, nullif(p_note, ''),
          coalesce(p_due, current_date + 30), p_actor)
  returning public.revenue_invoices.id into iid;
  insert into public.notices (taxpayer_id, kind, title, body)
  values (p_taxpayer, 'payment', 'A new invoice was raised for you', 'Invoice ' || ref || ' is ready for payment. Contact the revenue office or open Payments.');
  return query select iid, ref;
end;
$$;

create function public.admin_cancel_invoice(p_actor uuid, p_invoice uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare st text;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  if not public.is_active_admin(p_actor) then raise exception 'not_admin'; end if;
  select i.status into st from public.revenue_invoices i where i.id = p_invoice for update;
  if not found then raise exception 'not_found'; end if;
  if st <> 'unpaid' then raise exception 'invalid_state'; end if;
  update public.revenue_invoices set status = 'cancelled' where id = p_invoice;
  update public.payments set status = 'failed' where revenue_invoice_id = p_invoice and status = 'pending';
end;
$$;

-- ---------------------------------------------------------------------------
-- Paying an invoice on behalf of a taxpayer (admin). The amount always comes from the invoice.
-- ---------------------------------------------------------------------------
create function public.admin_create_payment(p_actor uuid, p_kind text, p_id uuid, p_method text, p_reference text)
returns table (id uuid, amount_kobo bigint, taxpayer_id uuid, label text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.assessments;
  ri public.revenue_invoices;
  pid uuid;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  if not public.is_active_admin(p_actor) then raise exception 'not_admin'; end if;

  if p_kind = 'assessment' then
    select * into a from public.assessments where assessments.id = p_id for update;
    if not found then raise exception 'not_found'; end if;
    if a.status <> 'assessed' then raise exception 'invalid_state'; end if;
    if a.amount_kobo <= 0 then raise exception 'nothing_to_pay'; end if;
    if exists (select 1 from public.payments p where p.assessment_id = a.id and p.status = 'paid' and not p.needs_refund) then raise exception 'already_paid'; end if;
    update public.payments set status = 'failed' where assessment_id = a.id and status = 'pending';
    insert into public.payments (reference, assessment_id, taxpayer_id, amount_kobo, method)
    values (p_reference, a.id, a.taxpayer_id, a.amount_kobo, p_method) returning public.payments.id into pid;
    return query select pid, a.amount_kobo, a.taxpayer_id, a.reference;
  elsif p_kind = 'revenue' then
    select * into ri from public.revenue_invoices where revenue_invoices.id = p_id for update;
    if not found then raise exception 'not_found'; end if;
    if ri.status <> 'unpaid' then raise exception 'invalid_state'; end if;
    update public.payments set status = 'failed' where revenue_invoice_id = ri.id and status = 'pending';
    insert into public.payments (reference, revenue_invoice_id, taxpayer_id, amount_kobo, method)
    values (p_reference, ri.id, ri.taxpayer_id, ri.amount_kobo, p_method) returning public.payments.id into pid;
    return query select pid, ri.amount_kobo, ri.taxpayer_id, ri.reference;
  end if;
  raise exception 'invalid_kind';
end;
$$;

-- Confirmation now handles both kinds of target. Same contract and outcomes as before.
create or replace function public.confirm_payment(p_reference text, p_amount_kobo bigint, p_gateway_ref text, p_channel text, p_event_key text, p_via text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.payments;
  a public.assessments;
  ri public.revenue_invoices;
  m text;
  rno text;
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

  m := case p_channel when 'card' then 'card' when 'bank_transfer' then 'bank_transfer' when 'bank' then 'bank_transfer' when 'ussd' then 'ussd' else p.method end;
  rno := 'RCT-' || to_char(now(), 'YY') || '-' || lpad(nextval('public.payment_receipt_seq')::text, 6, '0');

  if p.assessment_id is not null then
    select * into a from public.assessments where id = p.assessment_id for update;
    if a.status = 'settled' or exists (select 1 from public.payments o where o.assessment_id = a.id and o.status = 'paid' and not o.needs_refund) then
      update public.payments set status = 'paid', needs_refund = true, paid_at = now(), gateway_reference = p_gateway_ref, method = m, confirmed_via = p_via, receipt_no = rno where id = p.id;
      return 'duplicate_payment';
    end if;
    update public.payments set status = 'paid', paid_at = now(), gateway_reference = p_gateway_ref, method = m, confirmed_via = p_via, receipt_no = rno where id = p.id;
    update public.assessments set status = 'settled' where id = a.id;
    insert into public.notices (taxpayer_id, kind, title, body)
    values (p.taxpayer_id, 'payment', 'Payment received', 'Your payment for assessment ' || a.reference || ' was received. Your receipt is in Payments.');
    return 'paid';
  end if;

  select * into ri from public.revenue_invoices where id = p.revenue_invoice_id for update;
  if ri.status <> 'unpaid' or exists (select 1 from public.payments o where o.revenue_invoice_id = ri.id and o.status = 'paid' and not o.needs_refund) then
    update public.payments set status = 'paid', needs_refund = true, paid_at = now(), gateway_reference = p_gateway_ref, method = m, confirmed_via = p_via, receipt_no = rno where id = p.id;
    return 'duplicate_payment';
  end if;
  update public.payments set status = 'paid', paid_at = now(), gateway_reference = p_gateway_ref, method = m, confirmed_via = p_via, receipt_no = rno where id = p.id;
  update public.revenue_invoices set status = 'paid', paid_at = now() where id = ri.id;
  insert into public.notices (taxpayer_id, kind, title, body)
  values (p.taxpayer_id, 'payment', 'Payment received', 'Your payment for invoice ' || ri.reference || ' was received.');
  return 'paid';
end;
$$;

-- ---------------------------------------------------------------------------
-- One row per payable item (assessments and catalogue invoices). Internal: admin functions only.
-- ---------------------------------------------------------------------------
create function public.invoice_rows()
returns table (kind text, id uuid, reference text, taxpayer_id uuid, description text, mda_name text, head_name text, subhead_name text,
               amount_kobo bigint, status text, payable boolean, created_at timestamptz, due_date date, paid_at timestamptz,
               payment_id uuid, receipt_no text, payment_ref text, note text)
language sql
stable
security definer
set search_path = ''
as $$
  select 'assessment'::text, a.id, a.reference, a.taxpayer_id, tt.name || ' assessment, ' || a.period_label,
         'Gombe State Internal Revenue Service'::text, 'Taxes'::text, tt.name,
         a.amount_kobo, case when a.status = 'settled' then 'paid' else 'unpaid' end, a.status = 'assessed',
         coalesce(a.issued_at, a.created_at), a.due_date, pp.paid_at, pp.id, pp.receipt_no, pp.reference, a.remarks
    from public.assessments a
    join public.tax_types tt on tt.id = a.tax_type_id
    left join lateral (select p.id, p.paid_at, p.receipt_no, p.reference from public.payments p
                        where p.assessment_id = a.id and p.status = 'paid' and not p.needs_refund order by p.paid_at desc limit 1) pp on true
   where a.status in ('assessed', 'disputed', 'settled')
  union all
  select 'revenue'::text, i.id, i.reference, i.taxpayer_id, i.description, i.mda_name, i.head_name, i.subhead_name,
         i.amount_kobo, i.status, i.status = 'unpaid', i.created_at, i.due_date, i.paid_at, pp.id, pp.receipt_no, pp.reference, i.note
    from public.revenue_invoices i
    left join lateral (select p.id, p.receipt_no, p.reference from public.payments p
                        where p.revenue_invoice_id = i.id and p.status = 'paid' and not p.needs_refund order by p.paid_at desc limit 1) pp on true
$$;
revoke all on function public.invoice_rows() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Admin readers (system admin with a verified session only)
-- ---------------------------------------------------------------------------
create function public.admin_taxpayer_list(p_search text default null, p_type text default null, p_status text default null, p_limit integer default 25, p_offset integer default 0)
returns table (id uuid, tin text, display_name text, taxpayer_type text, lga text, status text, created_at timestamptz,
               phone_hint text, email_hint text, unpaid_kobo bigint, paid_kobo bigint, total_count bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_system_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
    select t.id, t.tin, t.display_name, t.taxpayer_type, t.lga, t.status, t.created_at, t.phone_hint, t.email_hint,
           (coalesce((select sum(a.amount_kobo) from public.assessments a where a.taxpayer_id = t.id and a.status in ('assessed', 'disputed')), 0)
            + coalesce((select sum(i.amount_kobo) from public.revenue_invoices i where i.taxpayer_id = t.id and i.status = 'unpaid'), 0))::bigint,
           coalesce((select sum(p.amount_kobo) from public.payments p where p.taxpayer_id = t.id and p.status = 'paid' and not p.needs_refund), 0)::bigint,
           count(*) over ()
      from public.taxpayers t
     where (coalesce(p_search, '') = ''
            or position(lower(p_search) in lower(t.display_name)) > 0
            or position(lower(p_search) in lower(t.tin)) > 0)
       and (p_type is null or t.taxpayer_type = p_type)
       and (p_status is null or t.status = p_status)
     order by t.created_at desc
     limit least(greatest(coalesce(p_limit, 25), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

-- Masked profile and money summary for one taxpayer. Opening it is recorded in the taxpayer's access history.
create function public.admin_taxpayer_detail(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.taxpayers;
begin
  if not public.is_system_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into t from public.taxpayers where taxpayers.id = p_id;
  if not found then raise exception 'not_found'; end if;
  insert into public.access_log (taxpayer_id, actor_id, actor_role, purpose, fields)
  values (t.id, (select auth.uid()), 'system_admin', 'Administration review', array['profile (masked)']);
  return jsonb_build_object(
    'profile', jsonb_build_object('id', t.id, 'tin', t.tin, 'name', t.display_name, 'businessName', t.business_name, 'type', t.taxpayer_type,
      'lga', t.lga, 'status', t.status, 'registeredAt', t.created_at, 'restrictedAt', t.restricted_at,
      'nin', t.nin_hint, 'bvn', t.bvn_hint, 'phone', t.phone_hint, 'email', t.email_hint, 'rc', t.rc_hint, 'dob', t.dob_hint, 'address', t.address_hint),
    'stats', jsonb_build_object(
      'returns', (select count(*) from public.returns r where r.taxpayer_id = t.id and r.status <> 'draft'),
      'assessments', (select count(*) from public.assessments a where a.taxpayer_id = t.id and a.status in ('assessed', 'disputed', 'settled')),
      'unpaidKobo', (select coalesce(sum(x.amount_kobo), 0) from public.invoice_rows() x where x.taxpayer_id = t.id and x.status = 'unpaid'),
      'paidKobo', (select coalesce(sum(p.amount_kobo), 0) from public.payments p where p.taxpayer_id = t.id and p.status = 'paid' and not p.needs_refund),
      'payments', (select count(*) from public.payments p where p.taxpayer_id = t.id and p.status = 'paid'),
      'certificates', (select count(*) from public.tccs c where c.taxpayer_id = t.id and c.status = 'issued')),
    'invoices', coalesce((select jsonb_agg(to_jsonb(q)) from (
        select x.reference, x.description, x.amount_kobo, x.status, x.created_at from public.invoice_rows() x
         where x.taxpayer_id = t.id order by x.created_at desc limit 10) q), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(to_jsonb(q)) from (
        select p.reference, p.receipt_no, p.amount_kobo, p.status, p.method, coalesce(p.paid_at, p.created_at) as occurred_at from public.payments p
         where p.taxpayer_id = t.id order by coalesce(p.paid_at, p.created_at) desc limit 10) q), '[]'::jsonb)
  );
end;
$$;

create function public.admin_invoice_list(p_status text default 'all', p_search text default null, p_limit integer default 25, p_offset integer default 0)
returns table (kind text, id uuid, reference text, taxpayer_id uuid, taxpayer_name text, tin text, description text, mda_name text, head_name text,
               subhead_name text, amount_kobo bigint, status text, payable boolean, created_at timestamptz, due_date date, paid_at timestamptz,
               payment_id uuid, receipt_no text, payment_ref text, note text, total_count bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_system_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
    select r.kind, r.id, r.reference, r.taxpayer_id, t.display_name, t.tin, r.description, r.mda_name, r.head_name, r.subhead_name,
           r.amount_kobo, r.status, r.payable, r.created_at, r.due_date, r.paid_at, r.payment_id, r.receipt_no, r.payment_ref, r.note,
           count(*) over ()
      from public.invoice_rows() r join public.taxpayers t on t.id = r.taxpayer_id
     where (p_status is null or p_status = 'all' or r.status = p_status)
       and (coalesce(p_search, '') = ''
            or position(lower(p_search) in lower(r.reference || ' ' || t.display_name || ' ' || t.tin || ' ' || r.description)) > 0)
     order by r.created_at desc
     limit least(greatest(coalesce(p_limit, 25), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

create function public.admin_payment_log(p_search text default null, p_status text default 'all', p_from date default null, p_to date default null,
                                         p_limit integer default 25, p_offset integer default 0)
returns table (id uuid, reference text, receipt_no text, taxpayer_name text, tin text, amount_kobo bigint, method text, status text,
               needs_refund boolean, paid_at timestamptz, created_at timestamptz, item text, mda_name text, invoice_ref text,
               gateway_reference text, total_count bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_system_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
    select p.id, p.reference, p.receipt_no, t.display_name, t.tin, p.amount_kobo, p.method, p.status, p.needs_refund, p.paid_at, p.created_at,
           coalesce(tt.name || ' assessment, ' || a.period_label, i.description),
           coalesce(case when a.id is not null then 'Gombe State Internal Revenue Service' end, i.mda_name),
           coalesce(a.reference, i.reference), p.gateway_reference, count(*) over ()
      from public.payments p
      join public.taxpayers t on t.id = p.taxpayer_id
      left join public.assessments a on a.id = p.assessment_id
      left join public.tax_types tt on tt.id = a.tax_type_id
      left join public.revenue_invoices i on i.id = p.revenue_invoice_id
     where (p_status is null or p_status = 'all' or p.status = p_status)
       and (p_from is null or (coalesce(p.paid_at, p.created_at) at time zone 'Africa/Lagos')::date >= p_from)
       and (p_to is null or (coalesce(p.paid_at, p.created_at) at time zone 'Africa/Lagos')::date <= p_to)
       and (coalesce(p_search, '') = ''
            or position(lower(p_search) in lower(p.reference || ' ' || coalesce(p.receipt_no, '') || ' ' || t.display_name || ' ' || t.tin || ' ' || coalesce(a.reference, i.reference, ''))) > 0)
     order by coalesce(p.paid_at, p.created_at) desc
     limit least(greatest(coalesce(p_limit, 25), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

-- Collected revenue per day, month or year (Africa/Lagos calendar), empty periods included.
create function public.admin_revenue_series(p_grain text, p_from date, p_to date)
returns table (period date, collected_kobo bigint, payments_count bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_system_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_grain not in ('day', 'month', 'year') then raise exception 'invalid_grain'; end if;
  if p_to < p_from or p_to - p_from > 3700 then raise exception 'invalid_range'; end if;
  return query
    select s.d::date, coalesce(x.total, 0)::bigint, coalesce(x.n, 0)::bigint
      from generate_series(date_trunc(p_grain, p_from::timestamp), date_trunc(p_grain, p_to::timestamp), ('1 ' || p_grain)::interval) s (d)
      left join (
        select date_trunc(p_grain, p.paid_at at time zone 'Africa/Lagos')::date as d, sum(p.amount_kobo) as total, count(*) as n
          from public.payments p
         where p.status = 'paid' and not p.needs_refund
           and (p.paid_at at time zone 'Africa/Lagos')::date between p_from and p_to
         group by 1) x on x.d = s.d::date
     order by 1;
end;
$$;

create function public.admin_revenue_breakdown(p_from date, p_to date)
returns table (label text, collected_kobo bigint, payments_count bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_system_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
    select coalesce(tt.name || ' (assessments)', i.mda_name || ' > ' || i.head_name || ' > ' || i.subhead_name), sum(p.amount_kobo)::bigint, count(*)::bigint
      from public.payments p
      left join public.assessments a on a.id = p.assessment_id
      left join public.tax_types tt on tt.id = a.tax_type_id
      left join public.revenue_invoices i on i.id = p.revenue_invoice_id
     where p.status = 'paid' and not p.needs_refund
       and (p.paid_at at time zone 'Africa/Lagos')::date between p_from and p_to
     group by 1
     order by 2 desc;
end;
$$;

revoke all on function public.revenue_save(uuid, text, uuid, jsonb), public.admin_create_invoice(uuid, uuid, uuid, bigint, text, date),
  public.admin_cancel_invoice(uuid, uuid), public.admin_create_payment(uuid, text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.revenue_save(uuid, text, uuid, jsonb), public.admin_create_invoice(uuid, uuid, uuid, bigint, text, date),
  public.admin_cancel_invoice(uuid, uuid), public.admin_create_payment(uuid, text, uuid, text, text) to service_role;
revoke all on function public.admin_taxpayer_list(text, text, text, integer, integer), public.admin_taxpayer_detail(uuid),
  public.admin_invoice_list(text, text, integer, integer), public.admin_payment_log(text, text, date, date, integer, integer),
  public.admin_revenue_series(text, date, date), public.admin_revenue_breakdown(date, date) from public, anon;
grant execute on function public.admin_taxpayer_list(text, text, text, integer, integer), public.admin_taxpayer_detail(uuid),
  public.admin_invoice_list(text, text, integer, integer), public.admin_payment_log(text, text, date, date, integer, integer),
  public.admin_revenue_series(text, date, date), public.admin_revenue_breakdown(date, date) to authenticated;
