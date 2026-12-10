// POST /functions/v1/export-my-data [FR-PRIV-05, UC-07, PR-14]
// Body: { format: "json" | "pdf", code }  (code from `privacy` action "challenge", purpose "export")
// Builds a copy of everything held about the signed-in taxpayer, stores it in a private bucket under a random name and
// returns a signed URL that works for 10 minutes. Earlier exports are deleted. Access and portability requests are
// completed once an export is delivered. The values are never logged.
import { authenticate } from "../_shared/auth.ts";
import type { PiiField } from "../_shared/crypto.ts";
import { otpIsMocked } from "../_shared/otp.ts";
import { CODE, exportLines, wrapLine } from "../_shared/privacy.ts";
import { checkChallenge } from "../_shared/reauth.ts";
import { renderExportReport } from "../_shared/pdf.ts";
import { createRuntime, env, handlePost, TAXPAYER_ROLES, taxpayerForUser } from "../_shared/runtime.ts";

const rt = createRuntime({ pii: true });
const BUCKET = "data-exports";
const URL_SECONDS = 600;
const FIELDS = ["nin", "bvn", "phone", "email", "dob", "address", "rc"] as const;

Deno.serve((req) =>
  handlePost(req, rt, async ({ admin, body, pii, reply }) => {
    const caller = await authenticate(req, admin);
    if (!caller) return reply({ error: "unauthorized" }, 401);
    if (!TAXPAYER_ROLES.includes(caller.role ?? "")) return reply({ error: "forbidden" }, 403);
    const secret = env("OTP_SECRET");
    if (!secret || !otpIsMocked(env)) return reply({ error: "not_configured" }, 503);

    const b = (body ?? {}) as Record<string, unknown>;
    if (b["format"] !== "json" && b["format"] !== "pdf") return reply({ error: "validation", fields: { format: "Choose JSON or PDF" } }, 422);
    if (!CODE.test(String(b["code"] ?? ""))) return reply({ error: "validation", fields: { code: "Enter the 6-digit code" } }, 422);
    const tp = await taxpayerForUser(admin, caller.userId);
    if (!tp) return reply({ error: "forbidden" }, 403);

    const check = await checkChallenge(admin, secret, caller.userId, "export", String(b["code"]));
    if (check !== "ok") return reply({ error: check }, check === "too_many_attempts" ? 429 : 422);

    const id = tp.id;
    const { data: row } = await admin.from("taxpayers")
      .select("tin, taxpayer_type, lga, status, display_name, business_name, created_at, nin_enc, bvn_enc, phone_enc, email_enc, dob_enc, address_enc, rc_enc")
      .eq("id", id).single();
    if (!row) return reply({ error: "server_error" }, 500);
    const personal: Record<string, string | null> = {};
    for (const f of FIELDS) {
      const token = (row as unknown as Record<string, string | null>)[`${f}_enc`];
      personal[f] = token ? await pii!.decrypt(f as PiiField, token) : null;
    }

    const [returns, assessments, payments, tccs, consents, consentHistory, dsrs, objections, notices, access] = await Promise.all([
      admin.from("returns").select("tax_type_id, period_label, declared_kobo, estimated_kobo, status, ack_number, submitted_at, details").eq("taxpayer_id", id).order("created_at"),
      admin.from("assessments").select("reference, tax_type_id, period_label, amount_kobo, due_date, status, issued_at").eq("taxpayer_id", id).in("status", ["assessed", "disputed", "settled"]).order("created_at"),
      admin.from("payments").select("reference, receipt_no, amount_kobo, method, status, paid_at").eq("taxpayer_id", id).order("created_at"),
      admin.from("tccs").select("reference, certificate_no, years_covered, purpose, status, requested_at, valid_until").eq("taxpayer_id", id).order("requested_at"),
      admin.from("consents").select("purpose, required, granted, notice_version, given_at, withdrawn_at").eq("taxpayer_id", id),
      admin.from("consent_events").select("purpose, granted, notice_version, created_at").eq("taxpayer_id", id).order("created_at"),
      admin.from("dsr_requests").select("reference, request_type, status, submitted_at, due_at, completed_at, response_note").eq("taxpayer_id", id).order("submitted_at"),
      admin.from("objections").select("reference, reason, status, created_at, resolved_at").eq("taxpayer_id", id).order("created_at"),
      admin.from("notices").select("kind, title, created_at").eq("taxpayer_id", id).order("created_at"),
      admin.from("access_log").select("actor_role, purpose, created_at").eq("taxpayer_id", id).order("created_at"),
    ]);

    // Amounts are integer kobo (1 naira = 100 kobo). Staff identities and internal fields are not part of the export.
    const data = {
      about: { generatedAt: new Date().toISOString(), note: "Copy of the personal data GIRS holds about you. Amounts are in kobo (100 kobo = NGN 1)." },
      profile: { tin: row.tin, type: row.taxpayer_type, lga: row.lga, status: row.status, name: row.display_name, businessName: row.business_name, registeredAt: row.created_at, ...personal },
      returns: returns.data ?? [], assessments: assessments.data ?? [], payments: payments.data ?? [], clearanceCertificates: tccs.data ?? [],
      objections: objections.data ?? [], consents: consents.data ?? [], consentHistory: consentHistory.data ?? [],
      dataSubjectRequests: dsrs.data ?? [], notices: notices.data ?? [], whoAccessedMyData: access.data ?? [],
    };

    const format = b["format"] as "json" | "pdf";
    const bytes = format === "json"
      ? new TextEncoder().encode(JSON.stringify(data, null, 2))
      : await renderExportReport("Your personal data - GIRS e-Tax", exportLines(data).flatMap((l) => wrapLine(l)));

    // Only the latest export is kept.
    const { data: old } = await admin.storage.from(BUCKET).list(id);
    if (old?.length) await admin.storage.from(BUCKET).remove(old.map((o) => `${id}/${o.name}`));

    const path = `${id}/${crypto.randomUUID()}.${format}`;
    const up = await admin.storage.from(BUCKET).upload(path, bytes, { contentType: format === "json" ? "application/json" : "application/pdf", upsert: false });
    if (up.error) return reply({ error: "server_error" }, 500);
    const signed = await admin.storage.from(BUCKET).createSignedUrl(path, URL_SECONDS, { download: format === "json" ? "my-data.json" : "my-data.pdf" });
    if (signed.error || !signed.data) return reply({ error: "server_error" }, 500);

    await admin.rpc("dsr_export_delivered", { p_actor: caller.userId });
    return reply({ ok: true, url: signed.data.signedUrl, expiresInSeconds: URL_SECONDS });
  }),
);
