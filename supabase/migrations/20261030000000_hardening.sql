-- Phase 11: hardening found by the pgTAP RLS suite
-- SRS: Section 5 (security). Rules 1, 2.

-- Views kept Supabase's default write grants. Writes through them already failed on the base tables; remove them anyway.
revoke insert, update, delete, truncate, references, trigger on public.taxpayers_masked, public.data_catalog from anon, authenticated;

-- Trigger functions cannot be called directly, but clients should not hold EXECUTE on them either.
revoke execute on function public.access_log_anomaly(), public.audit_log_chain(), public.audit_row_change(),
  public.consents_record_event(), public.notices_enqueue_email() from public, anon, authenticated;

-- Future tables and functions in public get no client privileges unless a migration grants them explicitly.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
