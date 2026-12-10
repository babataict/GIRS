-- pgTAP: Phase 1 auth foundation [FR-AUTH-01, SR-05, SR-06, SR-10, SR-11]
-- Run with: supabase test db
begin;
select plan(12);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'taxpayer.a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'taxpayer.b@example.test');

select is(
  (select role::text from public.user_roles where user_id = '00000000-0000-0000-0000-00000000000a'),
  'taxpayer',
  'new accounts get the taxpayer role by default [FR-AUTH-01]'
);

-- Act as taxpayer A.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated","aal":"aal1"}';

select is((select count(*)::int from public.profiles), 1, 'taxpayer sees exactly one profile [SR-06]');
select is(
  (select count(*)::int from public.profiles where id = '00000000-0000-0000-0000-00000000000b'),
  0,
  'taxpayer cannot read another taxpayer''s profile [SR-06]'
);
select is((select count(*)::int from public.user_roles), 1, 'taxpayer sees only their own role row [SR-06]');

update public.profiles set full_name = 'Hijacked' where id = '00000000-0000-0000-0000-00000000000b';
update public.profiles set full_name = 'Own Name' where id = '00000000-0000-0000-0000-00000000000a';

select throws_ok(
  $$insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-00000000000a', 'system_admin')$$,
  '42501', null, 'taxpayer cannot grant themselves a role [SR-06]'
);
select throws_ok(
  $$update public.user_roles set role = 'system_admin' where user_id = '00000000-0000-0000-0000-00000000000a'$$,
  '42501', null, 'taxpayer cannot change their role [SR-06]'
);
select throws_ok(
  $$update public.profiles set status = 'active' where id = '00000000-0000-0000-0000-00000000000a'$$,
  '42501', null, 'taxpayer cannot change their own account status'
);
select throws_ok(
  $$select * from public.auth_attempts$$,
  '42501', null, 'authenticated users cannot read lockout counters [SR-10]'
);

reset role;
select is(
  (select full_name from public.profiles where id = '00000000-0000-0000-0000-00000000000b'),
  null,
  'taxpayer A''s update did not touch taxpayer B''s profile [SR-06]'
);

-- Access token hook.
insert into public.staff_assignments (user_id, lga) values ('00000000-0000-0000-0000-00000000000a', 'Gombe');
update public.user_roles set role = 'tax_officer' where user_id = '00000000-0000-0000-0000-00000000000a';

select is(
  public.custom_access_token_hook(
    jsonb_build_object('user_id', '00000000-0000-0000-0000-00000000000a', 'claims', '{}'::jsonb)
  ) -> 'claims',
  '{"app_role":"tax_officer","lga_ids":["Gombe"]}'::jsonb,
  'token hook adds app_role and lga_ids [FR-AUTH-02]'
);

update public.profiles set status = 'suspended' where id = '00000000-0000-0000-0000-00000000000a';
select is(
  (public.custom_access_token_hook(
    jsonb_build_object('user_id', '00000000-0000-0000-0000-00000000000a', 'claims', '{}'::jsonb)
  ) -> 'error' ->> 'http_code')::int,
  403,
  'suspended accounts cannot obtain a token'
);

-- Anonymous callers have no access.
set local role anon;
select throws_ok($$select * from public.profiles$$, '42501', null, 'anon cannot read profiles');

select * from finish();
rollback;
