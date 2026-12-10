import { useQuery } from "@tanstack/react-query";
import { getSupabase, isAuthConfigured } from "@/lib/supabase";

// Real-mode reads. RLS limits every result to the caller's LGAs or assigned cases; demo mode never calls these.

/** Search the masked view only. The term is reduced to safe characters before it reaches the filter. */
export const cleanTerm = (t: string) => t.normalize("NFKC").replace(/[^\p{L}\p{N} .'-]/gu, "").trim().slice(0, 60);

export const useTaxpayerSearch = (term: string) =>
  useQuery({
    queryKey: ["casework", "search", term],
    enabled: isAuthConfigured,
    queryFn: async () => {
      const t = cleanTerm(term);
      let q = getSupabase()
        .from("taxpayers_masked")
        .select("id, tin, display_name, taxpayer_type, lga, nin_hint, rc_hint, phone_hint")
        .order("display_name")
        .limit(50);
      if (t) q = q.or(`display_name.ilike.%${t}%,tin.ilike.%${t}%,lga.ilike.%${t}%`);
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
  });

export const useReviewQueue = () =>
  useQuery({
    queryKey: ["casework", "queue"],
    enabled: isAuthConfigured,
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("returns")
        .select("id, ack_number, tax_type_id, period_label, declared_kobo, estimated_kobo, estimate_is_template, status, submitted_at, assigned_officer, taxpayers(display_name, tin, lga), assessments(reference, status)")
        .in("status", ["submitted", "in_review", "assessed", "rejected"])
        .order("submitted_at", { ascending: true })
        .limit(300);
      if (error) throw error;
      return data;
    },
  });

export const useObjectionQueue = () =>
  useQuery({
    queryKey: ["casework", "objections"],
    enabled: isAuthConfigured,
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("objections")
        .select("id, reference, reason, status, created_at, previous_amount_kobo, assessments(reference, tax_type_id, period_label, amount_kobo, created_by, proposed_by), taxpayers(display_name, tin)")
        .in("status", ["open", "escalated"])
        .order("created_at");
      if (error) throw error;
      return data;
    },
  });

export const useApprovalQueue = () =>
  useQuery({
    queryKey: ["casework", "approvals"],
    enabled: isAuthConfigured,
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("assessments")
        .select("id, reference, tax_type_id, period_label, amount_kobo, remarks, created_by, proposed_by, created_at, taxpayers(display_name, tin)")
        .eq("status", "awaiting_approval")
        .order("created_at");
      if (error) throw error;
      return data;
    },
  });

export const useApprovalThreshold = () =>
  useQuery({
    queryKey: ["casework", "threshold"],
    enabled: isAuthConfigured,
    queryFn: async () => {
      const { data, error } = await getSupabase().from("app_settings").select("value_kobo, is_template").eq("key", "assessment_approval_threshold_kobo").maybeSingle();
      if (error) throw error;
      return data;
    },
  });

export const useMyAssessments = () =>
  useQuery({
    queryKey: ["casework", "my-assessments"],
    enabled: isAuthConfigured,
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("assessments")
        .select("id, reference, tax_type_id, period_label, amount_kobo, due_date, status, remarks, issued_at")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

export const useAssessmentAnalytics = () =>
  useQuery({
    queryKey: ["casework", "analytics"],
    enabled: isAuthConfigured,
    queryFn: async () => {
      const sb = getSupabase();
      const [byLga, byType] = await Promise.all([sb.rpc("analytics_assessments_by_lga"), sb.rpc("analytics_assessments_by_tax_type")]);
      if (byLga.error) throw byLga.error;
      if (byType.error) throw byType.error;
      return { byLga: byLga.data, byType: byType.data };
    },
  });

// Administrator queues (system admin only). These come from database functions that return references, tax type,
// period and amounts, and never a taxpayer's name, TIN or identifiers (SR-16).
export const useAdminApprovals = () =>
  useQuery({
    queryKey: ["casework", "admin-approvals"],
    enabled: isAuthConfigured,
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc("admin_approval_queue");
      if (error) throw error;
      return data;
    },
  });

export const useAdminObjections = () =>
  useQuery({
    queryKey: ["casework", "admin-objections"],
    enabled: isAuthConfigured,
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc("admin_objection_queue");
      if (error) throw error;
      return data;
    },
  });
