// Paystack checkout, verification and receipts, shared by `payments` (signed-in) and `public-pay` (no sign-in) [FR-PAY-01..04].
// Deno-only. Returns plain { body, status } so each function replies in its own way.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { ngn, signCode, verifyUrl } from "./docsign.ts";
import { CHANNELS, isMethod, keyProblem, newReference, PAYSTACK_API, type Method } from "./paystack.ts";
import { renderReceipt, toBase64 } from "./pdf.ts";
import { issuerLabel } from "./revenue.ts";
import { env } from "./runtime.ts";

export { isMethod };
export type Out = { body: Record<string, unknown>; status: number };
const out = (body: Record<string, unknown>, status = 200): Out => ({ body, status });

/** Who may see a payment: anyone (admin), its owner, or whoever holds the claim secret behind a public payment. */
export type Access = { kind: "any" } | { kind: "owner"; taxpayerId: string } | { kind: "claim"; hash: string };
const allowed = (a: Access, p: { taxpayer_id: string | null; claim_hash: string | null }) =>
  a.kind === "any" || (a.kind === "owner" && p.taxpayer_id === a.taxpayerId) || (a.kind === "claim" && p.claim_hash !== null && p.claim_hash === a.hash);

const METHOD_LABEL: Record<string, string> = { card: "Card", bank_transfer: "Bank transfer", ussd: "USSD" };
const TAX_NAME: Record<string, string> = { paye: "PAYE", da: "Direct Assessment", wht: "Withholding Tax", dl: "Development Levy", bpl: "Business Premises Levy" };

export const appUrl = () => (env("PUBLIC_APP_URL") ?? (env("ALLOWED_ORIGINS") ?? "").split(",")[0] ?? "").trim();
export const gatewayProblem = () => keyProblem(env("PAYSTACK_SECRET_KEY"), env("PAYSTACK_MODE"));

async function paystack(path: string, init?: RequestInit) {
  const res = await fetch(`${PAYSTACK_API}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${env("PAYSTACK_SECRET_KEY")}`, "content-type": "application/json" },
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => null)) as { status?: boolean; data?: Record<string, unknown> } | null;
  return { ok: res.ok && json?.status === true, data: json?.data ?? null };
}

/** Starts a hosted checkout for a payment row that already exists. Marks the row failed if the gateway cannot start it. */
export async function startCheckout(admin: SupabaseClient, o: { reference: string; amountKobo: number; customer: string; method: Method; callbackPath: string; label: string }): Promise<Out> {
  const init = await paystack("/transaction/initialize", {
    method: "POST",
    body: JSON.stringify({
      email: `${o.customer}@${env("PAYSTACK_CUSTOMER_EMAIL_DOMAIN") ?? "etax.girs.gm.gov.ng"}`,
      amount: o.amountKobo, currency: "NGN", reference: o.reference,
      callback_url: `${appUrl()}${o.callbackPath}`,
      channels: CHANNELS[o.method],
      metadata: { invoice: o.label },
    }),
  }).catch(() => ({ ok: false, data: null }));
  const url = init.data?.["authorization_url"];
  if (!init.ok || typeof url !== "string") {
    await admin.from("payments").update({ status: "failed" }).eq("reference", o.reference).eq("status", "pending");
    return out({ error: "gateway_error" }, 502);
  }
  return out({ ok: true, authorizationUrl: url, reference: o.reference });
}

/** Asks Paystack about a payment and settles it through the idempotent database function. */
export async function verifyWithGateway(admin: SupabaseClient, reference: string, access: Access): Promise<Out> {
  const { data: pay } = await admin.from("payments").select("status, taxpayer_id, claim_hash").eq("reference", reference).maybeSingle();
  if (!pay || !allowed(access, pay)) return out({ error: "not_found" }, 404);
  if (pay.status === "paid") return out({ ok: true, status: "paid" });
  if (gatewayProblem()) return out({ error: "payments_not_configured" }, 503);

  const v = await paystack(`/transaction/verify/${reference}`).catch(() => ({ ok: false, data: null }));
  if (!v.ok || !v.data) return out({ ok: true, status: pay.status }); // gateway unreachable: keep waiting for the webhook
  const gw = v.data;
  if (gw["status"] === "success" && gw["currency"] === "NGN" && typeof gw["amount"] === "number") {
    const { data: outcome, error } = await admin.rpc("confirm_payment", {
      p_reference: reference, p_amount_kobo: gw["amount"], p_gateway_ref: String(gw["id"] ?? ""), p_channel: String(gw["channel"] ?? ""),
      p_event_key: `verify:${reference}`, p_via: "verify",
    });
    if (error) return out({ error: "server_error" }, 500);
    return out({ ok: true, status: outcome === "paid" || outcome === "already_paid" || outcome === "duplicate_payment" ? "paid" : "pending" });
  }
  if (gw["status"] === "failed" || gw["status"] === "reversed") {
    await admin.rpc("fail_payment", { p_reference: reference, p_event_key: `verify-failed:${reference}` });
    return out({ ok: true, status: "failed" });
  }
  return out({ ok: true, status: "pending" });
}

/** Signed receipt PDF for a paid payment (assessment or catalogue invoice, registered taxpayer or guest). */
export async function buildReceipt(admin: SupabaseClient, by: { paymentId: string } | { reference: string }, access: Access): Promise<Out> {
  const key = env("DOC_SIGNING_KEY");
  if (!key || /replace/i.test(key) || !appUrl()) return out({ error: "not_configured" }, 503);
  const q = admin
    .from("payments")
    .select("receipt_no, amount_kobo, method, paid_at, status, taxpayer_id, claim_hash, assessments(reference, tax_type_id, issued_by_name, created_by), revenue_invoices(reference, description, payer_name, source, issued_by_name, created_by), taxpayers(display_name, tin)");
  const { data: p } = await ("paymentId" in by ? q.eq("id", by.paymentId) : q.eq("reference", by.reference)).maybeSingle();
  if (!p || !allowed(access, p) || p.status !== "paid" || !p.receipt_no) return out({ error: "not_found" }, 404);
  const raised = p.assessments ?? p.revenue_invoices;
  const source = p.revenue_invoices?.source ?? "admin";
  // Records from before the name was saved: use the creator's current profile name.
  const { data: creator } = raised && !raised.issued_by_name && raised.created_by && source === "admin"
    ? await admin.from("profiles").select("full_name").eq("id", raised.created_by).maybeSingle()
    : { data: null };
  const sig = await signCode(p.receipt_no, key);
  const pdf = await renderReceipt({
    receiptNo: p.receipt_no, paidOn: (p.paid_at ?? "").slice(0, 10), name: p.taxpayers?.display_name ?? p.revenue_invoices?.payer_name ?? "", tin: p.taxpayers?.tin ?? "Not registered",
    taxType: p.assessments ? (TAX_NAME[p.assessments.tax_type_id] ?? "") : (p.revenue_invoices?.description ?? ""),
    assessmentRef: p.assessments?.reference ?? p.revenue_invoices?.reference ?? "", issuedBy: issuerLabel({ source, savedName: raised?.issued_by_name ?? null, lookup: creator?.full_name }), method: METHOD_LABEL[p.method] ?? p.method,
    amount: ngn(p.amount_kobo), qrUrl: verifyUrl(appUrl(), p.receipt_no, sig), signature: sig,
  });
  return out({ ok: true, filename: `${p.receipt_no}.pdf`, pdfBase64: toBase64(pdf) });
}

/** Creates the payment row with a collision-safe reference. `make` runs the database function that inserts it. */
export async function createPaymentRow<T extends { id: string; amount_kobo: number }>(
  make: (reference: string) => PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>,
) {
  for (let i = 0; i < 3; i++) {
    const reference = newReference();
    const { data, error } = await make(reference);
    if (error) {
      if (error.code === "23505" && error.message.includes("reference")) continue; // reference collision: draw another
      return { error } as const;
    }
    const row = (data as T[] | null)?.[0];
    return row ? ({ reference, row } as const) : ({ error: { message: "server_error" } } as const);
  }
  return { error: { message: "server_error" } } as const;
}
