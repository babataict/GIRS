// POST /functions/v1/verify-document [FR-PAY-04, FR-TCC-04] (public: no sign-in)
// Body: { code, sig }. Reached from the QR code on a receipt or certificate, or typed in on /verify.
// A wrong signature, an unknown code and a malformed code all give the same answer, so codes cannot be enumerated.
// A certificate shows only the holder's name, a masked TIN and its validity; a receipt shows no name.
import { checkSignature, isReceiptNo, isTccNo, maskTin, type PublicDocument } from "../_shared/docsign.ts";
import { bucketKey } from "../_shared/publicpay.ts";
import { createRuntime, env, handlePost } from "../_shared/runtime.ts";

const rt = createRuntime();
const TAX_NAME: Record<string, string> = { paye: "PAYE", da: "Direct Assessment", wht: "Withholding Tax", dl: "Development Levy", bpl: "Business Premises Levy" };

Deno.serve((req) =>
  handlePost(req, rt, async ({ admin, body, reply }) => {
    const key = env("DOC_SIGNING_KEY");
    if (!key || /replace/i.test(key)) return reply({ error: "not_configured" }, 503);
    const address = (req.headers.get("x-forwarded-for") ?? req.headers.get("cf-connecting-ip") ?? "unknown").split(",")[0]!.trim();
    const { data: okRate } = await admin.rpc("rate_limit_hit", { p_key: await bucketKey("verify", address, key), p_limit: 60, p_window_seconds: 600 });
    if (okRate === false) return reply({ error: "rate_limited" }, 429);
    const b = (body ?? {}) as Record<string, unknown>;
    const none = () => reply({ ok: true, found: false });
    const code = b["code"];
    if (!(isReceiptNo(code) || isTccNo(code)) || !(await checkSignature(code, b["sig"], key))) return none();

    if (isTccNo(code)) {
      const { data: t } = await admin.from("tccs").select("certificate_no, status, valid_until, taxpayers(display_name, tin)").eq("certificate_no", code).maybeSingle();
      if (!t || !t.taxpayers) return none();
      const status = t.status !== "issued" ? "not_issued" : t.valid_until && t.valid_until >= new Date().toISOString().slice(0, 10) ? "valid" : "expired";
      const doc: PublicDocument = { kind: "tcc", valid: status === "valid", status, certificateNo: t.certificate_no!, name: t.taxpayers.display_name, tin: maskTin(t.taxpayers.tin), validUntil: t.valid_until };
      return reply({ ok: true, found: true, document: doc });
    }

    const { data: p } = await admin
      .from("payments")
      .select("receipt_no, amount_kobo, paid_at, status, assessments(tax_type_id), revenue_invoices(description), taxpayers(tin)")
      .eq("receipt_no", code).maybeSingle();
    if (!p) return none();
    const doc: PublicDocument = {
      kind: "receipt", valid: p.status === "paid", receiptNo: p.receipt_no!, amountKobo: p.amount_kobo, paidOn: (p.paid_at ?? "").slice(0, 10),
      taxType: p.assessments ? (TAX_NAME[p.assessments.tax_type_id] ?? "") : (p.revenue_invoices?.description ?? ""), tin: p.taxpayers ? maskTin(p.taxpayers.tin) : "Not registered",
    };
    return reply({ ok: true, found: true, document: doc });
  }),
);
