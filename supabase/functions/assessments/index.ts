// POST /functions/v1/assessments [FR-STAFF-02, FR-ASMT-01..05, UC-04, UC-09, Rule 8]
// Body: { action, ... } where action is
//   tax officer: claim | query | issue | resolve (maintain or escalate)
//   system admin: assign | decide (approve or reject) | resolve (maintain or revise the amount)      taxpayer: object
// Roles and MFA are checked here; scope, self-approval and state rules are enforced again inside the database
// functions, so a bug in this layer cannot bypass them. Free text is never logged.
import { authenticate } from "../_shared/auth.ts";
import { mapDbError, validateCaseAction } from "../_shared/cases.ts";
import { createRuntime, handlePost, TAXPAYER_ROLES } from "../_shared/runtime.ts";

const rt = createRuntime();

Deno.serve((req) =>
  handlePost(req, rt, async ({ admin, body, reply }) => {
    const caller = await authenticate(req, admin);
    if (!caller) return reply({ error: "unauthorized" }, 401);

    const v = validateCaseAction(body);
    if (!v.ok) return reply({ error: "validation", fields: v.fields }, 422);
    const a = v.value;

    const isOfficer = caller.role === "tax_officer" && caller.mfaOk;
    const isAdmin = caller.role === "system_admin" && caller.mfaOk; // admins always need a verified MFA session
    if (a.action === "object") {
      if (!TAXPAYER_ROLES.includes(caller.role ?? "")) return reply({ error: "forbidden" }, 403);
    } else if (a.action === "assign" || a.action === "decide") {
      if (!isAdmin) return reply({ error: "forbidden" }, 403);
    } else if (a.action === "resolve") {
      if (!isOfficer && !isAdmin) return reply({ error: "forbidden" }, 403);
    } else if (!isOfficer) {
      return reply({ error: "forbidden" }, 403);
    }

    const fail = (e: { code?: string; message?: string }) => {
      const [code, status] = mapDbError(e);
      return reply({ error: code }, status);
    };
    const actor = caller.userId;

    switch (a.action) {
      case "claim": {
        const { error } = await admin.rpc("staff_claim_return", { p_actor: actor, p_return: a.returnId });
        return error ? fail(error) : reply({ ok: true });
      }
      case "assign": {
        const { error } = await admin.rpc("staff_assign_return", { p_actor: actor, p_return: a.returnId, p_assignee: a.assigneeId });
        return error ? fail(error) : reply({ ok: true });
      }
      case "query": {
        const { error } = await admin.rpc("staff_query_return", { p_actor: actor, p_return: a.returnId, p_note: a.note });
        return error ? fail(error) : reply({ ok: true });
      }
      case "issue": {
        const { data, error } = await admin.rpc("staff_issue_assessment", {
          p_actor: actor, p_return: a.returnId, p_amount_kobo: a.amountKobo, p_remarks: a.remarks || null, p_due: a.dueDate,
        });
        if (error) return fail(error);
        const row = data?.[0];
        return reply({ ok: true, assessment: { id: row?.id, reference: row?.reference, status: row?.status } });
      }
      case "decide": {
        const { data, error } = await admin.rpc("staff_decide_assessment", {
          p_actor: actor, p_assessment: a.assessmentId, p_approve: a.approve, p_note: a.note || null,
        });
        return error ? fail(error) : reply({ ok: true, status: data });
      }
      case "object": {
        const { data, error } = await admin.rpc("raise_objection", { p_actor: actor, p_assessment: a.assessmentId, p_reason: a.reason });
        if (error) return fail(error);
        return reply({ ok: true, objection: { id: data?.[0]?.id, reference: data?.[0]?.reference } });
      }
      case "resolve": {
        const { data, error } = await admin.rpc("staff_resolve_objection", {
          p_actor: actor, p_objection: a.objectionId, p_outcome: a.outcome, p_new_amount_kobo: a.newAmountKobo, p_note: a.note,
        });
        return error ? fail(error) : reply({ ok: true, status: data });
      }
    }
  }),
);
