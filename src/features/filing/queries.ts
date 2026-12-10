import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { getSupabase, isAuthConfigured } from "@/lib/supabase";

export const useMyReturns = () =>
  useQuery({
    queryKey: ["filing", "returns"],
    enabled: isAuthConfigured,
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("returns")
        .select("id, tax_type_id, period_label, declared_kobo, status, ack_number, estimated_kobo, estimate_is_template, details, submitted_at, created_at")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

/** Liability estimate computed by the database (same function save_return uses). */
export const useEstimate = (taxType: string, baseKobo: number | null) =>
  useQuery({
    queryKey: ["filing", "estimate", taxType, baseKobo],
    enabled: isAuthConfigured && baseKobo !== null,
    staleTime: 60_000,
    // Keep showing the last figure while the next one loads, so it never flickers to a dash as the user types.
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc("estimate_liability", { p_tax_type: taxType, p_base_kobo: baseKobo! });
      if (error) throw error;
      return data[0] ?? null;
    },
  });
