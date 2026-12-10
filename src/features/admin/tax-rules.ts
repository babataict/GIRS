import { useQuery } from "@tanstack/react-query";
import { callFunction } from "@/lib/functions";
import { getSupabase, isAuthConfigured } from "@/lib/supabase";

export type TaxRule = {
  id: string;
  tax_type_id: string;
  label: string | null;
  effective_from: string;
  effective_to: string | null;
  rate_bps: number | null;
  flat_amount_kobo: number | null;
  threshold_kobo: number | null;
  is_template: boolean;
  note: string | null;
};

// Demo mode only: mirrors the template rows seeded by the migration.
const demoRules: TaxRule[] = [
  { id: "d1", tax_type_id: "paye", label: "PAYE (template)", effective_from: "2026-01-01", effective_to: null, rate_bps: 1000, flat_amount_kobo: null, threshold_kobo: 0, is_template: true, note: null },
  { id: "d2", tax_type_id: "da", label: "Direct Assessment (template)", effective_from: "2026-01-01", effective_to: null, rate_bps: 1500, flat_amount_kobo: null, threshold_kobo: 80_000_000, is_template: true, note: null },
  { id: "d3", tax_type_id: "wht", label: "Withholding Tax (template)", effective_from: "2026-01-01", effective_to: null, rate_bps: 1000, flat_amount_kobo: null, threshold_kobo: 0, is_template: true, note: null },
  { id: "d4", tax_type_id: "dl", label: "Development Levy (template)", effective_from: "2026-01-01", effective_to: null, rate_bps: null, flat_amount_kobo: 200_000, threshold_kobo: null, is_template: true, note: null },
  { id: "d5", tax_type_id: "bpl", label: "Business Premises Levy (template)", effective_from: "2026-01-01", effective_to: null, rate_bps: null, flat_amount_kobo: 2_500_000, threshold_kobo: null, is_template: true, note: null },
];

export const useTaxRules = () =>
  useQuery({
    queryKey: ["admin", "tax-rules"],
    queryFn: async (): Promise<TaxRule[]> => {
      if (!isAuthConfigured) return demoRules;
      const { data, error } = await getSupabase()
        .from("tax_rules")
        .select("id, tax_type_id, label, effective_from, effective_to, rate_bps, flat_amount_kobo, threshold_kobo, is_template, note")
        .order("tax_type_id")
        .order("effective_from");
      if (error) throw error;
      return data;
    },
  });

export type TaxRuleInput = {
  id?: string;
  taxType: string;
  effectiveFrom: string;
  effectiveTo?: string | null;
  rateBps?: number | null;
  flatKobo?: number | null;
  thresholdKobo?: number | null;
  label?: string;
  note?: string;
};

export const saveTaxRule = (input: TaxRuleInput) => callFunction<{ id: string }>("admin-tax-rules", input);

export const taxRuleMessage = (code: string) =>
  ({
    overlaps_existing_rule: "This overlaps another rule for the same tax type. End the current rule first.",
    forbidden: "Only system administrators signed in with MFA can change tax rules.",
    not_found: "That rule no longer exists.",
    network: "We could not reach the server. Check your connection.",
  })[code] ?? "Something went wrong. Please try again.";
