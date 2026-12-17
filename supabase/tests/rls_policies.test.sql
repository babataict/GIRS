-- pgTAP: every RLS policy, structural and behavioural [Phase 11; SR-06, SR-16, PR-12, PR-13, Rule 1]
-- Run with: npm run test:db:remote (linked project, one transaction, always rolled back) or `supabase test db` (Docker).
-- Synthetic fixtures only. Each policy is exercised with a user it should admit and one it should refuse.
-- Counts are limited to the fixtures, so other synthetic data in the project (e.g. the demo seed) does not matter.
begin;
select * from no_plan();

-- ---------------------------------------------------------------------------
-- Structure
-- ---------------------------------------------------------------------------

select is(
  (select coalesce(string_agg(c.relname, ', '), '') from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  '', 'RLS is enabled on every public table [Rule 1]');

select is(
  (select coalesce(string_agg(c.relname, ', ' order by c.relname), '') from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
      and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname)),
  'auth_attempts, internal_config, payment_events, reauth_otps, registration_otps',
  'only the service-only tables have no policy (deny by default) [Rule 1]');

select is(
  (select coalesce(string_agg(c.relname, ', ' order by c.relname), '') from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'v')
      and (has_table_privilege('authenticated', c.oid, 'INSERT') or has_table_privilege('authenticated', c.oid, 'DELETE')
           or has_table_privilege('anon', c.oid, 'INSERT') or has_table_privilege('anon', c.oid, 'UPDATE') or has_table_privilege('anon', c.oid, 'DELETE'))),
  '', 'clients can insert or delete nothing; all writes go through Edge Functions [Rule 2]');

select is(
  (select coalesce(string_agg(p.proname, ', ' order by p.proname), '') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'EXECUTE')),
  '', 'anonymous users can execute no security-definer function');

select is(
  (select coalesce(string_agg(p.proname, ', ' order by p.proname), '') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef and has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  'admin_approval_queue, admin_invoice_list, admin_objection_queue, admin_payment_log, admin_platform_stats, admin_revenue_breakdown, admin_revenue_series, admin_taxpayer_detail, admin_taxpayer_list, analytics_assessments_by_lga, analytics_assessments_by_tax_type, audit_search, compliance_metrics, has_aal2, mark_notices_read, my_taxpayer_ids, set_notification_preferences, staff_can_see_taxpayer, staff_mfa_summary, tcc_compliance, verify_audit_chain',
  'signed-in users can execute only the security-definer functions that check the caller themselves');

select is(
  (select coalesce(string_agg(c.relname, ', ' order by c.relname), '') from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'v') and has_table_privilege('anon', c.oid, 'SELECT')),
  'consent_purposes, data_catalog, lgas, privacy_notice_versions, tax_rules, tax_types',
  'anonymous users can read only public reference data');

select ok(not has_column_privilege('authenticated', 'public.taxpayers', 'nin_enc', 'SELECT')
          and not has_column_privilege('authenticated', 'public.taxpayers', 'phone_bidx', 'SELECT'),
  'ciphertext and blind-index columns are never granted to clients [Rule 3, Rule 4]');
select ok(not has_column_privilege('authenticated', 'public.access_log', 'actor_id', 'SELECT')
          and not has_column_privilege('authenticated', 'public.access_log', 'fields', 'SELECT'),
  'staff identity and revealed field names in access_log are hidden from clients [PR-12]');
select ok((select count(*) from pg_policies where tablename in ('profiles', 'user_roles', 'staff_assignments') and roles::text = '{supabase_auth_admin}') = 3,
  'the access-token hook (supabase_auth_admin) has read policies on profiles, user_roles and staff_assignments');

-- ---------------------------------------------------------------------------
-- Fixtures (as the table owner; triggers create profiles, roles, audit rows)
-- ---------------------------------------------------------------------------

insert into auth.users (id, email) values
  ('10000000-0000-0000-0000-00000000000a', 'rls.a@example.test'),
  ('10000000-0000-0000-0000-00000000000b', 'rls.b@example.test'),
  ('10000000-0000-0000-0000-00000000000c', 'rls.agent@example.test'),
  ('10000000-0000-0000-0000-0000000000f1', 'rls.officer.gombe@example.test'),
  ('10000000-0000-0000-0000-0000000000f2', 'rls.officer.dukku@example.test'),
  ('10000000-0000-0000-0000-0000000000d0', 'rls.dpo@example.test'),
  ('10000000-0000-0000-0000-0000000000ad', 'rls.admin@example.test');
update public.user_roles set role = 'business_agent' where user_id = '10000000-0000-0000-0000-00000000000c';
update public.user_roles set role = 'tax_officer' where user_id in ('10000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-0000000000f2');
update public.user_roles set role = 'dpo' where user_id = '10000000-0000-0000-0000-0000000000d0';
update public.user_roles set role = 'system_admin' where user_id = '10000000-0000-0000-0000-0000000000ad';
insert into public.staff_assignments (user_id, lga) values
  ('10000000-0000-0000-0000-0000000000f1', 'Gombe'), ('10000000-0000-0000-0000-0000000000f2', 'Dukku');

insert into public.taxpayers (id, user_id, tin, taxpayer_type, lga, status, display_name, email_enc, email_hint) values
  ('20000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'GM-RLS-0001', 'individual', 'Gombe', 'active', 'RLS Person A', 'v1.x.y', 'a***@example.test'),
  ('20000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000b', 'GM-RLS-0002', 'individual', 'Dukku', 'active', 'RLS Person B', null, null),
  ('20000000-0000-0000-0000-00000000000c', null, 'GM-RLS-0003', 'business', 'Gombe', 'active', 'RLS Business C', null, null);
insert into public.business_agents (business_taxpayer_id, agent_user_id) values ('20000000-0000-0000-0000-00000000000c', '10000000-0000-0000-0000-00000000000c');

insert into public.returns (id, taxpayer_id, tax_type_id, period_label, declared_kobo, status) values
  ('30000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-00000000000a', 'da', 'RLS-2026', 100, 'submitted'),
  ('30000000-0000-0000-0000-00000000000b', '20000000-0000-0000-0000-00000000000b', 'da', 'RLS-2026', 100, 'submitted');
insert into public.documents (taxpayer_id, doc_type, storage_path, mime_type, size_bytes, sha256) values
  ('20000000-0000-0000-0000-00000000000a', 'supporting', 'rls/a', 'application/pdf', 1, 'x'),
  ('20000000-0000-0000-0000-00000000000b', 'supporting', 'rls/b', 'application/pdf', 1, 'x');
insert into public.assessments (id, reference, taxpayer_id, tax_type_id, period_label, amount_kobo, due_date, status, created_by, proposed_by, issued_at) values
  ('40000000-0000-0000-0000-00000000000a', 'ASM-RLS-A', '20000000-0000-0000-0000-00000000000a', 'da', 'RLS-2026', 100, '2030-01-01', 'assessed', '10000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-0000000000f1', now()),
  ('40000000-0000-0000-0000-0000000000a2', 'ASM-RLS-A2', '20000000-0000-0000-0000-00000000000a', 'da', 'RLS-2025', 900, '2030-01-01', 'awaiting_approval', '10000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-0000000000f1', null),
  ('40000000-0000-0000-0000-00000000000b', 'ASM-RLS-B', '20000000-0000-0000-0000-00000000000b', 'da', 'RLS-2026', 100, '2030-01-01', 'assessed', '10000000-0000-0000-0000-0000000000f2', '10000000-0000-0000-0000-0000000000f2', now());
insert into public.payments (reference, assessment_id, taxpayer_id, amount_kobo, method) values
  ('GIRS-PAY-RLS0000A', '40000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-00000000000a', 100, 'card'),
  ('GIRS-PAY-RLS0000B', '40000000-0000-0000-0000-00000000000b', '20000000-0000-0000-0000-00000000000b', 100, 'card');
insert into public.revenue_invoices (reference, taxpayer_id, mda_name, head_name, subhead_name, description, amount_kobo, due_date, source) values
  ('INV-RLS-A', '20000000-0000-0000-0000-00000000000a', 'RLS MDA', 'Head', 'Fee', 'Synthetic fee', 100, '2030-01-01', 'taxpayer'),
  ('INV-RLS-B', '20000000-0000-0000-0000-00000000000b', 'RLS MDA', 'Head', 'Fee', 'Synthetic fee', 100, '2030-01-01', 'taxpayer');
insert into public.tccs (taxpayer_id, years_covered) values ('20000000-0000-0000-0000-00000000000a', '2023-2025'), ('20000000-0000-0000-0000-00000000000b', '2023-2025');
insert into public.objections (reference, assessment_id, taxpayer_id, reason) values
  ('OBJ-RLS-A', '40000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-00000000000a', 'Synthetic objection A'),
  ('OBJ-RLS-B', '40000000-0000-0000-0000-00000000000b', '20000000-0000-0000-0000-00000000000b', 'Synthetic objection B');
insert into public.notices (taxpayer_id, kind, title, body) values
  ('20000000-0000-0000-0000-00000000000a', 'assessment', 'RLS notice A', 'x'), ('20000000-0000-0000-0000-00000000000b', 'assessment', 'RLS notice B', 'x');
insert into public.consents (taxpayer_id, purpose, required, granted, notice_version) values
  ('20000000-0000-0000-0000-00000000000a', 'reminders', false, true, '1.0'), ('20000000-0000-0000-0000-00000000000b', 'reminders', false, true, '1.0');
insert into public.dsr_requests (reference, taxpayer_id, request_type) values
  ('DSR-RLS-A', '20000000-0000-0000-0000-00000000000a', 'access'), ('DSR-RLS-B', '20000000-0000-0000-0000-00000000000b', 'access');
insert into public.access_log (taxpayer_id, actor_id, actor_role, purpose, fields) values
  ('20000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-0000000000f1', 'tax_officer', 'Assessment review', '{nin}'),
  ('20000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-0000000000f2', 'tax_officer', 'Assessment review', '{nin}');
insert into public.notification_preferences (taxpayer_id) values ('20000000-0000-0000-0000-00000000000a'), ('20000000-0000-0000-0000-00000000000b');
insert into public.role_change_requests (target_user, kind, requested_role, requested_by) values
  ('10000000-0000-0000-0000-0000000000f2', 'grant', 'supervisor', '10000000-0000-0000-0000-0000000000ad');
insert into public.security_alerts (kind, actor_id, actor_role, observed_count, window_start) values ('reveal_rate', '10000000-0000-0000-0000-0000000000f1', 'tax_officer', 51, now());
insert into public.retention_candidates (category, action, record_table, record_id) values ('Rejected registrations', 'purge', 'taxpayers', '20000000-0000-0000-0000-00000000000b');
insert into public.breaches (reference, title, detected_at, severity) values ('BR-RLS-1', 'Synthetic', now(), 'low');
insert into public.dpias (reference, project, owner_unit, risk) values ('DPIA-RLS', 'Synthetic', 'ICT', 'low');

-- Act as someone: claims as Supabase would mint them (app_role and lga_ids from the access-token hook).
create function pg_temp.act(p_sub text, p_role text, p_lgas text, p_aal text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_sub, 'role', 'authenticated', 'aal', p_aal, 'app_role', p_role, 'lga_ids', p_lgas::json)::text, true);
end $$;
create function pg_temp.n(q text) returns integer language plpgsql as $$ declare c integer; begin execute 'select count(*) from (' || q || ') x' into c; return c; end $$;

-- ---------------------------------------------------------------------------
-- Taxpayer A (owner policies)
-- ---------------------------------------------------------------------------
set local role authenticated;
select pg_temp.act('10000000-0000-0000-0000-00000000000a', 'taxpayer', '[]', 'aal1');
select is(pg_temp.n($$select id from public.taxpayers$$), 1, 'taxpayers_select_own: a taxpayer sees only their own record');
select is(pg_temp.n($$select id from public.taxpayers_masked$$), 1, 'taxpayers_masked follows the same policies');
select is(pg_temp.n($$select id from public.returns$$), 1, 'returns_select_own');
select is(pg_temp.n($$select id from public.documents$$), 1, 'documents_select_own');
select is(pg_temp.n($$select id from public.assessments$$), 1, 'assessments_select_own: own issued assessment only, never one awaiting approval');
select is(pg_temp.n($$select id from public.payments$$), 1, 'payments_select_own');
select is(pg_temp.n($$select id from public.revenue_invoices$$), 1, 'revenue_invoices_select_own: a taxpayer sees only their own invoices');
select is(pg_temp.n($$select id from public.tccs$$), 1, 'tccs_select_own');
select is(pg_temp.n($$select id from public.objections$$), 1, 'objections_select_own');
select is(pg_temp.n($$select id from public.notices$$), 1, 'notices_select_own');
select is(pg_temp.n($$select id from public.consents$$), 1, 'consents_select_own');
select ok(pg_temp.n($$select id from public.consent_events$$) >= 1 and pg_temp.n($$select id from public.consent_events where taxpayer_id <> '20000000-0000-0000-0000-00000000000a'$$) = 0, 'consent_events_select_own');
select is(pg_temp.n($$select id from public.dsr_requests$$), 1, 'dsr_select_own');
select is(pg_temp.n($$select id from public.access_log$$), 1, 'access_log_select_own: own access history only');
select is(pg_temp.n($$select id from public.notification_outbox$$), 1, 'notification_outbox_select_own (A has an email, B has none)');
select is(pg_temp.n($$select taxpayer_id from public.notification_preferences$$), 1, 'notification_preferences_select_own');
select is(pg_temp.n($$select id from public.profiles$$), 1, 'profiles_select_own');
select is(pg_temp.n($$select user_id from public.user_roles$$), 1, 'user_roles_select_own');
select is(pg_temp.n($$select id from public.business_agents$$), 0, 'business_agents_select_own: not an agent, sees no links');
select is(pg_temp.n($$select key from public.security_settings$$), 2, 'security_settings_read: every signed-in user reads the timeouts');
select is(pg_temp.n($$select key from public.app_settings$$), 0, 'app_settings_select_staff: taxpayers see no staff settings');
select is(pg_temp.n($$select seq from public.audit_log$$), 0, 'audit_log_select_dpo: taxpayers see no audit entries');
select is(pg_temp.n($$select 1 from public.breaches union all select 1 from public.dpias union all select 1 from public.processors union all select 1 from public.processing_activities union all select 1 from public.retention_rules union all select 1 from public.retention_candidates$$), 0,
  'DPO registers (breaches, DPIAs, processors, ROPA, retention) are closed to taxpayers');
select is(pg_temp.n($$select 1 from public.role_change_requests union all select 1 from public.security_alerts$$), 0, 'admin and oversight tables are closed to taxpayers');
update public.profiles set full_name = 'Changed' where id = '10000000-0000-0000-0000-00000000000b';
reset role;
select isnt((select full_name from public.profiles where id = '10000000-0000-0000-0000-00000000000b'), 'Changed', 'profiles_update_own: cannot change another user''s profile');
set local role authenticated;

-- Business agent: acts for the business record only
select pg_temp.act('10000000-0000-0000-0000-00000000000c', 'business_agent', '[]', 'aal1');
select is(pg_temp.n($$select id from public.business_agents$$), 1, 'business_agents_select_own: the agent sees their own link');
select is((select string_agg(display_name, ',') from public.taxpayers), 'RLS Business C', 'an active agent sees the business record and nothing else');

-- ---------------------------------------------------------------------------
-- Officers: LGA scope and MFA [SR-05, SR-06]
-- ---------------------------------------------------------------------------
select pg_temp.act('10000000-0000-0000-0000-0000000000f1', 'tax_officer', '["Gombe"]', 'aal2');
select is((select string_agg(display_name, ',' order by display_name) from public.taxpayers where tin like 'GM-RLS-%'), 'RLS Business C,RLS Person A', 'taxpayers_select_staff: a Gombe officer sees Gombe taxpayers only');
select is(pg_temp.n($$select id from public.returns where taxpayer_id::text like '20000000-%'$$), 1, 'returns_select_staff: in-scope returns only');
select is(pg_temp.n($$select id from public.documents where taxpayer_id::text like '20000000-%'$$), 1, 'documents_select_staff');
select is(pg_temp.n($$select id from public.assessments where taxpayer_id::text like '20000000-%'$$), 2, 'assessments_select_staff: in scope, including ones awaiting approval');
select is(pg_temp.n($$select id from public.payments where taxpayer_id::text like '20000000-%'$$), 1, 'payments_select_staff');
select is(pg_temp.n($$select id from public.tccs where taxpayer_id::text like '20000000-%'$$), 1, 'tccs_select_staff');
select is(pg_temp.n($$select id from public.objections where taxpayer_id::text like '20000000-%'$$), 1, 'objections_select_staff');
select is(pg_temp.n($$select user_id from public.staff_assignments$$), 1, 'staff_assignments_select_own');
select is(pg_temp.n($$select key from public.app_settings$$), 1, 'app_settings_select_staff: officers with MFA read the approval threshold');
select is(pg_temp.n($$select 1 from public.access_log union all select 1 from public.consents union all select 1 from public.dsr_requests union all select 1 from public.notices$$), 0,
  'officers cannot read access history, consents, privacy requests or notices');
select is(pg_temp.n($$select seq from public.audit_log$$), 0, 'officers cannot read the audit log');
select pg_temp.act('10000000-0000-0000-0000-0000000000f1', 'tax_officer', '["Gombe"]', 'aal1');
select ok(pg_temp.n($$select 1 from public.taxpayers where tin like 'GM-RLS-%'$$) = 2, 'MFA is optional for officers: without an authenticator an aal1 officer keeps LGA access [SR-05]');
reset role;
insert into auth.mfa_factors (id, user_id, factor_type, status, created_at, updated_at, friendly_name)
values (gen_random_uuid(), '10000000-0000-0000-0000-0000000000f1', 'totp', 'verified', now(), now(), 'rls-test');
set local role authenticated;
select pg_temp.act('10000000-0000-0000-0000-0000000000f1', 'tax_officer', '["Gombe"]', 'aal1');
select is(pg_temp.n($$select 1 from public.taxpayers union all select 1 from public.returns union all select 1 from public.assessments$$), 0, 'an officer who enrolled an authenticator must verify it: aal1 sees nothing [SR-05]');
select pg_temp.act('10000000-0000-0000-0000-0000000000f1', 'tax_officer', '["Gombe"]', 'aal2');
select pg_temp.act('10000000-0000-0000-0000-0000000000f2', 'tax_officer', '["Dukku"]', 'aal2');
select is((select string_agg(display_name, ',') from public.taxpayers where tin like 'GM-RLS-%'), 'RLS Person B', 'a Dukku officer sees Dukku only');
-- Case assignment extends scope [FR-STAFF-01]
reset role;
update public.returns set assigned_officer = '10000000-0000-0000-0000-0000000000f2' where id = '30000000-0000-0000-0000-00000000000a';
set local role authenticated;
select pg_temp.act('10000000-0000-0000-0000-0000000000f2', 'tax_officer', '["Dukku"]', 'aal2');
select is(pg_temp.n($$select id from public.taxpayers where display_name = 'RLS Person A'$$), 1, 'a case assigned across LGAs gives that officer scope over the taxpayer');

-- ---------------------------------------------------------------------------
-- DPO
-- ---------------------------------------------------------------------------
select pg_temp.act('10000000-0000-0000-0000-0000000000d0', 'dpo', '[]', 'aal2');
select ok(pg_temp.n($$select id from public.taxpayers where tin like 'GM-RLS-%'$$) = 3, 'taxpayers_select_dpo');
select ok(pg_temp.n($$select id from public.consents where taxpayer_id::text like '20000000-%'$$) = 2, 'consents_select_dpo');
select ok(pg_temp.n($$select id from public.consent_events where taxpayer_id::text like '20000000-%'$$) >= 2, 'consent_events_select_dpo');
select ok(pg_temp.n($$select id from public.dsr_requests where reference like 'DSR-RLS-%'$$) = 2, 'dsr_select_dpo');
select ok(pg_temp.n($$select id from public.access_log where taxpayer_id::text like '20000000-%'$$) = 2, 'access_log_select_dpo');
select ok(pg_temp.n($$select seq from public.audit_log limit 1$$) = 1, 'audit_log_select_dpo');
select ok(pg_temp.n($$select id from public.breaches where reference = 'BR-RLS-1'$$) = 1 and pg_temp.n($$select id from public.dpias where reference = 'DPIA-RLS'$$) = 1, 'breaches_select_dpo and dpias_select_dpo');
select ok(pg_temp.n($$select id from public.processors$$) >= 2 and pg_temp.n($$select id from public.processing_activities$$) >= 5, 'processors_select_dpo and processing_activities_select_dpo');
select ok(pg_temp.n($$select id from public.retention_rules$$) >= 6 and pg_temp.n($$select id from public.retention_candidates$$) >= 1, 'retention_rules_dpo and retention_candidates_select_dpo');
select ok(pg_temp.n($$select id from public.security_alerts$$) >= 1, 'security_alerts_select_oversight (DPO)');
select is(pg_temp.n($$select 1 from public.returns union all select 1 from public.assessments$$), 0, 'the DPO does not see tax records (no business need)');
select pg_temp.act('10000000-0000-0000-0000-0000000000d0', 'dpo', '[]', 'aal1');
select ok(pg_temp.n($$select 1 from public.consents where taxpayer_id::text like '20000000-%'$$) = 2, 'MFA is optional for the DPO when no authenticator is enrolled');
select pg_temp.act('10000000-0000-0000-0000-0000000000ad', 'system_admin', '[]', 'aal1');
select is(pg_temp.n($$select 1 from public.role_change_requests union all select 1 from public.security_alerts$$), 0, 'a system admin without a verified MFA session (aal1) sees nothing: MFA stays mandatory for admins');

-- ---------------------------------------------------------------------------
-- System admin: oversight tables only, never taxpayer data [SR-16]
-- ---------------------------------------------------------------------------
select pg_temp.act('10000000-0000-0000-0000-0000000000ad', 'system_admin', '[]', 'aal2');
select ok(pg_temp.n($$select id from public.role_change_requests$$) >= 1, 'role_change_requests_select_admin');
select ok(pg_temp.n($$select id from public.security_alerts$$) >= 1, 'security_alerts_select_oversight (admin)');
select is(pg_temp.n($$
  select 1 from public.taxpayers union all select 1 from public.taxpayers_masked union all select 1 from public.returns
  union all select 1 from public.assessments union all select 1 from public.payments union all select 1 from public.tccs
  union all select 1 from public.objections union all select 1 from public.documents union all select 1 from public.consents
  union all select 1 from public.dsr_requests union all select 1 from public.notices union all select 1 from public.access_log
  union all select 1 from public.notification_preferences union all select 1 from public.notification_outbox$$), 0,
  'a system admin reads no taxpayer data from any table [FR-ADM-06]');
select is(pg_temp.n($$select seq from public.audit_log$$), 0, 'admins read the audit log only through the redacting audit_search');
select pg_temp.act('10000000-0000-0000-0000-00000000000a', 'taxpayer', '[]', 'aal1');
select is(pg_temp.n($$select id from public.role_change_requests$$), 0, 'role_change_requests are closed to everyone but admins');

-- ---------------------------------------------------------------------------
-- Anonymous
-- ---------------------------------------------------------------------------
reset role;
set local role anon;
select is(pg_temp.n($$select name from public.lgas$$), 11, 'lgas_read: public');
select ok(pg_temp.n($$select id from public.tax_types$$) = 5 and pg_temp.n($$select id from public.tax_rules$$) >= 5, 'tax_types_read and tax_rules_read: public');
select ok(pg_temp.n($$select key from public.consent_purposes$$) = 6 and pg_temp.n($$select version from public.privacy_notice_versions$$) >= 1, 'consent_purposes_read and privacy_notice_versions_read: public');
select throws_ok($$select id from public.taxpayers$$, '42501', null, 'anonymous users cannot read taxpayers at all');
select throws_ok($$select key from public.security_settings$$, '42501', null, 'anonymous users cannot read security settings');
reset role;

select * from finish();
rollback;
