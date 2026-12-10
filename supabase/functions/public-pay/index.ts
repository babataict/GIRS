// POST /functions/v1/public-pay [FR-PAY-01..04, PR-*] (public: no sign-in)
//   { action: "catalogue" }                               -> MDAs, revenue heads and sub-heads that can be paid
//   { action: "lookup", query }                           -> masked matches (TIN, phone and email exact; otherwise name search)
//   { action: "outstanding", taxpayerId }                 -> what that taxpayer owes
//   { action: "start", mode: "existing", taxpayerId, kind, id, method }
//   { action: "start", mode: "new", subheadId, amountKobo?, method, taxpayerId | payer: { name, kind, phone, email } }
//                                                         -> { authorizationUrl, reference, claim }
//   { action: "status", reference, claim } / { action: "receipt", reference, claim }
// The browser keeps the `claim` secret; only its keyed hash is stored, so a payment's status and receipt are visible only to its payer.
// Amounts always come from the database. Lookups return masked names and are rate limited per (hashed) caller address.
import { buildReceipt, createPaymentRow, gatewayProblem, isMethod, startCheckout, verifyWithGateway } from "../_shared/checkout.ts";
import { hintFor } from "../_shared/crypto.ts";
import { isUuid } from "../_shared/filing.ts";
import { isPaymentReference, type Method } from "../_shared/paystack.ts";
import { bucketKey, claimHash, classifyQuery, isClaim, likePattern, mapPublicPayError, maskName, newClaim, validateAmount, validatePayer } from "../_shared/publicpay.ts";
import { createRuntime, env, handlePost } from "../_shared/runtime.ts";
import { maskTin } from "../_shared/docsign.ts";

const rt = createRuntime({ pii: true });
const LIMITS: Record<string, [number, number]> = { lookup: [30, 600], outstanding: [60, 600], start: [12, 600], status: [120, 600], receipt: [30, 600], catalogue: [120, 600] };

Deno.serve((req) =>
  handlePost(req, rt, async ({ admin, body, pii, reply }) => {
    const b = (body ?? {}) as Record<string, unknown>;
    const action = typeof b["action"] === "string" ? b["action"] : "";
    const limit = LIMITS[action];
    if (!limit) return reply({ error: "validation", fields: { action: "Unknown action" } }, 422);
    const key = env("DOC_SIGNING_KEY") ?? "";
    if (!key || /replace/i.test(key)) return reply({ error: "not_configured" }, 503);

    const address = (req.headers.get("x-forwarded-for") ?? req.headers.get("cf-connecting-ip") ?? "unknown").split(",")[0]!.trim();
    const { data: okRate } = await admin.rpc("rate_limit_hit", { p_key: await bucketKey(action, address, key), p_limit: limit[0], p_window_seconds: limit[1] });
    if (okRate === false) return reply({ error: "rate_limited" }, 429);

    if (action === "catalogue") {
      const { data: mdas } = await admin.from("mdas").select("id, code, name, revenue_heads(id, code, name, active, revenue_subheads(id, code, name, active, amount_type, fixed_amount_kobo, min_amount_kobo, max_amount_kobo))").eq("active", true).order("name");
      const tree = (mdas ?? []).map((m) => ({
        id: m.id, code: m.code, name: m.name,
        heads: (m.revenue_heads ?? []).filter((h) => h.active).map((h) => ({
          id: h.id, code: h.code, name: h.name,
          subheads: (h.revenue_subheads ?? []).filter((s) => s.active).map((s) => ({
            id: s.id, code: s.code, name: s.name, amountType: s.amount_type, fixedKobo: s.fixed_amount_kobo, minKobo: s.min_amount_kobo, maxKobo: s.max_amount_kobo,
          })),
        })).filter((h) => h.subheads.length),
      })).filter((m) => m.heads.length);
      return reply({ ok: true, mdas: tree });
    }

    if (action === "lookup") {
      const q = classifyQuery(b["query"]);
      if (!q) return reply({ error: "validation", fields: { query: "Enter at least 3 characters" } }, 422);
      const cols = "id, display_name, business_name, taxpayer_type, tin, lga";
      let rows: { id: string; display_name: string; business_name: string | null; taxpayer_type: string; tin: string; lga: string }[] = [];
      if (q.kind === "tin") {
        const { data } = await admin.from("taxpayers").select(cols).eq("status", "active").eq("tin", q.value).limit(1);
        rows = data ?? [];
      } else if (q.kind === "phone" || q.kind === "email") {
        const bidx = await pii!.blindIndex(q.kind, q.value);
        const { data } = await admin.from("taxpayers").select(cols).eq("status", "active").eq(`${q.kind}_bidx`, bidx).limit(1);
        rows = data ?? [];
      } else {
        const p = likePattern(q.value);
        const { data } = await admin.from("taxpayers").select(cols).eq("status", "active").or(`display_name.ilike.${p},business_name.ilike.${p}`).order("display_name").limit(6);
        rows = data ?? [];
      }
      return reply({
        ok: true, exact: q.kind !== "name",
        matches: rows.map((r) => ({
          taxpayerId: r.id, type: r.taxpayer_type, name: maskName(r.business_name ?? r.display_name), lga: r.lga, tin: maskTin(r.tin),
        })),
      });
    }

    if (action === "outstanding") {
      if (!isUuid(b["taxpayerId"])) return reply({ error: "validation" }, 422);
      const { data: t } = await admin.from("taxpayers").select("id, display_name, business_name, taxpayer_type, tin, lga, status").eq("id", b["taxpayerId"]).maybeSingle();
      if (!t || t.status !== "active") return reply({ error: "not_found" }, 404);
      const [{ data: as }, { data: ri }] = await Promise.all([
        admin.from("assessments").select("id, reference, amount_kobo, period_label, due_date, tax_types(name)").eq("taxpayer_id", t.id).eq("status", "assessed").gt("amount_kobo", 0).order("due_date"),
        admin.from("revenue_invoices").select("id, reference, amount_kobo, description, due_date").eq("taxpayer_id", t.id).eq("status", "unpaid").order("due_date"),
      ]);
      const items = [
        ...(as ?? []).map((a) => ({ kind: "assessment", id: a.id, reference: a.reference, description: `${a.tax_types?.name ?? "Tax"} assessment, ${a.period_label}`, amountKobo: a.amount_kobo, dueDate: a.due_date })),
        ...(ri ?? []).map((i) => ({ kind: "revenue", id: i.id, reference: i.reference, description: i.description, amountKobo: i.amount_kobo, dueDate: i.due_date })),
      ];
      return reply({ ok: true, taxpayer: { taxpayerId: t.id, type: t.taxpayer_type, name: maskName(t.business_name ?? t.display_name), lga: t.lga, tin: maskTin(t.tin) }, items });
    }

    if (action === "start") {
      if (gatewayProblem()) return reply({ error: "payments_not_configured" }, 503);
      if (!isMethod(b["method"])) return reply({ error: "validation", fields: { method: "Choose a payment method" } }, 422);
      const method = b["method"] as Method;
      const claim = newClaim();
      const hash = await claimHash(claim, key);
      const registered = isUuid(b["taxpayerId"]) ? (b["taxpayerId"] as string) : null;

      if (b["mode"] === "existing") {
        if (!registered || (b["kind"] !== "assessment" && b["kind"] !== "revenue") || !isUuid(b["id"])) return reply({ error: "validation" }, 422);
        const made = await createPaymentRow<{ id: string; amount_kobo: number; taxpayer_id: string; label?: string }>((reference) =>
          admin.rpc("public_pay_existing", { p_taxpayer: registered, p_kind: b["kind"] as string, p_id: b["id"] as string, p_method: method, p_reference: reference, p_claim_hash: hash }));
        if ("error" in made) { const [code, status] = mapPublicPayError(made.error); return reply({ error: code }, status); }
        const out = await startCheckout(admin, { reference: made.reference, amountKobo: made.row.amount_kobo, customer: registered, method, callbackPath: "/pay/return", label: made.row.label ?? "invoice" });
        return reply(out.status === 200 ? { ...out.body, claim } : out.body, out.status);
      }

      if (b["mode"] === "new") {
        if (!isUuid(b["subheadId"])) return reply({ error: "validation", fields: { subheadId: "Choose what you are paying for" } }, 422);
        let amount: number | null = null;
        if (b["amountKobo"] != null) { amount = validateAmount(b["amountKobo"]); if (amount === null) return reply({ error: "validation", fields: { amountKobo: "Enter a valid amount" } }, 422); }
        let payer = { name: null as string | null, kind: null as string | null, phoneEnc: null as string | null, phoneHint: null as string | null, emailEnc: null as string | null, emailHint: null as string | null };
        if (!registered) {
          const v = validatePayer((b["payer"] ?? {}) as Record<string, unknown>);
          if (!v.ok) return reply({ error: "validation", fields: v.fields }, 422);
          payer = {
            name: v.value.name, kind: v.value.kind,
            phoneEnc: await pii!.encrypt("phone", v.value.phone), phoneHint: hintFor("phone", v.value.phone),
            emailEnc: await pii!.encrypt("email", v.value.email), emailHint: hintFor("email", v.value.email),
          };
        }
        const made = await createPaymentRow<{ id: string; amount_kobo: number; label?: string }>((reference) =>
          admin.rpc("public_pay_new", {
            p_taxpayer: registered, p_subhead: b["subheadId"] as string, p_amount_kobo: amount, p_payer_name: payer.name, p_payer_kind: payer.kind,
            p_phone_enc: payer.phoneEnc, p_phone_hint: payer.phoneHint, p_email_enc: payer.emailEnc, p_email_hint: payer.emailHint,
            p_method: method, p_reference: reference, p_claim_hash: hash,
          }));
        if ("error" in made) { const [code, status] = mapPublicPayError(made.error); return reply({ error: code }, status); }
        const out = await startCheckout(admin, {
          reference: made.reference, amountKobo: made.row.amount_kobo, customer: registered ?? `guest-${made.reference.toLowerCase()}`, method,
          callbackPath: "/pay/return", label: made.row.label ?? "invoice",
        });
        return reply(out.status === 200 ? { ...out.body, claim } : out.body, out.status);
      }
      return reply({ error: "validation" }, 422);
    }

    // status / receipt: only the holder of the claim secret
    if (!isPaymentReference(b["reference"]) || !isClaim(b["claim"])) return reply({ error: "not_found" }, 404);
    const access = { kind: "claim", hash: await claimHash(b["claim"], key) } as const;
    const out = action === "status" ? await verifyWithGateway(admin, b["reference"], access) : await buildReceipt(admin, { reference: b["reference"] }, access);
    return reply(out.body, out.status);
  }),
);
