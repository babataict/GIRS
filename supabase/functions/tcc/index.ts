// POST /functions/v1/tcc [FR-TCC-01..03, UC-06, Rule 8]
// Body: { action: "request", purpose }                         taxpayer
//       { action: "decide", tccId, approve, reason? }          tax officer, in scope
//       { action: "certificate", tccId }                       taxpayer -> { filename, pdfBase64 }
// Eligibility is the database's three-year compliance check, run at request time and again at approval.
import { authenticate } from "../_shared/auth.ts";
import { signCode, verifyUrl } from "../_shared/docsign.ts";
import { isUuid } from "../_shared/filing.ts";
import { mapPayError } from "../_shared/paystack.ts";
import { renderCertificate, toBase64 } from "../_shared/pdf.ts";
import { createRuntime, env, handlePost, TAXPAYER_ROLES, taxpayerForUser } from "../_shared/runtime.ts";

const rt = createRuntime();
const TCC_PURPOSES = ["Government contract", "Visa application", "Land / C of O", "Loan application", "Other"];
const appUrl = () => (env("PUBLIC_APP_URL") ?? (env("ALLOWED_ORIGINS") ?? "").split(",")[0] ?? "").trim();

Deno.serve((req) =>
  handlePost(req, rt, async ({ admin, body, reply }) => {
    const caller = await authenticate(req, admin);
    if (!caller) return reply({ error: "unauthorized" }, 401);
    const b = (body ?? {}) as Record<string, unknown>;
    const fail = (e: { code?: string; message?: string }) => { const [c, s] = mapPayError(e); return reply({ error: c }, s); };

    if (b["action"] === "request") {
      if (!TAXPAYER_ROLES.includes(caller.role ?? "")) return reply({ error: "forbidden" }, 403);
      if (!TCC_PURPOSES.includes(b["purpose"] as string)) return reply({ error: "validation", fields: { purpose: "Select a purpose" } }, 422);
      const { data, error } = await admin.rpc("tcc_request", { p_actor: caller.userId, p_purpose: b["purpose"] as string });
      if (error) return fail(error);
      return reply({ ok: true, reference: data?.[0]?.reference });
    }

    if (b["action"] === "decide") {
      if (caller.role !== "tax_officer" || !caller.mfaOk) return reply({ error: "forbidden" }, 403);
      if (!isUuid(b["tccId"]) || typeof b["approve"] !== "boolean") return reply({ error: "validation" }, 422);
      const reason = typeof b["reason"] === "string" ? b["reason"].trim().slice(0, 500) : "";
      if (!b["approve"] && reason.length < 5) return reply({ error: "validation", fields: { reason: "Give a reason for refusing" } }, 422);
      const { data, error } = await admin.rpc("tcc_decide", { p_actor: caller.userId, p_tcc: b["tccId"], p_approve: b["approve"], p_reason: reason || null });
      if (error) return fail(error);
      return reply({ ok: true, status: data });
    }

    if (b["action"] === "certificate") {
      if (!TAXPAYER_ROLES.includes(caller.role ?? "")) return reply({ error: "forbidden" }, 403);
      const key = env("DOC_SIGNING_KEY");
      if (!key || /replace/i.test(key) || !appUrl()) return reply({ error: "not_configured" }, 503);
      if (!isUuid(b["tccId"])) return reply({ error: "validation" }, 422);
      const tp = await taxpayerForUser(admin, caller.userId);
      if (!tp) return reply({ error: "forbidden" }, 403);
      const { data: t } = await admin
        .from("tccs")
        .select("certificate_no, status, years_covered, issued_at, valid_until, taxpayer_id, taxpayers(display_name, tin)")
        .eq("id", b["tccId"]).maybeSingle();
      if (!t || t.taxpayer_id !== tp.id || t.status !== "issued" || !t.certificate_no) return reply({ error: "not_found" }, 404);
      const sig = await signCode(t.certificate_no, key);
      const pdf = await renderCertificate({
        certificateNo: t.certificate_no, name: t.taxpayers?.display_name ?? "", tin: t.taxpayers?.tin ?? "", years: t.years_covered,
        issuedOn: (t.issued_at ?? "").slice(0, 10), validUntil: t.valid_until ?? "", qrUrl: verifyUrl(appUrl(), t.certificate_no, sig), signature: sig,
      });
      return reply({ ok: true, filename: `${t.certificate_no}.pdf`, pdfBase64: toBase64(pdf) });
    }

    return reply({ error: "validation", fields: { action: "Unknown action" } }, 422);
  }),
);
