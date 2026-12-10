-- Custom admin roles with permissions, plus the dashboard and report queries [FR-ADM-01, FR-ADM-02, FR-ADM-06]
-- Project owner's request, 2026-11-14. Rules 1, 4, 5.
-- A custom role is a named set of permissions for the administration console. Built-in System Admin keeps every permission.
-- Permissions are checked in the database (reads) and in the Edge Functions (writes); the browser only hides what is not allowed.

create table public.admin_roles (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 3 and 40),
  description text check (char_length(description) <= 200),
  permissions text[] not null default '{}',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.admin_roles enable row level security;   -- no policies: service role and the functions below only
revoke all on public.admin_roles from anon, authenticated;
create trigger audit_admin_roles after insert or update or delete on public.admin_roles for each row execute function public.audit_row_change('id');

-- A staff account may carry a custom role and/or its own permission list (null = unrestricted, as today).
alter table public.user_roles
  add column admin_role_id uuid references public.admin_roles (id) on delete set null,
  add column permissions text[];

-- ---------------------------------------------------------------------------
-- Effective permissions
-- ---------------------------------------------------------------------------
-- '{*}' = unrestricted system admin. Empty = not an active admin.
create function public.permissions_of(p_user uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select case when ur.permissions is null and r.id is null then array['*']
                 else coalesce(ur.permissions, r.permissions, '{}') end
       from public.user_roles ur
       join public.profiles p on p.id = ur.user_id and p.status = 'active'
       left join public.admin_roles r on r.id = ur.admin_role_id
      where ur.user_id = p_user and ur.role = 'system_admin'),
    '{}')
$$;

create function public.has_permission(p_user uuid, p_perm text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select '*' = any (public.permissions_of(p_user)) or p_perm = any (public.permissions_of(p_user))
$$;

-- For the browser's own session: JWT admin with a verified second factor, and the permission.
create function public.admin_can(p_perm text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select public.is_system_admin() and public.has_permission(auth.uid(), p_perm) $$;

create function public.my_permissions()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$ select case when public.is_system_admin() then public.permissions_of(auth.uid()) else '{}'::text[] end $$;

revoke all on function public.permissions_of(uuid), public.has_permission(uuid, text) from public, anon, authenticated;
grant execute on function public.permissions_of(uuid), public.has_permission(uuid, text) to service_role;
revoke all on function public.admin_can(text), public.my_permissions() from public, anon;
grant execute on function public.admin_can(text), public.my_permissions() to authenticated, service_role;

-- Existing admin reads now also need the matching permission.
do $$
declare
  f record;
  def text;
begin
  for f in select * from (values
    ('admin_taxpayer_list', 'taxpayers.view'), ('admin_taxpayer_detail', 'taxpayers.view'),
    ('admin_invoice_list', 'invoices.view'), ('admin_payment_log', 'payments.view'),
    ('admin_revenue_series', 'analytics.view'), ('admin_revenue_breakdown', 'analytics.view')) as v(name, perm)
  loop
    select pg_get_functiondef(p.oid) into def from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = f.name;
    if def is null or position('public.is_system_admin()' in def) = 0 then raise exception 'cannot patch %', f.name; end if;
    execute replace(def, 'public.is_system_admin()', format('public.admin_can(%L)', f.perm));
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Role management (service role, called by the admin-users Edge Function)
-- ---------------------------------------------------------------------------
create function public.admin_role_save(p_actor uuid, p_id uuid, p_name text, p_description text, p_permissions text[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare rid uuid;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  if not public.is_active_admin(p_actor) then raise exception 'not_admin'; end if;
  if p_id is null then
    insert into public.admin_roles (name, description, permissions, created_by) values (p_name, p_description, p_permissions, p_actor) returning id into rid;
  else
    update public.admin_roles set name = p_name, description = p_description, permissions = p_permissions, updated_at = now() where id = p_id returning id into rid;
    if rid is null then raise exception 'not_found'; end if;
  end if;
  return rid;
end;
$$;

create function public.admin_role_delete(p_actor uuid, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('app.actor_id', p_actor::text, true);
  if not public.is_active_admin(p_actor) then raise exception 'not_admin'; end if;
  if exists (select 1 from public.user_roles where admin_role_id = p_id) then raise exception 'role_in_use'; end if;
  delete from public.admin_roles where id = p_id;
  if not found then raise exception 'not_found'; end if;
end;
$$;

-- Sets which custom role and which permission list a staff account carries. Both null = unrestricted (or not an admin role).
create function public.admin_set_permissions(p_actor uuid, p_target uuid, p_admin_role uuid, p_permissions text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('app.actor_id', p_actor::text, true);
  if not public.is_active_admin(p_actor) then raise exception 'not_admin'; end if;
  if (p_admin_role is not null or p_permissions is not null)
     and not exists (select 1 from public.user_roles where user_id = p_target and role = 'system_admin') then raise exception 'not_admin_role'; end if;
  update public.user_roles set admin_role_id = p_admin_role, permissions = p_permissions where user_id = p_target;
  if not found then raise exception 'not_found'; end if;
end;
$$;

revoke all on function public.admin_role_save(uuid, uuid, text, text, text[]), public.admin_role_delete(uuid, uuid),
  public.admin_set_permissions(uuid, uuid, uuid, text[]) from public, anon, authenticated;
grant execute on function public.admin_role_save(uuid, uuid, text, text, text[]), public.admin_role_delete(uuid, uuid),
  public.admin_set_permissions(uuid, uuid, uuid, text[]) to service_role;

-- ---------------------------------------------------------------------------
-- Taxpayer record edits (service role; the Edge Function encrypts phone and email first)
-- ---------------------------------------------------------------------------
create function public.admin_update_taxpayer(
  p_actor uuid, p_id uuid, p_display_name text, p_business_name text, p_lga text, p_status text,
  p_phone_enc text, p_phone_hint text, p_phone_bidx text, p_email_enc text, p_email_hint text, p_email_bidx text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('app.actor_id', p_actor::text, true);
  if not public.has_permission(p_actor, 'taxpayers.edit') then raise exception 'not_admin'; end if;
  update public.taxpayers set
    display_name = coalesce(p_display_name, display_name),
    business_name = case when p_business_name is null then business_name when p_business_name = '' then null else p_business_name end,
    lga = coalesce(p_lga, lga),
    status = coalesce(p_status, status),
    phone_enc = coalesce(p_phone_enc, phone_enc), phone_hint = coalesce(p_phone_hint, phone_hint), phone_bidx = coalesce(p_phone_bidx, phone_bidx),
    email_enc = coalesce(p_email_enc, email_enc), email_hint = coalesce(p_email_hint, email_hint), email_bidx = coalesce(p_email_bidx, email_bidx),
    updated_at = now()
  where id = p_id;
  if not found then raise exception 'not_found'; end if;
end;
$$;
revoke all on function public.admin_update_taxpayer(uuid, uuid, text, text, text, text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.admin_update_taxpayer(uuid, uuid, text, text, text, text, text, text, text, text, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- Collections: one row per confirmed payment, with who and what it was for
-- ---------------------------------------------------------------------------
create function public.payment_facts()
returns table (id uuid, reference text, receipt_no text, paid_at timestamptz, paid_on date, amount_kobo bigint, method text, taxpayer_id uuid,
               payer text, tin text, mda text, head text, subhead text, item text, invoice_ref text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.reference, p.receipt_no, p.paid_at, (p.paid_at at time zone 'Africa/Lagos')::date, p.amount_kobo, p.method, p.taxpayer_id,
         coalesce(t.display_name, i.payer_name, 'Guest payer'), coalesce(t.tin, 'Not registered'),
         case when a.id is not null then 'Gombe State Internal Revenue Service' else coalesce(i.mda_name, 'Other') end,
         case when a.id is not null then 'Taxes' else coalesce(i.head_name, 'Other') end,
         case when a.id is not null then tt.name else coalesce(i.subhead_name, 'Other') end,
         coalesce(tt.name || ' assessment, ' || a.period_label, i.description, 'Payment'), coalesce(a.reference, i.reference, '')
    from public.payments p
    left join public.taxpayers t on t.id = p.taxpayer_id
    left join public.assessments a on a.id = p.assessment_id
    left join public.tax_types tt on tt.id = a.tax_type_id
    left join public.revenue_invoices i on i.id = p.revenue_invoice_id
   where p.status = 'paid' and not p.needs_refund and p.paid_at is not null
$$;
revoke all on function public.payment_facts() from public, anon, authenticated;

-- Rows for the collections report (and its CSV download).
create function public.admin_collection_report(p_from date, p_to date, p_mda text default null, p_method text default null, p_search text default null,
                                               p_limit integer default 1000, p_offset integer default 0)
returns table (id uuid, reference text, receipt_no text, paid_at timestamptz, amount_kobo bigint, method text, payer text, tin text,
               mda text, head text, subhead text, item text, invoice_ref text, total_count bigint, total_kobo bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.admin_can('reports.view') then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
    select f.id, f.reference, f.receipt_no, f.paid_at, f.amount_kobo, f.method, f.payer, f.tin, f.mda, f.head, f.subhead, f.item, f.invoice_ref,
           count(*) over (), (sum(f.amount_kobo) over ())::bigint
      from public.payment_facts() f
     where f.paid_on between p_from and p_to
       and (coalesce(p_mda, '') = '' or f.mda = p_mda)
       and (coalesce(p_method, '') = '' or f.method = p_method)
       and (coalesce(p_search, '') = '' or position(lower(p_search) in lower(f.payer || ' ' || f.tin || ' ' || f.reference || ' ' || coalesce(f.receipt_no, '') || ' ' || f.item)) > 0)
     order by f.paid_at desc
     limit least(greatest(coalesce(p_limit, 1000), 1), 5000) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

-- Totals and breakdowns for a period, optionally for one MDA and/or method.
create function public.admin_collection_summary(p_from date, p_to date, p_mda text default null, p_method text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare r jsonb;
begin
  if not public.admin_can('reports.view') then raise exception 'not allowed' using errcode = '42501'; end if;
  with f as (
    select * from public.payment_facts() x
     where x.paid_on between p_from and p_to and (coalesce(p_mda, '') = '' or x.mda = p_mda) and (coalesce(p_method, '') = '' or x.method = p_method)
  )
  select jsonb_build_object(
    'totalKobo', coalesce((select sum(amount_kobo) from f), 0),
    'count', (select count(*) from f),
    'payers', (select count(distinct coalesce(taxpayer_id::text, payer)) from f),
    'byMda', coalesce((select jsonb_agg(jsonb_build_object('label', mda, 'kobo', k, 'count', c) order by k desc) from (select mda, sum(amount_kobo) k, count(*) c from f group by mda) s), '[]'),
    'byHead', coalesce((select jsonb_agg(jsonb_build_object('label', mda || ' > ' || head || ' > ' || subhead, 'kobo', k, 'count', c) order by k desc) from (select mda, head, subhead, sum(amount_kobo) k, count(*) c from f group by mda, head, subhead) s), '[]'),
    'byMethod', coalesce((select jsonb_agg(jsonb_build_object('label', method, 'kobo', k, 'count', c) order by k desc) from (select method, sum(amount_kobo) k, count(*) c from f group by method) s), '[]'),
    'byDay', coalesce((select jsonb_agg(jsonb_build_object('day', d, 'kobo', k, 'count', c) order by d) from (select paid_on d, sum(amount_kobo) k, count(*) c from f group by paid_on) s), '[]')
  ) into r;
  return r;
end;
$$;

-- Distinct MDA names that have collections (for the filter list).
create function public.admin_collection_mdas()
returns table (mda text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.admin_can('reports.view') then raise exception 'not allowed' using errcode = '42501'; end if;
  return query select distinct f.mda from public.payment_facts() f order by 1;
end;
$$;

-- One row per month that has collections.
create function public.admin_monthly_report()
returns table (month date, collected_kobo bigint, payments_count bigint, payers bigint, average_kobo bigint, invoiced_kobo bigint, invoices_count bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.admin_can('reports.view') then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
    with c as (select date_trunc('month', f.paid_on)::date m, sum(f.amount_kobo) k, count(*) n, count(distinct coalesce(f.taxpayer_id::text, f.payer)) p from public.payment_facts() f group by 1),
         v as (select date_trunc('month', (r.created_at at time zone 'Africa/Lagos'))::date m, sum(r.amount_kobo) k, count(*) n from public.invoice_rows() r group by 1)
    select coalesce(c.m, v.m), coalesce(c.k, 0)::bigint, coalesce(c.n, 0)::bigint, coalesce(c.p, 0)::bigint,
           case when coalesce(c.n, 0) > 0 then (c.k / c.n)::bigint else 0 end, coalesce(v.k, 0)::bigint, coalesce(v.n, 0)::bigint
      from c full join v on v.m = c.m
     order by 1 desc;
end;
$$;

-- Registered taxpayers ranked by what they have paid against what was billed.
create function public.admin_taxpayer_performance(p_from date, p_to date, p_search text default null, p_limit integer default 100, p_offset integer default 0)
returns table (taxpayer_id uuid, name text, tin text, taxpayer_type text, lga text, invoiced_kobo bigint, paid_kobo bigint, outstanding_kobo bigint,
               invoices_count bigint, paid_count bigint, last_payment timestamptz, rate_pct integer, total_count bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.admin_can('reports.view') then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
    with inv as (
      select r.taxpayer_id tid, sum(r.amount_kobo) billed, sum(r.amount_kobo) filter (where r.status = 'paid') paid,
             sum(r.amount_kobo) filter (where r.status = 'unpaid') owed, count(*) n, count(*) filter (where r.status = 'paid') np, max(r.paid_at) last_paid
        from public.invoice_rows() r
       where r.taxpayer_id is not null and r.status <> 'cancelled' and (r.created_at at time zone 'Africa/Lagos')::date between p_from and p_to
       group by r.taxpayer_id)
    select t.id, t.display_name, t.tin, t.taxpayer_type, t.lga, coalesce(i.billed, 0)::bigint, coalesce(i.paid, 0)::bigint, coalesce(i.owed, 0)::bigint,
           coalesce(i.n, 0)::bigint, coalesce(i.np, 0)::bigint, i.last_paid,
           case when coalesce(i.billed, 0) > 0 then round(100.0 * coalesce(i.paid, 0) / i.billed)::integer else 0 end,
           count(*) over ()
      from inv i join public.taxpayers t on t.id = i.tid
     where coalesce(p_search, '') = '' or position(lower(p_search) in lower(t.display_name || ' ' || t.tin)) > 0
     order by coalesce(i.paid, 0) desc, t.display_name
     limit least(greatest(coalesce(p_limit, 100), 1), 5000) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

-- Everything the dashboard shows in one call.
create function public.admin_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r jsonb;
  today date := (now() at time zone 'Africa/Lagos')::date;
  m0 date := date_trunc('month', now() at time zone 'Africa/Lagos')::date;
begin
  if not public.admin_can('analytics.view') then raise exception 'not allowed' using errcode = '42501'; end if;
  with f as (select * from public.payment_facts()),
       inv as (select * from public.invoice_rows() where status <> 'cancelled')
  select jsonb_build_object(
    'today', jsonb_build_object('kobo', coalesce((select sum(amount_kobo) from f where paid_on = today), 0), 'count', (select count(*) from f where paid_on = today)),
    'month', jsonb_build_object('kobo', coalesce((select sum(amount_kobo) from f where paid_on >= m0), 0), 'count', (select count(*) from f where paid_on >= m0)),
    'prevMonth', jsonb_build_object('kobo', coalesce((select sum(amount_kobo) from f where paid_on >= (m0 - interval '1 month')::date and paid_on < m0), 0)),
    'allTime', jsonb_build_object('kobo', coalesce((select sum(amount_kobo) from f), 0), 'count', (select count(*) from f)),
    'invoices', jsonb_build_object(
      'paid', (select count(*) from inv where status = 'paid'), 'unpaid', (select count(*) from inv where status = 'unpaid'),
      'paidKobo', coalesce((select sum(amount_kobo) from inv where status = 'paid'), 0), 'unpaidKobo', coalesce((select sum(amount_kobo) from inv where status = 'unpaid'), 0)),
    'taxpayers', jsonb_build_object('total', (select count(*) from public.taxpayers), 'new30', (select count(*) from public.taxpayers where created_at > now() - interval '30 days')),
    'daily', (select jsonb_agg(jsonb_build_object('day', d, 'kobo', coalesce(k, 0), 'count', coalesce(c, 0)) order by d)
                from generate_series(today - 29, today, interval '1 day') g(d)
                left join (select paid_on, sum(amount_kobo) k, count(*) c from f group by paid_on) s on s.paid_on = g.d::date),
    'monthly', (select jsonb_agg(jsonb_build_object('month', d, 'kobo', coalesce(k, 0), 'count', coalesce(c, 0)) order by d)
                  from generate_series(m0 - interval '11 months', m0, interval '1 month') g(d)
                  left join (select date_trunc('month', paid_on)::date mm, sum(amount_kobo) k, count(*) c from f group by 1) s on s.mm = g.d::date),
    'byMda', coalesce((select jsonb_agg(jsonb_build_object('label', mda, 'kobo', k) order by k desc) from (select mda, sum(amount_kobo) k from f group by mda) s), '[]'),
    'byMethod', coalesce((select jsonb_agg(jsonb_build_object('label', method, 'kobo', k) order by k desc) from (select method, sum(amount_kobo) k from f group by method) s), '[]'),
    'topPayers', coalesce((select jsonb_agg(jsonb_build_object('name', payer, 'tin', tin, 'kobo', k, 'count', c) order by k desc)
                             from (select payer, tin, sum(amount_kobo) k, count(*) c from f group by payer, tin order by 3 desc limit 5) s), '[]')
  ) into r;
  return r;
end;
$$;

revoke all on function public.admin_collection_report(date, date, text, text, text, integer, integer), public.admin_collection_summary(date, date, text, text),
  public.admin_collection_mdas(), public.admin_monthly_report(), public.admin_taxpayer_performance(date, date, text, integer, integer), public.admin_dashboard()
  from public, anon;
grant execute on function public.admin_collection_report(date, date, text, text, text, integer, integer), public.admin_collection_summary(date, date, text, text),
  public.admin_collection_mdas(), public.admin_monthly_report(), public.admin_taxpayer_performance(date, date, text, integer, integer), public.admin_dashboard()
  to authenticated;
