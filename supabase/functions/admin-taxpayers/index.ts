// POST /functions/v1/admin-taxpayers   system admin with a verified (MFA) session and the "taxpayers.edit" permission
//   { action: "update", taxpayerId, displayName?, businessName?, lga?, status?, phone?, email? }
// Phone and email are encrypted and blind-indexed like at registration. Only fields that are sent change.
// The change is written by a database function that sets the acting admin, so the audit log names who did it.
import { authenticate } from "../_shared/auth.ts";
import { hintFor } from "../_shared/crypto.ts";
import { isUuid } from "../_shared/filing.ts";
import { createRuntime, handlePost } from "../_shared/runtime.ts";
import { validateTaxpayerEdit } from "../_shared/taxpayeredit.ts";

const rt = createRuntime({ pii: true });

Deno.serve((req) =>
  handlePost(req, rt, async ({ admin, body, pii, reply }) => {
    const caller = await authenticate(req, admin);
    if (!caller) return reply({ error: "unauthorized" }, 401);
    if (caller.role !== "system_admin" || !caller.mfaOk) return reply({ error: "forbidden" }, 403);
    const { data: ok } = await admin.rpc("has_permission", { p_user: caller.userId, p_perm: "taxpayers.edit" });
    if (ok !== true) return reply({ error: "forbidden" }, 403);
    const b = (body ?? {}) as Record<string, unknown>;
    if (b["action"] !== "update") return reply({ error: "validation", fields: { action: "Unknown action" } }, 422);
    if (!isUuid(b["taxpayerId"])) return reply({ error: "validation", fields: { taxpayerId: "Invalid taxpayer" } }, 422);
    const v = validateTaxpayerEdit(b);
    if (!v.ok) return reply({ error: "validation", fields: v.fields }, 422);
    const e = v.value;
    const phone = e.phone ? { enc: await pii!.encrypt("phone", e.phone), hint: hintFor("phone", e.phone), bidx: await pii!.blindIndex("phone", e.phone) } : null;
    const email = e.email ? { enc: await pii!.encrypt("email", e.email), hint: hintFor("email", e.email), bidx: await pii!.blindIndex("email", e.email) } : null;
    const { error } = await admin.rpc("admin_update_taxpayer", {
      p_actor: caller.userId, p_id: b["taxpayerId"] as string,
      p_display_name: e.displayName ?? null, p_business_name: e.businessName ?? null, p_lga: e.lga ?? null, p_status: e.status ?? null,
      p_phone_enc: phone?.enc ?? null, p_phone_hint: phone?.hint ?? null, p_phone_bidx: phone?.bidx ?? null,
      p_email_enc: email?.enc ?? null, p_email_hint: email?.hint ?? null, p_email_bidx: email?.bidx ?? null,
    });
    if (error) {
      if (error.code === "23505") return reply({ error: "duplicate", fields: { phone: "That phone number or email already belongs to another taxpayer" } }, 409);
      if (error.message.includes("not_found")) return reply({ error: "not_found" }, 404);
      if (error.message.includes("not_admin")) return reply({ error: "forbidden" }, 403);
      return reply({ error: "server_error" }, 500);
    }
    return reply({ ok: true });
  }),
);
