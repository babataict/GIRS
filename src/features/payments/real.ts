import { useQuery } from "@tanstack/react-query";
import { getSupabase, isAuthConfigured } from "@/lib/supabase";

export const useMyPayments = () =>
  useQuery({
    queryKey: ["payments", "mine"],
    enabled: isAuthConfigured,
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("payments")
        .select("id, reference, receipt_no, amount_kobo, method, status, paid_at, created_at, assessments(reference, tax_type_id, period_label), revenue_invoices(reference, description)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
