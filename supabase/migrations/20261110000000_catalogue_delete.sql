-- Admin can delete an MDA, revenue head or sub-head [FR-ADM-02]. Deleting an MDA or head removes what is under it.
-- Blocked while any unpaid invoice still uses it. Paid and cancelled invoices keep their own copy of the names, so history is intact.
create function public.revenue_delete(p_actor uuid, p_table text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  subs uuid[];
begin
  perform set_config('app.actor_id', p_actor::text, true);
  if not public.is_active_admin(p_actor) then raise exception 'not_admin'; end if;
  if p_table = 'mdas' then
    select coalesce(array_agg(s.id), '{}') into subs from public.revenue_subheads s join public.revenue_heads h on h.id = s.head_id where h.mda_id = p_id;
  elsif p_table = 'revenue_heads' then
    select coalesce(array_agg(s.id), '{}') into subs from public.revenue_subheads s where s.head_id = p_id;
  elsif p_table = 'revenue_subheads' then
    subs := array[p_id];
  else
    raise exception 'invalid_table';
  end if;
  if exists (select 1 from public.revenue_invoices i where i.subhead_id = any (subs) and i.status = 'unpaid') then raise exception 'in_use_unpaid'; end if;
  update public.revenue_invoices set subhead_id = null where subhead_id = any (subs);
  if p_table = 'mdas' then
    delete from public.revenue_subheads where id = any (subs);
    delete from public.revenue_heads where mda_id = p_id;
    delete from public.mdas where id = p_id;
  elsif p_table = 'revenue_heads' then
    delete from public.revenue_subheads where head_id = p_id;
    delete from public.revenue_heads where id = p_id;
  else
    delete from public.revenue_subheads where id = p_id;
  end if;
  if not found then raise exception 'not_found'; end if;
end;
$$;
revoke all on function public.revenue_delete(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.revenue_delete(uuid, text, uuid) to service_role;
