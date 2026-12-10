// POST /functions/v1/reveal-pii [FR-STAFF-03, SR-07, PR-13, Rule 4]
// Body: { taxpayerId, fields[], purpose, caseRef }
// Full PII for one taxpayer, only for a tax officer, inside their scope (LGA or assigned case),
// with a stated purpose and case link. The access_log entry is written first; if it fails nothing is revealed.
import { authenticate } from "../_shared/auth.ts";
import { isCaseRef, validateReveal } from "../_shared/cases.ts";
import type { PiiField } from "../_shared/crypto.ts";
import { createRuntime, handlePost } from "../_shared/runtime.ts";

const rt = createRuntime({ pii: true });
const MAX_REVEALS_PER_HOUR = 40;
const ENC_COLUMN: Record<string, string> = { nin: "nin_enc", bvn: "bvn_enc", phone: "phone_enc", email: "email_enc", dob: "dob_enc", address: "address_enc", rc: "rc_enc" };

Deno.serve((req) =>
  handlePost(req, rt, async ({ admin, body, pii, reply }) => {
    const caller = await authenticate(req, admin);
    if (!caller) return reply({ error: "unauthorized" }, 401);
    if (caller.role !== "tax_officer" || !caller.mfaOk) return reply({ error: "forbidden" }, 403);

    const v = validateReveal(body);
    if (!v.ok) return reply({ error: "validation", fields: v.fields }, 422);
    const { taxpayerId, fields, purpose, caseRef } = v.value;

    const { data: inScope } = await admin.rpc("staff_in_scope", { p_user: caller.userId, p_taxpayer: taxpayerId });
    if (inScope !== true) return reply({ error: "forbidden" }, 403);

    // The case link must belong to this taxpayer when it names one of their records.
    if (isCaseRef(caseRef)) {
      const [ret, asm, obj] = await Promise.all([
        admin.from("returns").select("taxpayer_id").eq("ack_number", caseRef).maybeSingle(),
        admin.from("assessments").select("taxpayer_id").eq("reference", caseRef).maybeSingle(),
        admin.from("objections").select("taxpayer_id").eq("reference", caseRef).maybeSingle(),
      ]);
      const owner = ret.data?.taxpayer_id ?? asm.data?.taxpayer_id ?? obj.data?.taxpayer_id;
      if (owner && owner !== taxpayerId) return reply({ error: "case_mismatch" }, 422);
    }

    const since = new Date(Date.now() - 3600_000).toISOString();
    const { count } = await admin.from("access_log").select("id", { count: "exact", head: true }).eq("actor_id", caller.userId).gte("created_at", since);
    if ((count ?? 0) >= MAX_REVEALS_PER_HOUR) return reply({ error: "too_many_requests" }, 429);

    const cols = fields.map((f) => ENC_COLUMN[f]!).join(", ");
    const { data: row } = await admin.from("taxpayers").select(cols).eq("id", taxpayerId).maybeSingle();
    if (!row) return reply({ error: "not_found" }, 404);

    // Log first: a reveal that is not recorded must not happen.
    const logged = await admin.from("access_log").insert({
      taxpayer_id: taxpayerId, actor_id: caller.userId, actor_role: caller.role, purpose, case_ref: caseRef, fields,
    });
    if (logged.error) return reply({ error: "server_error" }, 500);

    const values: Record<string, string | null> = {};
    for (const f of fields) {
      const token = (row as unknown as Record<string, string | null>)[ENC_COLUMN[f]!];
      values[f] = token ? await pii!.decrypt(f as PiiField, token) : null;
    }
    return reply({ ok: true, values });
  }),
);
