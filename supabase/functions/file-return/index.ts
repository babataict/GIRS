// POST /functions/v1/file-return [FR-FILE-01..05]
// Body: { action: "save" | "submit", returnId?, taxType, period, declaredKobo, details?, payeDocumentId? }
// Saves a draft or submits it. The liability estimate and acknowledgement number are computed in the
// database (save_return), so the browser cannot influence them.
import { authenticate } from "../_shared/auth.ts";
import { validateReturn } from "../_shared/filing.ts";
import { BUCKET } from "../_shared/files.ts";
import { parsePayeSchedule } from "../_shared/paye-csv.ts";
import { createRuntime, handlePost, TAXPAYER_ROLES, taxpayerForUser } from "../_shared/runtime.ts";

const rt = createRuntime();

Deno.serve((req) =>
  handlePost(req, rt, async ({ admin, body, reply }) => {
    const caller = await authenticate(req, admin);
    if (!caller) return reply({ error: "unauthorized" }, 401);
    if (!TAXPAYER_ROLES.includes(caller.role ?? "")) return reply({ error: "forbidden" }, 403);

    const action = (body as { action?: unknown } | null)?.action;
    if (action !== "save" && action !== "submit") return reply({ error: "invalid_request" }, 400);
    const parsed = validateReturn(body);
    if (!parsed.ok) return reply({ error: "validation", fields: parsed.fields }, 422);
    const v = parsed.value;

    const tp = await taxpayerForUser(admin, caller.userId);
    if (!tp) return reply({ error: "forbidden" }, 403);

    let declaredKobo = v.declaredKobo;
    const details: Record<string, string | number> = { ...v.details };

    if (v.payeDocumentId) {
      if (v.taxType !== "paye") return reply({ error: "validation", fields: { payeDocumentId: "Schedules apply to PAYE returns only" } }, 422);
      const { data: doc } = await admin
        .from("documents")
        .select("id, storage_path")
        .eq("id", v.payeDocumentId)
        .eq("taxpayer_id", tp.id)
        .eq("doc_type", "paye_schedule")
        .eq("scan_status", "clean")
        .maybeSingle();
      if (!doc) return reply({ error: "validation", fields: { payeDocumentId: "Schedule not found or not verified" } }, 422);
      const file = await admin.storage.from(BUCKET).download(doc.storage_path);
      if (file.error || !file.data) return reply({ error: "server_error" }, 500);
      const schedule = parsePayeSchedule(await file.data.text());
      if (!schedule.ok) return reply({ error: "schedule_invalid", errors: schedule.errors }, 422);
      declaredKobo = schedule.totalGrossKobo;
      details["employee_count"] = schedule.employeeCount;
    }

    const { data, error } = await admin.rpc("save_return", {
      p_actor: caller.userId,
      p_taxpayer_id: tp.id,
      p_return_id: v.returnId ?? null,
      p_tax_type: v.taxType,
      p_period: v.period,
      p_declared_kobo: declaredKobo,
      p_details: details,
      p_submit: action === "submit",
    });
    if (error) {
      const m = error.message;
      if (m.includes("taxpayer_not_active")) return reply({ error: "account_not_active" }, 403);
      if (m.includes("return_not_editable")) return reply({ error: "return_not_editable" }, 409);
      if (m.includes("returns_one_filing_per_period")) return reply({ error: "already_filed" }, 409);
      return reply({ error: "server_error" }, 500);
    }
    const returnId = (data as { id: string }).id;
    if (v.payeDocumentId) await admin.from("documents").update({ return_id: returnId }).eq("id", v.payeDocumentId);
    // Attach verified supporting documents the taxpayer owns (and that are not already attached).
    if (v.documentIds?.length) {
      await admin.from("documents").update({ return_id: returnId }).in("id", v.documentIds).eq("taxpayer_id", tp.id).eq("scan_status", "clean").is("return_id", null);
    }
    return reply({ ok: true, return: data });
  }),
);
