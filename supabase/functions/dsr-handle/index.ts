// POST /functions/v1/dsr-handle [FR-PRIV-03, FR-PRIV-04, FR-DPO-02, UC-08]
// Body: { action: "review" | "reject" | "complete", requestId, note?, corrections? }   DPO with MFA only
// Completing applies the right: erasure on tax records becomes restriction with an explanation, restriction limits the
// account, objection withdraws optional consents, rectification applies DPO-entered corrections (encrypted here),
// access and portability are fulfilled through the export. Who decided is recorded.
import { authenticate } from "../_shared/auth.ts";
import type { PiiField } from "../_shared/crypto.ts";
import { hintFor } from "../_shared/crypto.ts";
import { isUuid } from "../_shared/filing.ts";
import { mapPrivacyError, validateCorrections, validateDsrDecision } from "../_shared/privacy.ts";
import { createRuntime, handlePost } from "../_shared/runtime.ts";

const rt = createRuntime({ pii: true });

Deno.serve((req) =>
  handlePost(req, rt, async ({ admin, body, pii, reply }) => {
    const caller = await authenticate(req, admin);
    if (!caller) return reply({ error: "unauthorized" }, 401);
    if (caller.role !== "dpo" || !caller.mfaOk) return reply({ error: "forbidden" }, 403);

    const v = validateDsrDecision(body, isUuid);
    if (!v.ok) return reply({ error: "validation", fields: v.fields }, 422);
    const d = v.value;
    const fail = (e: { code?: string; message?: string }) => { const [c, s] = mapPrivacyError(e); return reply({ error: c }, s); };

    if (d.action === "complete") {
      const { data: r } = await admin.from("dsr_requests").select("request_type, status").eq("id", d.requestId).maybeSingle();
      if (!r) return reply({ error: "not_found" }, 404);
      if (r.request_type === "rectification" && r.status !== "completed" && r.status !== "rejected") {
        const c = validateCorrections(d.corrections);
        if (!c.ok) return reply({ error: "validation", fields: c.fields }, 422);
        const cols: Record<string, string> = {};
        try {
          for (const [field, value] of Object.entries(c.value)) {
            const f = field as PiiField;
            cols[`${field}_enc`] = await pii!.encrypt(f, value);
            if (field === "phone" || field === "email") cols[`${field}_bidx`] = await pii!.blindIndex(f, value);
            cols[`${field}_hint`] = hintFor(f, value);
          }
        } catch {
          return reply({ error: "server_error" }, 500);
        }
        const { error } = await admin.rpc("dsr_apply_rectification", { p_actor: caller.userId, p_request: d.requestId, p_cols: cols });
        if (error) return error.code === "23505" ? reply({ error: "already_in_use" }, 409) : fail(error);
      }
    }

    const { data, error } = await admin.rpc("dsr_decide", { p_actor: caller.userId, p_request: d.requestId, p_action: d.action, p_note: "note" in d ? d.note || null : null });
    return error ? fail(error) : reply({ ok: true, status: data });
  }),
);
