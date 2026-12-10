// Support ticket rules. Pure and dependency-free so Vitest can test it.
export const SUPPORT_CATEGORIES = ["payment", "assessment", "registration", "technical", "privacy"] as const;
export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number];
export const CATEGORY_LABEL: Record<SupportCategory, string> = {
  payment: "Payment issue", assessment: "Assessment query", registration: "TIN / registration", technical: "Technical problem", privacy: "Privacy concern",
};
/** Who answers: privacy goes to the DPO, everything else to the tax officers for the taxpayer's LGA. */
export const HANDLER: Record<SupportCategory, string> = {
  payment: "your tax office", assessment: "your tax office", registration: "your tax office", technical: "your tax office", privacy: "the Data Protection Officer",
};

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+\n/g, "\n").slice(0, max) : "");
const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export type SupportAction =
  | { action: "create"; category: SupportCategory; subject: string; message: string }
  | { action: "reply"; ticketId: string; message: string }
  | { action: "set-status"; ticketId: string; status: "open" | "resolved" };

export function validateSupport(raw: unknown): { ok: true; value: SupportAction } | { ok: false; fields: Record<string, string> } {
  const r = (raw ?? {}) as Record<string, unknown>;
  const fail = (fields: Record<string, string>) => ({ ok: false as const, fields });
  switch (r["action"]) {
    case "create": {
      const subject = text(r["subject"], 150), message = text(r["message"], 4000);
      const f: Record<string, string> = {};
      if (!(SUPPORT_CATEGORIES as readonly string[]).includes(r["category"] as string)) f["category"] = "Choose a category";
      if (subject.length < 3) f["subject"] = "Add a short subject";
      if (message.length < 10) f["message"] = "Describe the problem (at least 10 characters)";
      return Object.keys(f).length ? fail(f) : { ok: true, value: { action: "create", category: r["category"] as SupportCategory, subject, message } };
    }
    case "reply": {
      const message = text(r["message"], 4000);
      if (!isUuid(r["ticketId"])) return fail({ ticketId: "Invalid ticket" });
      if (message.length < 1) return fail({ message: "Write a reply" });
      return { ok: true, value: { action: "reply", ticketId: r["ticketId"], message } };
    }
    case "set-status":
      if (!isUuid(r["ticketId"])) return fail({ ticketId: "Invalid ticket" });
      if (r["status"] !== "open" && r["status"] !== "resolved") return fail({ status: "Choose open or resolved" });
      return { ok: true, value: { action: "set-status", ticketId: r["ticketId"], status: r["status"] } };
    default:
      return fail({ action: "Unknown action" });
  }
}

const DB_ERRORS: Record<string, [string, number]> = {
  not_found: ["not_found", 404], not_in_scope: ["forbidden", 403], too_many: ["too_many_tickets", 429], invalid_status: ["validation", 422],
};
export function mapSupportError(error: { code?: string; message?: string }): [string, number] {
  const msg = error.message ?? "";
  for (const [k, v] of Object.entries(DB_ERRORS)) if (msg.includes(k)) return v;
  return ["server_error", 500];
}
