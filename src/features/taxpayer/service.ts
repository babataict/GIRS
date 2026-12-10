import { taxpayer, taxpayers } from "@/data/mock";
import { callFunction } from "@/lib/functions";
import { getSupabase, isAuthConfigured } from "@/lib/supabase";

/** What the portal shows about the signed-in taxpayer. Sensitive fields are masked hints only. */
export type TaxpayerProfile = {
  /** Record id; real sessions only (used for the clearance eligibility check). */
  id?: string;
  name: string;
  tin: string;
  type: string;
  nin: string;
  bvn: string;
  phone: string;
  email: string;
  dob: string;
  address: string;
  lga: string;
  /** Not collected by the real system (data minimisation); demo data only. */
  occupation: string | null;
  registered: string;
};
export type TaxpayerSummary = (typeof taxpayers)[number];
export type RevealableField = "nin" | "bvn" | "phone" | "email" | "dob" | "address";

export const demoProfile: TaxpayerProfile = {
  name: taxpayer.name, tin: taxpayer.tin, type: taxpayer.type, nin: taxpayer.nin, bvn: taxpayer.bvn, phone: taxpayer.phone,
  email: taxpayer.email, dob: taxpayer.dob, address: taxpayer.address, lga: taxpayer.lga, occupation: taxpayer.occupation,
  registered: taxpayer.registered,
};

/** Shown for the instant before the real profile arrives. */
export const loadingProfile: TaxpayerProfile = {
  name: "…", tin: "…", type: "…", nin: "…", bvn: "…", phone: "…", email: "…", dob: "…", address: "…", lga: "…",
  occupation: null, registered: "…",
};

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

export async function getTaxpayerProfile(): Promise<TaxpayerProfile> {
  if (!isAuthConfigured) return demoProfile;
  const { data, error } = await getSupabase()
    .from("taxpayers")
    .select("id, display_name, tin, taxpayer_type, lga, nin_hint, bvn_hint, phone_hint, email_hint, address_hint, dob_hint, created_at")
    .maybeSingle();
  if (error) throw error;
  if (!data) return loadingProfile;
  const none = "Not provided";
  return {
    id: data.id, name: data.display_name, tin: data.tin, type: data.taxpayer_type === "business" ? "Business" : "Individual",
    nin: data.nin_hint ?? none, bvn: data.bvn_hint ?? none, phone: data.phone_hint ?? none, email: data.email_hint ?? none,
    dob: data.dob_hint ?? none, address: data.address_hint ?? none, lga: data.lga, occupation: null, registered: fmtDate(data.created_at),
  };
}

/** Full value of one of the user's own fields. Real mode: the reveal is written to the access log. */
export async function revealOwnField(field: RevealableField): Promise<string | null> {
  if (!isAuthConfigured) {
    const full = { nin: taxpayer.ninFull, bvn: taxpayer.bvnFull, phone: taxpayer.phoneFull, email: taxpayer.emailFull, dob: taxpayer.dobFull, address: taxpayer.address };
    return full[field];
  }
  const r = await callFunction<{ values: Record<string, string | null> }>("reveal-own-pii", { fields: [field] });
  return r.ok ? (r.values[field] ?? null) : null;
}

// Staff search stays mock-backed until Phase 5.
export const taxpayerSeed = demoProfile;
export const taxpayersSeed = taxpayers;
export const listTaxpayers = async (): Promise<TaxpayerSummary[]> => taxpayers;
