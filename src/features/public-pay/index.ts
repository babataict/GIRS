// Public "pay without signing in" client [FR-PAY-01..04]. Talks to the `public-pay` Edge Function only.
import { callFunction } from "@/lib/functions";
import type { Method } from "@/features/payments";

export type Match = { taxpayerId: string; type: "individual" | "business"; name: string; lga: string; tin: string };
export type OwedItem = { kind: "assessment" | "revenue"; id: string; reference: string; description: string; amountKobo: number; dueDate: string | null };
export type CatSubhead = { id: string; code: string; name: string; amountType: "fixed" | "variable"; fixedKobo: number | null; minKobo: number | null; maxKobo: number | null };
export type CatHead = { id: string; code: string; name: string; subheads: CatSubhead[] };
export type CatMda = { id: string; code: string; name: string; heads: CatHead[] };
export type Payer = { name: string; kind: "individual" | "business"; phone: string; email: string };

const call = <T extends object>(body: Record<string, unknown>) => callFunction<T>("public-pay", body);

export const payCatalogue = () => call<{ mdas: CatMda[] }>({ action: "catalogue" });
export const payLookup = (query: string) => call<{ matches: Match[]; exact: boolean }>({ action: "lookup", query });
export const payOutstanding = (taxpayerId: string) => call<{ taxpayer: Match; items: OwedItem[] }>({ action: "outstanding", taxpayerId });
type Started = { authorizationUrl: string; reference: string; claim: string };
export const payExisting = (taxpayerId: string, item: OwedItem, method: Method) => call<Started>({ action: "start", mode: "existing", taxpayerId, kind: item.kind, id: item.id, method });
export const payNew = (o: { subheadId: string; amountKobo?: number; method: Method; taxpayerId?: string; payer?: Payer }) => call<Started>({ action: "start", mode: "new", ...o });
export const payStatus = (reference: string, claim: string) => call<{ status: "paid" | "pending" | "failed" }>({ action: "status", reference, claim });
export const payReceipt = (reference: string, claim: string) => call<{ filename: string; pdfBase64: string }>({ action: "receipt", reference, claim });

/** The claim secret stays in this browser only, so only the payer can see the status and receipt. */
const KEY = "girs.publicpay.claims";
export function rememberClaim(reference: string, claim: string) {
  try { const m = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, string>; m[reference] = claim; localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(m).slice(-20)))); } catch { /* storage unavailable */ }
}
export function recallClaim(reference: string): string | null {
  try { return (JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, string>)[reference] ?? null; } catch { return null; }
}

const MESSAGES: Record<string, string> = {
  rate_limited: "Too many attempts. Please wait a few minutes and try again.",
  payments_not_configured: "Online payment is not available yet.",
  gateway_error: "The payment service could not be reached. Please try again.",
  invalid_amount: "Enter a valid amount.",
  amount_out_of_range: "That amount is outside the allowed range for this item.",
  inactive_item: "That item is not available for payment right now.",
  already_paid: "This has already been paid.",
  invalid_state: "This item has already changed. Search again.",
  account_not_active: "This taxpayer account is not active, so it cannot take payments here.",
  not_found: "We could not find that.",
  network: "We could not reach the server. Check your connection.",
};
export const payMessage = (code: string) => MESSAGES[code] ?? "Something went wrong. Please try again.";
