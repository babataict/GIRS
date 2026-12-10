// Staff casework rules shared by the `reveal-pii` and `assessments` functions [FR-STAFF-02..04, FR-ASMT-01..05, PR-13].
// Pure and dependency-free so Vitest can test it.
import { isUuid, MAX_KOBO } from "./filing.ts";

/** Lawful purposes a staff member can state when revealing PII (NDPA 2023). */
export const REVEAL_PURPOSES = [
  "Assessment review",
  "Audit / investigation",
  "Taxpayer support request",
  "Refund processing",
  "Legal / court order",
] as const;
export type RevealPurpose = (typeof REVEAL_PURPOSES)[number];

export const REVEAL_FIELDS = ["nin", "bvn", "phone", "email", "dob", "address", "rc"] as const;
export type RevealField = (typeof REVEAL_FIELDS)[number];

/** A case link is a reference (ack number, assessment or objection reference, or a ticket/court reference), never free prose. */
const CASE_REF = /^[A-Za-z0-9][A-Za-z0-9\-/_.]{2,39}$/;
export const isCaseRef = (v: unknown): v is string => typeof v === "string" && CASE_REF.test(v);

export type RevealRequest = { taxpayerId: string; fields: RevealField[]; purpose: RevealPurpose; caseRef: string };

export function validateReveal(raw: unknown): { ok: true; value: RevealRequest } | { ok: false; fields: Record<string, string> } {
  const r = (raw ?? {}) as Record<string, unknown>;
  const fields: Record<string, string> = {};
  if (!isUuid(r["taxpayerId"])) fields["taxpayerId"] = "Choose a taxpayer";
  const asked = r["fields"];
  if (!Array.isArray(asked) || asked.length === 0 || asked.length > REVEAL_FIELDS.length || asked.some((f) => !(REVEAL_FIELDS as readonly string[]).includes(f as string))) {
    fields["fields"] = "Choose which details to reveal";
  }
  if (!(REVEAL_PURPOSES as readonly string[]).includes(r["purpose"] as string)) fields["purpose"] = "Select a purpose";
  if (!isCaseRef(r["caseRef"])) fields["caseRef"] = "Enter the case reference (3 to 40 letters, digits, - / _ .)";
  if (Object.keys(fields).length) return { ok: false, fields };
  return {
    ok: true,
    value: {
      taxpayerId: r["taxpayerId"] as string,
      fields: [...new Set(asked as RevealField[])],
      purpose: r["purpose"] as RevealPurpose,
      caseRef: r["caseRef"] as string,
    },
  };
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const kobo = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= MAX_KOBO;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (v: unknown): v is string => typeof v === "string" && DATE.test(v) && !Number.isNaN(Date.parse(v));

export type CaseAction =
  | { action: "claim"; returnId: string }
  | { action: "assign"; returnId: string; assigneeId: string }
  | { action: "query"; returnId: string; note: string }
  | { action: "issue"; returnId: string; amountKobo: number; remarks: string; dueDate: string }
  | { action: "decide"; assessmentId: string; approve: boolean; note: string }
  | { action: "object"; assessmentId: string; reason: string }
  | { action: "resolve"; objectionId: string; outcome: "maintain" | "escalate" | "revise"; newAmountKobo: number | null; note: string };

export const STAFF_ACTIONS = ["claim", "assign", "query", "issue", "decide", "resolve"] as const;

/** Default due date for a new assessment: 30 days after issue. */
export const defaultDueDate = (from: Date = new Date()) => new Date(from.getTime() + 30 * 86_400_000).toISOString().slice(0, 10);

export function validateCaseAction(raw: unknown, today: Date = new Date()): { ok: true; value: CaseAction } | { ok: false; fields: Record<string, string> } {
  const r = (raw ?? {}) as Record<string, unknown>;
  const fail = (fields: Record<string, string>) => ({ ok: false as const, fields });
  switch (r["action"]) {
    case "claim":
      return isUuid(r["returnId"]) ? { ok: true, value: { action: "claim", returnId: r["returnId"] } } : fail({ returnId: "Invalid return" });
    case "assign":
      if (!isUuid(r["returnId"]) || !isUuid(r["assigneeId"])) return fail({ returnId: "Invalid return or officer" });
      return { ok: true, value: { action: "assign", returnId: r["returnId"], assigneeId: r["assigneeId"] } };
    case "query": {
      const note = text(r["note"], 500);
      if (!isUuid(r["returnId"])) return fail({ returnId: "Invalid return" });
      if (note.length < 5) return fail({ note: "Say what the taxpayer needs to correct" });
      return { ok: true, value: { action: "query", returnId: r["returnId"], note } };
    }
    case "issue": {
      const fields: Record<string, string> = {};
      if (!isUuid(r["returnId"])) fields["returnId"] = "Invalid return";
      if (!kobo(r["amountKobo"])) fields["amountKobo"] = "Enter a valid amount";
      const due = r["dueDate"] === undefined || r["dueDate"] === null || r["dueDate"] === "" ? defaultDueDate(today) : r["dueDate"];
      if (!validDate(due)) fields["dueDate"] = "Enter a valid due date";
      else if (due < today.toISOString().slice(0, 10)) fields["dueDate"] = "The due date cannot be in the past";
      if (Object.keys(fields).length) return fail(fields);
      return { ok: true, value: { action: "issue", returnId: r["returnId"] as string, amountKobo: r["amountKobo"] as number, remarks: text(r["remarks"], 1000), dueDate: due as string } };
    }
    case "decide": {
      if (!isUuid(r["assessmentId"])) return fail({ assessmentId: "Invalid assessment" });
      if (typeof r["approve"] !== "boolean") return fail({ approve: "Approve or reject" });
      const note = text(r["note"], 500);
      if (!r["approve"] && note.length < 5) return fail({ note: "Give a reason for rejecting" });
      return { ok: true, value: { action: "decide", assessmentId: r["assessmentId"], approve: r["approve"], note } };
    }
    case "object": {
      const reason = text(r["reason"], 2000);
      if (!isUuid(r["assessmentId"])) return fail({ assessmentId: "Invalid assessment" });
      if (reason.length < 10) return fail({ reason: "Explain your objection (at least 10 characters)" });
      return { ok: true, value: { action: "object", assessmentId: r["assessmentId"], reason } };
    }
    case "resolve": {
      const outcome = r["outcome"];
      if (!isUuid(r["objectionId"])) return fail({ objectionId: "Invalid objection" });
      if (outcome !== "maintain" && outcome !== "escalate" && outcome !== "revise") return fail({ outcome: "Choose an outcome" });
      const note = text(r["note"], 1000);
      if (note.length < 5) return fail({ note: "Record the reason for this decision" });
      if (outcome === "revise" && !kobo(r["newAmountKobo"])) return fail({ newAmountKobo: "Enter the revised amount" });
      return { ok: true, value: { action: "resolve", objectionId: r["objectionId"], outcome, newAmountKobo: outcome === "revise" ? (r["newAmountKobo"] as number) : null, note } };
    }
    default:
      return fail({ action: "Unknown action" });
  }
}

/** Database exception codes raised by the case functions -> HTTP status. */
const DB_ERRORS: Record<string, [string, number]> = {
  not_found: ["not_found", 404],
  not_in_scope: ["forbidden", 403],
  not_supervisor: ["forbidden", 403],
  not_admin: ["forbidden", 403],
  not_officer: ["forbidden", 403],
  self_approval: ["self_approval", 403],
  conflict: ["conflict_of_interest", 403],
  invalid_state: ["invalid_state", 409],
  already_assigned: ["already_assigned", 409],
  objection_window_closed: ["objection_window_closed", 409],
  invalid_assignee: ["invalid_assignee", 422],
  invalid_amount: ["invalid_amount", 422],
  invalid_outcome: ["invalid_outcome", 422],
};

export function mapDbError(error: { code?: string; message?: string }): [string, number] {
  const msg = error.message ?? "";
  for (const [k, v] of Object.entries(DB_ERRORS)) if (msg.includes(k)) return v;
  if (error.code === "23505") return ["already_exists", 409];
  return ["server_error", 500];
}

/** Settings an administrator may change through `admin-tax-rules`. */
export const SETTING_KEYS = ["assessment_approval_threshold_kobo"] as const;
