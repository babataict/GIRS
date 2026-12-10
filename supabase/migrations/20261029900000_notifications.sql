-- Phase 10: notifications (in-app and email; SMS is out of scope for the MVP)
-- SRS: FR-NOT-01 to 03. Rules 1, 6.

-- ---------------------------------------------------------------------------
-- In-app [FR-NOT-01]: taxpayers mark their own notices as read
-- ---------------------------------------------------------------------------

create index notices_taxpayer_unread on public.notices (taxpayer_id, created_at desc) where read_at is null;

create function public.mark_notices_read(p_ids uuid[] default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare n integer;
begin
  update public.notices set read_at = now()
   where read_at is null
     and taxpayer_id in (select public.my_taxpayer_ids())
     and (p_ids is null or id = any (p_ids));
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.mark_notices_read(uuid[]) from public, anon;
grant execute on function public.mark_notices_read(uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- Preferences [FR-NOT-03]. In-app notices are always kept (they are the record); email is the taxpayer's choice.
-- ---------------------------------------------------------------------------

create table public.notification_preferences (
  taxpayer_id uuid primary key references public.taxpayers (id) on delete cascade,
  email_enabled boolean not null default true,
  email_muted_kinds text[] not null default '{}',
  updated_at timestamptz not null default now()
);
alter table public.notification_preferences enable row level security;
revoke all on public.notification_preferences from anon, authenticated;
grant select on public.notification_preferences to authenticated;
create policy notification_preferences_select_own on public.notification_preferences for select to authenticated
  using (taxpayer_id in (select public.my_taxpayer_ids()));
create trigger audit_notification_preferences after insert or update or delete on public.notification_preferences
  for each row execute function public.audit_row_change('taxpayer_id');

create function public.notification_kinds() returns text[] language sql immutable set search_path = '' as
$$ select array['assessment', 'payment', 'tcc', 'objection', 'return_query', 'dsr', 'reminder'] $$;

create function public.set_notification_preferences(p_email_enabled boolean, p_muted text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare tp uuid;
begin
  select id into tp from public.my_taxpayer_ids() id limit 1;
  if tp is null then raise exception 'not_found'; end if;
  if exists (select 1 from unnest(coalesce(p_muted, '{}')) k where k <> all (public.notification_kinds())) then raise exception 'invalid_kind'; end if;
  perform set_config('app.actor_id', (select auth.uid())::text, true);
  insert into public.notification_preferences (taxpayer_id, email_enabled, email_muted_kinds, updated_at)
  values (tp, p_email_enabled, coalesce(p_muted, '{}'), now())
  on conflict (taxpayer_id) do update set email_enabled = excluded.email_enabled, email_muted_kinds = excluded.email_muted_kinds, updated_at = now();
end;
$$;
revoke all on function public.set_notification_preferences(boolean, text[]) from public, anon;
grant execute on function public.set_notification_preferences(boolean, text[]) to authenticated;

-- ---------------------------------------------------------------------------
-- Email outbox [FR-NOT-02]: every new notice that the taxpayer wants by email is queued once.
-- The dispatcher Edge Function sends it; the row records only status and an error code, never the address or text.
-- ---------------------------------------------------------------------------

create table public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  notice_id uuid not null references public.notices (id) on delete cascade,
  taxpayer_id uuid not null references public.taxpayers (id) on delete cascade,
  channel text not null default 'email' check (channel in ('email')),
  status text not null default 'pending' check (status in ('pending', 'sent', 'mocked', 'failed', 'skipped')),
  attempts smallint not null default 0,
  last_error text check (char_length(last_error) <= 100),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (notice_id, channel)
);
create index notification_outbox_pending on public.notification_outbox (created_at) where status = 'pending';
alter table public.notification_outbox enable row level security;
revoke all on public.notification_outbox from anon, authenticated;
grant select on public.notification_outbox to authenticated;
create policy notification_outbox_select_own on public.notification_outbox for select to authenticated
  using (taxpayer_id in (select public.my_taxpayer_ids()));

create function public.notices_enqueue_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare p public.notification_preferences;
begin
  select * into p from public.notification_preferences where taxpayer_id = new.taxpayer_id;
  if found and (not p.email_enabled or new.kind = any (p.email_muted_kinds)) then return null; end if;
  if not exists (select 1 from public.taxpayers t where t.id = new.taxpayer_id and t.email_enc is not null) then return null; end if;
  insert into public.notification_outbox (notice_id, taxpayer_id) values (new.id, new.taxpayer_id) on conflict do nothing;
  return null;
end;
$$;
create trigger notices_enqueue_email after insert on public.notices
  for each row execute function public.notices_enqueue_email();

-- ---------------------------------------------------------------------------
-- Scheduled dispatch: pg_cron calls the dispatcher through pg_net every 5 minutes.
-- The URL and shared secret live in a table no client can read (set by scripts/configure-dispatch.mjs).
-- ---------------------------------------------------------------------------

create table public.internal_config (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
alter table public.internal_config enable row level security;
revoke all on public.internal_config from anon, authenticated;

create extension if not exists pg_net;

create function public.dispatch_notifications()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u text := (select value from public.internal_config where key = 'dispatch_url');
  s text := (select value from public.internal_config where key = 'dispatch_secret');
begin
  if u is null or s is null then return; end if;
  if not exists (select 1 from public.notification_outbox where status = 'pending') then return; end if;
  perform net.http_post(url := u, headers := jsonb_build_object('content-type', 'application/json', 'x-dispatch-secret', s), body := '{}'::jsonb);
end;
$$;
revoke all on function public.dispatch_notifications() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'girs-notify-dispatch';
select cron.schedule('girs-notify-dispatch', '*/5 * * * *', $$select public.dispatch_notifications()$$);
