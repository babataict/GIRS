-- Optional MFA for staff (except system admins) and staff account deletion (project owner's decision, 2026-11-03)
-- SRS: SR-05 (narrowed), FR-ADM-01. Rules 1, 5.

-- has_aal2() now means "the session meets the MFA rule", so every policy and function that calls it follows:
--   * a TOTP-verified session (aal2) always passes;
--   * system admins must have aal2;
--   * everyone else passes without MFA, unless they have enrolled an authenticator, in which case they must verify it.
create or replace function public.has_aal2()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
      or (
        public.current_app_role() is distinct from 'system_admin'
        and not exists (select 1 from auth.mfa_factors f where f.user_id = (select auth.uid()) and f.status = 'verified')
      )
$$;
revoke all on function public.has_aal2() from public, anon;
grant execute on function public.has_aal2() to authenticated, service_role;

-- Delete a staff account. The sign-in itself is removed by the Edge Function (Supabase Auth soft delete, so the
-- records this person created or decided keep their reference). Here: role and LGAs removed, name cleared, profile
-- closed; the audit log attributes the deletion to the acting admin.
create function public.admin_delete_staff(p_actor uuid, p_target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_role public.app_role;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  if not public.is_active_admin(p_actor) then raise exception 'not_admin'; end if;
  if p_actor = p_target then raise exception 'self_change'; end if;
  select role into v_role from public.user_roles where user_id = p_target;
  if v_role is null or v_role in ('taxpayer', 'business_agent') then raise exception 'not_staff'; end if;
  update public.role_change_requests set status = 'cancelled' where target_user = p_target and status = 'pending';
  delete from public.staff_assignments where user_id = p_target;
  delete from public.user_roles where user_id = p_target;
  update public.profiles set status = 'deactivated', full_name = 'Deleted user', updated_at = now() where id = p_target;
end;
$$;
revoke all on function public.admin_delete_staff(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_delete_staff(uuid, uuid) to service_role;
