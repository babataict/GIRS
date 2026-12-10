import { useQuery } from "@tanstack/react-query";
import { callFunction } from "@/lib/functions";
import { getSupabase, isAuthConfigured } from "@/lib/supabase";
import type { Metrics } from "../../../supabase/functions/_shared/dpo.ts";

export type { Metrics };
export { complianceChecks, complianceScore, hoursLeft } from "../../../supabase/functions/_shared/dpo.ts";

/** Every DPO write goes through the `dpo` Edge Function (MFA, audited as the acting DPO). */
export const dpoAction = <T extends object = { id?: string }>(action: string, payload: Record<string, unknown> = {}) =>
  callFunction<T>("dpo", { action, ...payload });
export const dsrHandle = (payload: Record<string, unknown>) => callFunction<{ status: string }>("dsr-handle", payload);

const q = <T,>(key: string, fn: () => Promise<T>) => ({ queryKey: ["dpo-real", key], enabled: isAuthConfigured, queryFn: fn });
const run = async <T,>(p: PromiseLike<{ data: T | null; error: unknown }>) => { const { data, error } = await p; if (error) throw error; return data as T; };

export const useMetrics = () => useQuery(q("metrics", async () => (await run(getSupabase().rpc("compliance_metrics"))) as unknown as Metrics));
export const useAlerts = () => useQuery(q("alerts", () => run(getSupabase().from("security_alerts").select("id, kind, actor_role, observed_count, created_at, acknowledged_at").is("acknowledged_at", null).order("created_at", { ascending: false }))));
export const useDsrAdmin = () => useQuery(q("dsr", () => run(getSupabase().from("dsr_requests").select("id, reference, request_type, status, details, submitted_at, due_at, extended_until, extension_reason, completed_at, response_note, taxpayers(display_name, tin)").order("submitted_at", { ascending: false }))));
export const useBreachesReal = () => useQuery(q("breaches", () => run(getSupabase().from("breaches").select("id, reference, title, description, detected_at, severity, records_affected, status, ndpc_notified_at, ndpc_draft, subject_notice_draft").order("detected_at", { ascending: false }))));
export const useDpiasReal = () => useQuery(q("dpias", () => run(getSupabase().from("dpias").select("id, reference, project, owner_unit, risk, residual_risk, status, assessed_on, created_at, necessity, mitigations").order("created_at", { ascending: false }))));
export const useRopaReal = () => useQuery(q("ropa", () => run(getSupabase().from("processing_activities").select("id, activity, purpose, lawful_basis, data_categories, recipients, transfer_note").order("activity"))));
export const useProcessors = () => useQuery(q("processors", () => run(getSupabase().from("processors").select("id, name, service, data_categories, location, transfer_mechanism, dpa_signed, notes").order("name"))));
export const useRetentionRules = () => useQuery(q("retention-rules", () => run(getSupabase().from("retention_rules").select("id, data_category, retention_months, legal_basis, action").order("data_category"))));
export const useRetentionCandidates = () => useQuery(q("retention-candidates", () => run(getSupabase().from("retention_candidates").select("id, category, action, record_table, flagged_at, status, decided_at, done_at").order("flagged_at", { ascending: false }).limit(200))));

const MESSAGES: Record<string, string> = {
  forbidden: "This needs the DPO role.",
  already_extended: "This request has already been extended once.",
  invalid_state: "This item has already moved on. Refresh and check.",
  already_in_use: "That value belongs to another taxpayer.",
  not_found: "That record could not be found.",
  network: "We could not reach the server. Check your connection.",
};
export const dpoMessage = (code: string) => MESSAGES[code] ?? "Something went wrong. Please try again.";
