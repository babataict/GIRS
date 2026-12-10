import { useQuery } from "@tanstack/react-query";
import { callFunction } from "@/lib/functions";
import { getSupabase, isAuthConfigured } from "@/lib/supabase";

export const TCC_PURPOSES = ["Government contract", "Visa application", "Land / C of O", "Loan application", "Other"] as const;

export const requestTcc = (purpose: string) => callFunction<{ reference: string }>("tcc", { action: "request", purpose });
export const decideTcc = (tccId: string, approve: boolean, reason?: string) => callFunction<{ status: string }>("tcc", { action: "decide", tccId, approve, reason });
export const fetchCertificate = (tccId: string) => callFunction<{ filename: string; pdfBase64: string }>("tcc", { action: "certificate", tccId });

/** The three-year check, computed by the database for the signed-in taxpayer. */
export const useTccEligibility = (taxpayerId: string | undefined) =>
  useQuery({
    queryKey: ["clearance", "eligibility", taxpayerId],
    enabled: isAuthConfigured && !!taxpayerId,
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc("tcc_compliance", { p_taxpayer: taxpayerId! });
      if (error) throw error;
      return data;
    },
  });

export const useMyTccs = () =>
  useQuery({
    queryKey: ["clearance", "mine"],
    enabled: isAuthConfigured,
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("tccs")
        .select("id, reference, certificate_no, status, years_covered, purpose, requested_at, valid_until, refusal_reason")
        .order("requested_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

/** Officer queue: open clearance requests for taxpayers in scope. */
export const useTccQueue = () =>
  useQuery({
    queryKey: ["casework", "tcc"],
    enabled: isAuthConfigured,
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("tccs")
        .select("id, reference, years_covered, purpose, requested_at, compliance, taxpayers(display_name, tin)")
        .eq("status", "requested")
        .order("requested_at");
      if (error) throw error;
      return data;
    },
  });

const MESSAGES: Record<string, string> = {
  not_eligible: "Not eligible: every assessment for the last three years must be settled.",
  invalid_state: "That request has already been decided.",
  already_exists: "You already have an open request.",
  account_not_active: "Your account is not active yet.",
  not_configured: "Certificates are not available yet. Please try again later.",
  forbidden: "You do not have access to this request.",
  network: "We could not reach the server. Check your connection.",
};
export const clearanceMessage = (code: string) => MESSAGES[code] ?? "Something went wrong. Please try again.";
