// POST /functions/v1/dpo [FR-DPO-01..08, UC-10, UC-11]   DPO with MFA only
// Body: { action, ... } where action is one of
//   breach-log, breach-status, dsr-extend, dpia-save, ropa-save, processor-save, retention-rule-save,
//   retention-flag, retention-decide, retention-run, alert-ack, report
// Every write runs as the acting DPO (audited). Breach notification drafts are generated here; nothing is sent.
import { authenticate } from "../_shared/auth.ts";
import {
  BREACH_STATUSES, mapDpoError, ndpcDraft, reportCsv, subjectNoticeDraft, validateBreach, validateDpia, validateProcessor, validateRetentionRule,
  validateRopa, complianceChecks, complianceScore, type Metrics,
} from "../_shared/dpo.ts";
import { isUuid } from "../_shared/filing.ts";
import { renderExportReport, toBase64 } from "../_shared/pdf.ts";
import { createRuntime, handlePost } from "../_shared/runtime.ts";

const rt = createRuntime();

Deno.serve((req) =>
  handlePost(req, rt, async ({ admin, body, reply }) => {
    const caller = await authenticate(req, admin);
    if (!caller) return reply({ error: "unauthorized" }, 401);
    if (caller.role !== "dpo" || !caller.mfaOk) return reply({ error: "forbidden" }, 403);
    const b = (body ?? {}) as Record<string, unknown>;
    const actor = caller.userId;
    const fail = (e: { code?: string; message?: string }) => { const [c, s] = mapDpoError(e); return reply({ error: c }, s); };
    const invalid = (fields: Record<string, string>) => reply({ error: "validation", fields }, 422);
    const save = async (table: string, id: string | null, row: Record<string, unknown>) => {
      const { data, error } = await admin.rpc("dpo_save", { p_actor: actor, p_table: table, p_id: id, p_row: row });
      return error ? fail(error) : reply({ ok: true, id: data });
    };
    const optId = (): string | null | false => (b["id"] == null ? null : isUuid(b["id"]) ? (b["id"] as string) : false);

    switch (b["action"]) {
      case "breach-log": {
        const v = validateBreach(b);
        if (!v.ok) return invalid(v.fields);
        const { data: reference, error } = await admin.rpc("next_breach_reference");
        if (error || !reference) return reply({ error: "server_error" }, 500);
        const x = { ...v.value, reference: reference as string };
        return save("breaches", null, {
          reference, title: x.title, description: x.description || null, detected_at: x.detectedAt, severity: x.severity, records_affected: x.recordsAffected,
          data_categories: x.dataCategories || null, consequences: x.consequences || null, measures: x.measures || null,
          ndpc_draft: ndpcDraft(x), subject_notice_draft: subjectNoticeDraft(x), created_by: actor,
        });
      }
      case "breach-status": {
        if (!isUuid(b["id"]) || !(BREACH_STATUSES as readonly string[]).includes(b["status"] as string) || b["status"] === "investigating") return invalid({ status: "Choose contained, notified or closed" });
        const { data: cur } = await admin.from("breaches").select("status").eq("id", b["id"]).maybeSingle();
        if (!cur) return reply({ error: "not_found" }, 404);
        if (cur.status === "closed" || (cur.status === "notified" && b["status"] !== "closed")) return reply({ error: "invalid_state" }, 409);
        const now = new Date().toISOString();
        const row: Record<string, unknown> = { status: b["status"] };
        if (b["status"] === "contained") row["contained_at"] = now;
        if (b["status"] === "notified") row["ndpc_notified_at"] = now;
        if (b["status"] === "closed") row["closed_at"] = now;
        return save("breaches", b["id"] as string, row);
      }
      case "dsr-extend": {
        if (!isUuid(b["requestId"])) return invalid({ requestId: "Invalid request" });
        const reason = typeof b["reason"] === "string" ? b["reason"].trim().slice(0, 500) : "";
        if (reason.length < 10) return invalid({ reason: "Record why more time is needed (at least 10 characters)" });
        const { data, error } = await admin.rpc("dsr_extend", { p_actor: actor, p_request: b["requestId"], p_reason: reason });
        return error ? fail(error) : reply({ ok: true, extendedUntil: data });
      }
      case "dpia-save": {
        const id = optId();
        if (id === false) return invalid({ id: "Invalid DPIA" });
        const v = validateDpia(b);
        if (!v.ok) return invalid(v.fields);
        const row: Record<string, unknown> = { ...v.value };
        if (!id) {
          const { data: reference } = await admin.rpc("next_dpia_reference");
          row["reference"] = reference;
          row["created_by"] = actor;
        }
        return save("dpias", id, row);
      }
      case "ropa-save": {
        const id = optId();
        if (id === false) return invalid({ id: "Invalid entry" });
        const v = validateRopa(b);
        return v.ok ? save("processing_activities", id, v.value) : invalid(v.fields);
      }
      case "processor-save": {
        const id = optId();
        if (id === false) return invalid({ id: "Invalid processor" });
        const v = validateProcessor(b);
        return v.ok ? save("processors", id, v.value) : invalid(v.fields);
      }
      case "retention-rule-save": {
        if (!isUuid(b["id"])) return invalid({ id: "Invalid rule" });
        const v = validateRetentionRule(b);
        return v.ok ? save("retention_rules", b["id"] as string, v.value) : invalid(v.fields);
      }
      case "retention-flag": {
        const { data, error } = await admin.rpc("retention_flag");
        return error ? fail(error) : reply({ ok: true, flagged: data });
      }
      case "retention-decide": {
        const ids = b["ids"];
        if (!Array.isArray(ids) || ids.length === 0 || ids.length > 500 || !ids.every(isUuid) || typeof b["approve"] !== "boolean") return invalid({ ids: "Choose items" });
        const { data, error } = await admin.rpc("retention_decide", { p_actor: actor, p_ids: ids as string[], p_approve: b["approve"] });
        return error ? fail(error) : reply({ ok: true, count: data });
      }
      case "retention-run": {
        const { data, error } = await admin.rpc("retention_execute", { p_actor: actor });
        return error ? fail(error) : reply({ ok: true, processed: data });
      }
      case "alert-ack": {
        if (!isUuid(b["id"])) return invalid({ id: "Invalid alert" });
        const { error } = await admin.rpc("acknowledge_alert", { p_actor: actor, p_alert: b["id"] });
        return error ? fail(error) : reply({ ok: true });
      }
      case "report": {
        if (b["format"] !== "csv" && b["format"] !== "pdf") return invalid({ format: "Choose CSV or PDF" });
        const { data, error } = await admin.rpc("compliance_metrics");
        if (error || !data) return reply({ error: "server_error" }, 500);
        const m = data as Metrics;
        const stamp = m.generatedAt.slice(0, 10);
        if (b["format"] === "csv") return reply({ ok: true, filename: `NDPA_compliance_${stamp}.csv`, csv: reportCsv(m) });
        const lines = reportCsv(m).trim().split("\n").slice(1).map((l) => l.replace(/^"|"$/g, "").replace(/","|",|,"|,(?=[^,]*$)/, ": "));
        const pdf = await renderExportReport(`NDPA compliance report ${stamp} - score ${complianceScore(m)}%`, [
          "# Summary", ...lines, "# Controls", ...complianceChecks(m).map((c) => `${c.ok ? "[x]" : "[ ]"} ${c.label}`),
        ]);
        return reply({ ok: true, filename: `NDPA_compliance_${stamp}.pdf`, pdfBase64: toBase64(pdf) });
      }
      default:
        return invalid({ action: "Unknown action" });
    }
  }),
);
