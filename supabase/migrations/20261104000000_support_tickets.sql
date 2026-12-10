-- Support tickets: taxpayers raise them, the relevant staff answer them
-- SRS: support and notifications (FR-NOT-01). Rules 1, 5, 6.
-- Routing: privacy tickets go to the DPO; payment, assessment, registration and technical tickets go to the officers and
-- supervisors whose LGA covers the taxpayer. Clients only read; every write goes through the `support` Edge Function.

create sequence public.support_ref_seq start 1001;

create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  taxpayer_id uuid not null references public.taxpayers (id),
  category text not null check (category in ('payment', 'assessment', 'registration', 'technical', 'privacy')),
  subject text not null check (char_length(subject) between 3 and 150),
  status text not null default 'open' check (status in ('open', 'answered', 'resolved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index support_tickets_taxpayer on public.support_tickets (taxpayer_id, created_at desc);
create index support_tickets_queue on public.support_tickets (status, category, created_at) where status <> 'resolved';
create trigger support_tickets_touch before update on public.support_tickets for each row execute function public.touch_updated_at();

create table public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets (id) on delete cascade,
  author_id uuid references auth.users (id),
  author_role text not null,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index support_messages_ticket on public.support_messages (ticket_id, created_at);

-- Free text stays out of the audit payload (Rule 6).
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
                             'refusal_reason', 'response_note', 'restriction_reason', 'display_name', 'business_name', 'tin',
                             'full_name', 'extension_reason', 'subject', 'body')) end
$$;
create trigger audit_support_tickets after insert or update or delete on public.support_tickets
  for each row execute function public.audit_row_change('id');
create trigger audit_support_messages after insert or update or delete on public.support_messages
  for each row execute function public.audit_row_change('id');

alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;
revoke all on public.support_tickets, public.support_messages from anon, authenticated;
grant select on public.support_tickets to authenticated;
-- Staff identities are never shown: only the author's role is selectable.
grant select (id, ticket_id, author_role, body, created_at) on public.support_messages to authenticated;

create policy support_tickets_select_own on public.support_tickets for select to authenticated
  using (taxpayer_id in (select public.my_taxpayer_ids()));
create policy support_tickets_select_staff on public.support_tickets for select to authenticated
  using (category <> 'privacy' and public.staff_can_see_taxpayer(taxpayer_id));
create policy support_tickets_select_dpo on public.support_tickets for select to authenticated
  using (category = 'privacy' and public.is_dpo());
-- A message is visible exactly when its ticket is (the subquery runs under the caller's own ticket policies).
create policy support_messages_select on public.support_messages for select to authenticated
  using (exists (select 1 from public.support_tickets t where t.id = ticket_id));

-- Can this user act on the ticket as staff? Privacy -> DPO; everything else -> officer or supervisor in scope.
create function public.support_staff_can(p_user uuid, p_taxpayer uuid, p_category text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case when p_category = 'privacy' then public.case_role(p_user) = 'dpo'
              else public.staff_in_scope(p_user, p_taxpayer) end
$$;
revoke all on function public.support_staff_can(uuid, uuid, text) from public, anon, authenticated;

create function public.support_create(p_actor uuid, p_category text, p_subject text, p_message text)
returns table (id uuid, reference text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  tp uuid;
  tid uuid;
  ref text;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  select t.id into tp from public.taxpayers t
   where t.user_id = p_actor
      or t.id in (select ba.business_taxpayer_id from public.business_agents ba where ba.agent_user_id = p_actor and ba.status = 'active')
   limit 1;
  if tp is null then raise exception 'not_found'; end if;
  if (select count(*) from public.support_tickets x where x.taxpayer_id = tp and x.created_at > now() - interval '1 day') >= 10 then
    raise exception 'too_many';
  end if;
  ref := 'TKT-' || to_char(now(), 'YY') || '-' || lpad(nextval('public.support_ref_seq')::text, 4, '0');
  insert into public.support_tickets (reference, taxpayer_id, category, subject)
  values (ref, tp, p_category, p_subject) returning public.support_tickets.id into tid;
  insert into public.support_messages (ticket_id, author_id, author_role, body) values (tid, p_actor, 'taxpayer', p_message);
  return query select tid, ref;
end;
$$;

-- Reply by the owner (reopens the ticket) or by the staff who may handle it (marks it answered, notifies the taxpayer).
create function public.support_reply(p_actor uuid, p_ticket uuid, p_message text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.support_tickets;
  owner boolean;
  v_role text := public.case_role(p_actor);
begin
  perform set_config('app.actor_id', p_actor::text, true);
  select * into t from public.support_tickets where id = p_ticket for update;
  if not found then raise exception 'not_found'; end if;
  owner := exists (select 1 from public.taxpayers x where x.id = t.taxpayer_id and x.user_id = p_actor)
        or exists (select 1 from public.business_agents ba where ba.business_taxpayer_id = t.taxpayer_id and ba.agent_user_id = p_actor and ba.status = 'active');
  if owner then
    insert into public.support_messages (ticket_id, author_id, author_role, body) values (t.id, p_actor, 'taxpayer', p_message);
    update public.support_tickets set status = 'open', resolved_at = null where id = t.id;
    return 'open';
  end if;
  if not public.support_staff_can(p_actor, t.taxpayer_id, t.category) then raise exception 'not_in_scope'; end if;
  insert into public.support_messages (ticket_id, author_id, author_role, body) values (t.id, p_actor, coalesce(v_role, 'staff'), p_message);
  update public.support_tickets set status = case when status = 'resolved' then 'resolved' else 'answered' end where id = t.id;
  insert into public.notices (taxpayer_id, kind, title, body)
  values (t.taxpayer_id, 'support', 'We replied to your support ticket', 'Ticket ' || t.reference || ' has a new reply. Open Support to read it.');
  return 'answered';
end;
$$;

create function public.support_set_status(p_actor uuid, p_ticket uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare t public.support_tickets;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  if p_status not in ('open', 'resolved') then raise exception 'invalid_status'; end if;
  select * into t from public.support_tickets where id = p_ticket for update;
  if not found then raise exception 'not_found'; end if;
  if not public.support_staff_can(p_actor, t.taxpayer_id, t.category) then raise exception 'not_in_scope'; end if;
  update public.support_tickets set status = p_status, resolved_at = case when p_status = 'resolved' then now() end where id = t.id;
  if p_status = 'resolved' then
    insert into public.notices (taxpayer_id, kind, title, body)
    values (t.taxpayer_id, 'support', 'Your support ticket was resolved', 'Ticket ' || t.reference || ' was marked resolved. Reply to it if you still need help.');
  end if;
end;
$$;

revoke all on function public.support_create(uuid, text, text, text), public.support_reply(uuid, uuid, text),
  public.support_set_status(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.support_create(uuid, text, text, text), public.support_reply(uuid, uuid, text),
  public.support_set_status(uuid, uuid, text) to service_role;

-- 'support' joins the notice kinds a taxpayer can mute for email.
create or replace function public.notification_kinds() returns text[] language sql immutable set search_path = '' as
$$ select array['assessment', 'payment', 'tcc', 'objection', 'return_query', 'dsr', 'reminder', 'support'] $$;
