// POST /functions/v1/support
// Body: { action: "create", category, subject, message }   taxpayer / business agent
//       { action: "reply", ticketId, message }               the ticket's owner, or the staff who handle it
//       { action: "set-status", ticketId, status }           staff who handle it (open | resolved)
// Staff scope and routing are enforced again inside the database functions. Message text is never logged.
import { authenticate } from "../_shared/auth.ts";
import { mapSupportError, validateSupport } from "../_shared/support.ts";
import { createRuntime, handlePost, TAXPAYER_ROLES } from "../_shared/runtime.ts";

const rt = createRuntime();
const STAFF = ["tax_officer", "dpo"];

Deno.serve((req) =>
  handlePost(req, rt, async ({ admin, body, reply }) => {
    const caller = await authenticate(req, admin);
    if (!caller) return reply({ error: "unauthorized" }, 401);
    const v = validateSupport(body);
    if (!v.ok) return reply({ error: "validation", fields: v.fields }, 422);
    const a = v.value;
    const isTaxpayer = TAXPAYER_ROLES.includes(caller.role ?? "");
    const isStaff = STAFF.includes(caller.role ?? "") && caller.mfaOk;
    const fail = (e: { code?: string; message?: string }) => { const [c, s] = mapSupportError(e); return reply({ error: c }, s); };

    if (a.action === "create") {
      if (!isTaxpayer) return reply({ error: "forbidden" }, 403);
      const { data, error } = await admin.rpc("support_create", { p_actor: caller.userId, p_category: a.category, p_subject: a.subject, p_message: a.message });
      return error ? fail(error) : reply({ ok: true, ticket: { id: data?.[0]?.id, reference: data?.[0]?.reference } });
    }
    if (!isTaxpayer && !isStaff) return reply({ error: "forbidden" }, 403);
    if (a.action === "reply") {
      const { data, error } = await admin.rpc("support_reply", { p_actor: caller.userId, p_ticket: a.ticketId, p_message: a.message });
      return error ? fail(error) : reply({ ok: true, status: data });
    }
    if (!isStaff) return reply({ error: "forbidden" }, 403);
    const { error } = await admin.rpc("support_set_status", { p_actor: caller.userId, p_ticket: a.ticketId, p_status: a.status });
    return error ? fail(error) : reply({ ok: true });
  }),
);
