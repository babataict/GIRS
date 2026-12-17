-- Taxpayer invoices in the portal, and the issuer's name on receipts [FR-PAY-01..04, UC-05]
-- Project owner's request, 2026-12-17. Rules 1, 2, 5, 6, 7.
--
-- 1. A signed-in taxpayer (individual or corporate) can raise a catalogue invoice for their own account and pay it.
--    Writes are service-role only, through the `payments` Edge Function; reads use the existing revenue_invoices_select_own policy.
-- 2. Invoices and assessments keep the name of whoever raised them, so a receipt stays correct if that account is later removed.

-- ---------------------------------------------------------------------------
-- Who raised it
-- ---------------------------------------------------------------------------
-- 'taxpayer' is separate from 'self' (the public page), whose unpaid invoices expire after three days.
alter table public.revenue_invoices drop constraint revenue_invoices_source_check;
alter table public.revenue_invoices
  add constraint revenue_invoices_source_check check (source in ('admin', 'self', 'taxpayer')),
  add column issued_by_name text check (char_length(issued_by_name) <= 200);
alter table public.assessments
  add column issued_by_name text check (char_length(issued_by_name) <= 200);

-- The name is personal data: it stays out of the audit log, which already records the actor's id.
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
                             'full_name', 'extension_reason', 'subject', 'body', 'payer_name', 'claim_hash', 'issued_by_name')) end
$$;

-- Set by the database on insert, never taken from the caller. Rows from before this migration stay null and
-- the receipt looks the name up instead.
create function public.set_issuer_name()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.issued_by_name := null;
  if tg_table_name = 'revenue_invoices' and to_jsonb(new) ->> 'source' = 'taxpayer' then
    select coalesce(nullif(t.business_name, ''), t.display_name) into new.issued_by_name
      from public.taxpayers t where t.id = new.taxpayer_id;
  elsif new.created_by is not null then
    select nullif(trim(p.full_name), '') into new.issued_by_name from public.profiles p where p.id = new.created_by;
  end if;
  new.issued_by_name := left(new.issued_by_name, 200);
  return new;
end;
$$;
revoke all on function public.set_issuer_name() from public, anon, authenticated;
create trigger revenue_invoices_issuer before insert on public.revenue_invoices for each row execute function public.set_issuer_name();
create trigger assessments_issuer before insert on public.assessments for each row execute function public.set_issuer_name();

-- ---------------------------------------------------------------------------
-- Raising a catalogue invoice: one shared rule set for the admin and the taxpayer
-- ---------------------------------------------------------------------------
create function public.insert_catalogue_invoice(p_actor uuid, p_taxpayer uuid, p_subhead uuid, p_amount_kobo bigint, p_note text, p_due date, p_source text)
returns table (id uuid, reference text, amount_kobo bigint)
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
  insert into public.revenue_invoices (reference, taxpayer_id, subhead_id, mda_name, head_name, subhead_name, description, amount_kobo, note, due_date, created_by, source)
  values (ref, p_taxpayer, s.id, m.name, h.name, s.name, m.code || ' - ' || h.name || ' - ' || s.name, amt, nullif(p_note, ''),
          coalesce(p_due, current_date + 30), p_actor, p_source)
  returning public.revenue_invoices.id into iid;
  return query select iid, ref, amt;
end;
$$;

create or replace function public.admin_create_invoice(p_actor uuid, p_taxpayer uuid, p_subhead uuid, p_amount_kobo bigint, p_note text, p_due date)
returns table (id uuid, reference text)
language plpgsql
security definer
set search_path = ''
as $$
declare inv record;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  if not public.is_active_admin(p_actor) then raise exception 'not_admin'; end if;
  select * into inv from public.insert_catalogue_invoice(p_actor, p_taxpayer, p_subhead, p_amount_kobo, p_note, p_due, 'admin');
  insert into public.notices (taxpayer_id, kind, title, body)
  values (p_taxpayer, 'payment', 'A new invoice was raised for you', 'Invoice ' || inv.reference || ' is ready for payment. Open Invoices to view and pay it.');
  return query select inv.id, inv.reference;
end;
$$;

-- True when the user is the taxpayer, or an active agent of the business.
create function public.acts_for_taxpayer(p_user uuid, p_taxpayer uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.taxpayers t where t.id = p_taxpayer and t.user_id = p_user)
      or exists (select 1 from public.business_agents ba where ba.business_taxpayer_id = p_taxpayer and ba.agent_user_id = p_user and ba.status = 'active')
$$;

create function public.taxpayer_create_invoice(p_actor uuid, p_taxpayer uuid, p_subhead uuid, p_amount_kobo bigint, p_note text, p_due date)
returns table (id uuid, reference text, amount_kobo bigint)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('app.actor_id', p_actor::text, true);
  if not public.acts_for_taxpayer(p_actor, p_taxpayer) then raise exception 'not_found'; end if;
  return query select i.id, i.reference, i.amount_kobo
    from public.insert_catalogue_invoice(p_actor, p_taxpayer, p_subhead, p_amount_kobo, p_note, p_due, 'taxpayer') i;
end;
$$;

-- Starts paying an unpaid catalogue invoice that belongs to the caller, whoever raised it.
create function public.taxpayer_pay_invoice(p_actor uuid, p_invoice uuid, p_method text, p_reference text)
returns table (id uuid, amount_kobo bigint, label text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  ri public.revenue_invoices;
  pid uuid;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  select * into ri from public.revenue_invoices where revenue_invoices.id = p_invoice for update;
  if not found or ri.taxpayer_id is null or not public.acts_for_taxpayer(p_actor, ri.taxpayer_id) then raise exception 'not_found'; end if;
  if ri.status = 'paid' then raise exception 'already_paid'; end if;
  if ri.status <> 'unpaid' then raise exception 'invalid_state'; end if;
  -- Earlier unfinished attempts are abandoned (a late confirmation of one is still handled safely).
  update public.payments set status = 'failed' where revenue_invoice_id = ri.id and status = 'pending';
  insert into public.payments (reference, revenue_invoice_id, taxpayer_id, amount_kobo, method)
  values (p_reference, ri.id, ri.taxpayer_id, ri.amount_kobo, p_method) returning public.payments.id into pid;
  return query select pid, ri.amount_kobo, ri.reference;
end;
$$;

-- Internal helpers are not callable by anyone directly; the two entry points are service-role only.
revoke all on function public.insert_catalogue_invoice(uuid, uuid, uuid, bigint, text, date, text), public.acts_for_taxpayer(uuid, uuid),
  public.taxpayer_create_invoice(uuid, uuid, uuid, bigint, text, date), public.taxpayer_pay_invoice(uuid, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.taxpayer_create_invoice(uuid, uuid, uuid, bigint, text, date),
  public.taxpayer_pay_invoice(uuid, uuid, text, text) to service_role;
