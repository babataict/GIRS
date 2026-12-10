-- Public self-service payment (no sign-in) and a fix for the admin "Pay" 500
-- Project owner's request, 2026-11-09. Rules 1, 3, 6, 7.
--
-- A payer can be a registered taxpayer (identified by TIN, phone, email or name, then confirmed from masked details)
-- or an unregistered guest who picks an MDA fee and enters their details. Guest details are field-encrypted like all PII.
-- Everything here is service-role only: the public page talks to the `public-pay` Edge Function, never to the tables.

-- ---------------------------------------------------------------------------
-- Fix: admin_create_payment ran on into `raise exception 'invalid_kind'` after RETURN QUERY (plpgsql does not stop there)
-- ---------------------------------------------------------------------------
create or replace function public.admin_create_payment(p_actor uuid, p_kind text, p_id uuid, p_method text, p_reference text)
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
    return;
  elsif p_kind = 'revenue' then
    select * into ri from public.revenue_invoices where revenue_invoices.id = p_id for update;
    if not found then raise exception 'not_found'; end if;
    if ri.status <> 'unpaid' then raise exception 'invalid_state'; end if;
    update public.payments set status = 'failed' where revenue_invoice_id = ri.id and status = 'pending';
    insert into public.payments (reference, revenue_invoice_id, taxpayer_id, amount_kobo, method)
    values (p_reference, ri.id, ri.taxpayer_id, ri.amount_kobo, p_method) returning public.payments.id into pid;
    return query select pid, ri.amount_kobo, ri.taxpayer_id, ri.reference;
    return;
  end if;
  raise exception 'invalid_kind';
end;
$$;

-- ---------------------------------------------------------------------------
-- Guest payers: an invoice or payment no longer always belongs to a registered taxpayer
-- ---------------------------------------------------------------------------
alter table public.revenue_invoices
  alter column taxpayer_id drop not null,
  add column source text not null default 'admin' check (source in ('admin', 'self')),
  add column payer_name text check (char_length(payer_name) between 2 and 120),
  add column payer_kind text check (payer_kind in ('individual', 'business')),
  add column payer_phone_enc text, add column payer_phone_hint text,
  add column payer_email_enc text, add column payer_email_hint text,
  add constraint revenue_invoices_payer check (taxpayer_id is not null or payer_name is not null);
alter table public.payments
  alter column taxpayer_id drop not null,
  add column claim_hash text;   -- keyed hash of a secret only the paying browser holds (receipt download without sign-in)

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
                             'full_name', 'extension_reason', 'subject', 'body', 'payer_name', 'claim_hash')) end
$$;

-- Notices only go to registered taxpayers.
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
    if p.taxpayer_id is not null then
      insert into public.notices (taxpayer_id, kind, title, body)
      values (p.taxpayer_id, 'payment', 'Payment received', 'Your payment for assessment ' || a.reference || ' was received. Your receipt is in Payments.');
    end if;
    return 'paid';
  end if;

  select * into ri from public.revenue_invoices where id = p.revenue_invoice_id for update;
  if ri.status <> 'unpaid' or exists (select 1 from public.payments o where o.revenue_invoice_id = ri.id and o.status = 'paid' and not o.needs_refund) then
    update public.payments set status = 'paid', needs_refund = true, paid_at = now(), gateway_reference = p_gateway_ref, method = m, confirmed_via = p_via, receipt_no = rno where id = p.id;
    return 'duplicate_payment';
  end if;
  update public.payments set status = 'paid', paid_at = now(), gateway_reference = p_gateway_ref, method = m, confirmed_via = p_via, receipt_no = rno where id = p.id;
  update public.revenue_invoices set status = 'paid', paid_at = now() where id = ri.id;
  if p.taxpayer_id is not null then
    insert into public.notices (taxpayer_id, kind, title, body)
    values (p.taxpayer_id, 'payment', 'Payment received', 'Your payment for invoice ' || ri.reference || ' was received.');
  end if;
  return 'paid';
end;
$$;

-- Admin lists show guest payers too (named from the invoice, with no TIN).
drop function public.admin_invoice_list(text, text, integer, integer);
drop function public.invoice_rows();
create function public.invoice_rows()
returns table (kind text, id uuid, reference text, taxpayer_id uuid, payer_name text, description text, mda_name text, head_name text, subhead_name text,
               amount_kobo bigint, status text, payable boolean, created_at timestamptz, due_date date, paid_at timestamptz,
               payment_id uuid, receipt_no text, payment_ref text, note text)
language sql
stable
security definer
set search_path = ''
as $$
  select 'assessment'::text, a.id, a.reference, a.taxpayer_id, null::text, tt.name || ' assessment, ' || a.period_label,
         'Gombe State Internal Revenue Service'::text, 'Taxes'::text, tt.name,
         a.amount_kobo, case when a.status = 'settled' then 'paid' else 'unpaid' end, a.status = 'assessed',
         coalesce(a.issued_at, a.created_at), a.due_date, pp.paid_at, pp.id, pp.receipt_no, pp.reference, a.remarks
    from public.assessments a
    join public.tax_types tt on tt.id = a.tax_type_id
    left join lateral (select p.id, p.paid_at, p.receipt_no, p.reference from public.payments p
                        where p.assessment_id = a.id and p.status = 'paid' and not p.needs_refund order by p.paid_at desc limit 1) pp on true
   where a.status in ('assessed', 'disputed', 'settled')
  union all
  select 'revenue'::text, i.id, i.reference, i.taxpayer_id, i.payer_name, i.description, i.mda_name, i.head_name, i.subhead_name,
         i.amount_kobo, i.status, i.status = 'unpaid', i.created_at, i.due_date, i.paid_at, pp.id, pp.receipt_no, pp.reference, i.note
    from public.revenue_invoices i
    left join lateral (select p.id, p.receipt_no, p.reference from public.payments p
                        where p.revenue_invoice_id = i.id and p.status = 'paid' and not p.needs_refund order by p.paid_at desc limit 1) pp on true
$$;
revoke all on function public.invoice_rows() from public, anon, authenticated;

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
    select r.kind, r.id, r.reference, r.taxpayer_id, coalesce(t.display_name, r.payer_name, 'Guest payer'), coalesce(t.tin, 'Not registered'),
           r.description, r.mda_name, r.head_name, r.subhead_name,
           r.amount_kobo, r.status, r.payable, r.created_at, r.due_date, r.paid_at, r.payment_id, r.receipt_no, r.payment_ref, r.note,
           count(*) over ()
      from public.invoice_rows() r left join public.taxpayers t on t.id = r.taxpayer_id
     where (p_status is null or p_status = 'all' or r.status = p_status)
       and (coalesce(p_search, '') = ''
            or position(lower(p_search) in lower(r.reference || ' ' || coalesce(t.display_name, r.payer_name, '') || ' ' || coalesce(t.tin, '') || ' ' || r.description)) > 0)
     order by r.created_at desc
     limit least(greatest(coalesce(p_limit, 25), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;
revoke all on function public.admin_invoice_list(text, text, integer, integer) from public, anon;
grant execute on function public.admin_invoice_list(text, text, integer, integer) to authenticated;

drop function public.admin_payment_log(text, text, date, date, integer, integer);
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
    select p.id, p.reference, p.receipt_no, coalesce(t.display_name, i.payer_name, 'Guest payer'), coalesce(t.tin, 'Not registered'),
           p.amount_kobo, p.method, p.status, p.needs_refund, p.paid_at, p.created_at,
           coalesce(tt.name || ' assessment, ' || a.period_label, i.description),
           coalesce(case when a.id is not null then 'Gombe State Internal Revenue Service' end, i.mda_name),
           coalesce(a.reference, i.reference), p.gateway_reference, count(*) over ()
      from public.payments p
      left join public.taxpayers t on t.id = p.taxpayer_id
      left join public.assessments a on a.id = p.assessment_id
      left join public.tax_types tt on tt.id = a.tax_type_id
      left join public.revenue_invoices i on i.id = p.revenue_invoice_id
     where (p_status is null or p_status = 'all' or p.status = p_status)
       and (p_from is null or (coalesce(p.paid_at, p.created_at) at time zone 'Africa/Lagos')::date >= p_from)
       and (p_to is null or (coalesce(p.paid_at, p.created_at) at time zone 'Africa/Lagos')::date <= p_to)
       and (coalesce(p_search, '') = ''
            or position(lower(p_search) in lower(p.reference || ' ' || coalesce(p.receipt_no, '') || ' ' || coalesce(t.display_name, i.payer_name, '') || ' ' || coalesce(t.tin, '') || ' ' || coalesce(a.reference, i.reference, ''))) > 0)
     order by coalesce(p.paid_at, p.created_at) desc
     limit least(greatest(coalesce(p_limit, 25), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;
revoke all on function public.admin_payment_log(text, text, date, date, integer, integer) from public, anon;
grant execute on function public.admin_payment_log(text, text, date, date, integer, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Throttle for the public page (per hashed client address; no raw address is stored)
-- ---------------------------------------------------------------------------
create table public.rate_limits (
  key text primary key,
  window_start timestamptz not null default now(),
  hits integer not null default 0
);
alter table public.rate_limits enable row level security;
revoke all on public.rate_limits from anon, authenticated;

create function public.rate_limit_hit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare r public.rate_limits;
begin
  insert into public.rate_limits as rl (key, window_start, hits) values (p_key, now(), 1)
  on conflict (key) do update set
    hits = case when rl.window_start < now() - make_interval(secs => p_window_seconds) then 1 else rl.hits + 1 end,
    window_start = case when rl.window_start < now() - make_interval(secs => p_window_seconds) then now() else rl.window_start end
  returning rl.* into r;
  return r.hits <= p_limit;
end;
$$;

-- ---------------------------------------------------------------------------
-- Starting a public payment
-- ---------------------------------------------------------------------------
-- Pay something that already exists for this taxpayer (an issued assessment or an unpaid catalogue invoice).
create function public.public_pay_existing(p_taxpayer uuid, p_kind text, p_id uuid, p_method text, p_reference text, p_claim_hash text)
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
  perform set_config('app.actor_id', '', true);
  if p_kind = 'assessment' then
    select * into a from public.assessments where assessments.id = p_id for update;
    if not found or a.taxpayer_id <> p_taxpayer then raise exception 'not_found'; end if;
    if a.status <> 'assessed' then raise exception 'invalid_state'; end if;
    if a.amount_kobo <= 0 then raise exception 'nothing_to_pay'; end if;
    if exists (select 1 from public.payments p where p.assessment_id = a.id and p.status = 'paid' and not p.needs_refund) then raise exception 'already_paid'; end if;
    update public.payments set status = 'failed' where assessment_id = a.id and status = 'pending';
    insert into public.payments (reference, assessment_id, taxpayer_id, amount_kobo, method, claim_hash)
    values (p_reference, a.id, a.taxpayer_id, a.amount_kobo, p_method, p_claim_hash) returning public.payments.id into pid;
    return query select pid, a.amount_kobo, a.taxpayer_id, a.reference;
    return;
  elsif p_kind = 'revenue' then
    select * into ri from public.revenue_invoices where revenue_invoices.id = p_id for update;
    if not found or ri.taxpayer_id is distinct from p_taxpayer then raise exception 'not_found'; end if;
    if ri.status <> 'unpaid' then raise exception 'invalid_state'; end if;
    update public.payments set status = 'failed' where revenue_invoice_id = ri.id and status = 'pending';
    insert into public.payments (reference, revenue_invoice_id, taxpayer_id, amount_kobo, method, claim_hash)
    values (p_reference, ri.id, ri.taxpayer_id, ri.amount_kobo, p_method, p_claim_hash) returning public.payments.id into pid;
    return query select pid, ri.amount_kobo, ri.taxpayer_id, ri.reference;
    return;
  end if;
  raise exception 'invalid_kind';
end;
$$;

-- Pay a catalogue fee that does not exist yet: raise the invoice (for a registered taxpayer or an unregistered guest) and start paying.
create function public.public_pay_new(
  p_taxpayer uuid, p_subhead uuid, p_amount_kobo bigint, p_payer_name text, p_payer_kind text,
  p_phone_enc text, p_phone_hint text, p_email_enc text, p_email_hint text, p_method text, p_reference text, p_claim_hash text
)
returns table (id uuid, amount_kobo bigint, label text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.revenue_subheads;
  h public.revenue_heads;
  m public.mdas;
  tp_status text;
  amt bigint;
  ref text;
  iid uuid;
  pid uuid;
begin
  perform set_config('app.actor_id', '', true);
  if p_taxpayer is not null then
    select t.status into tp_status from public.taxpayers t where t.id = p_taxpayer;
    if not found then raise exception 'not_found'; end if;
    if tp_status <> 'active' then raise exception 'account_not_active'; end if;
  elsif coalesce(char_length(p_payer_name), 0) < 2 then
    raise exception 'payer_required';
  end if;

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
  insert into public.revenue_invoices (reference, taxpayer_id, subhead_id, mda_name, head_name, subhead_name, description, amount_kobo, due_date, source,
                                       payer_name, payer_kind, payer_phone_enc, payer_phone_hint, payer_email_enc, payer_email_hint)
  values (ref, p_taxpayer, s.id, m.name, h.name, s.name, m.code || ' - ' || h.name || ' - ' || s.name, amt, current_date + 3, 'self',
          case when p_taxpayer is null then p_payer_name end, case when p_taxpayer is null then p_payer_kind end,
          case when p_taxpayer is null then p_phone_enc end, case when p_taxpayer is null then p_phone_hint end,
          case when p_taxpayer is null then p_email_enc end, case when p_taxpayer is null then p_email_hint end)
  returning public.revenue_invoices.id into iid;
  insert into public.payments (reference, revenue_invoice_id, taxpayer_id, amount_kobo, method, claim_hash)
  values (p_reference, iid, p_taxpayer, amt, p_method, p_claim_hash) returning public.payments.id into pid;
  return query select pid, amt, ref;
end;
$$;

-- Unpaid invoices raised from the public page expire after three days; old throttle counters are cleared.
create function public.public_pay_housekeeping()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.payments set status = 'failed'
   where status = 'pending' and revenue_invoice_id in (select id from public.revenue_invoices where source = 'self' and status = 'unpaid' and created_at < now() - interval '3 days');
  update public.revenue_invoices set status = 'cancelled' where source = 'self' and status = 'unpaid' and created_at < now() - interval '3 days';
  delete from public.rate_limits where window_start < now() - interval '1 day';
end;
$$;
select cron.unschedule(jobid) from cron.job where jobname = 'girs-public-pay-housekeeping';
select cron.schedule('girs-public-pay-housekeeping', '30 2 * * *', $$select public.public_pay_housekeeping()$$);

revoke all on function public.rate_limit_hit(text, integer, integer), public.public_pay_existing(uuid, text, uuid, text, text, text),
  public.public_pay_new(uuid, uuid, bigint, text, text, text, text, text, text, text, text, text), public.public_pay_housekeeping()
  from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, integer, integer), public.public_pay_existing(uuid, text, uuid, text, text, text),
  public.public_pay_new(uuid, uuid, bigint, text, text, text, text, text, text, text, text, text) to service_role;
