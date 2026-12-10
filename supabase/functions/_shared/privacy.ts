// Privacy Center rules [FR-PRIV-01..07, UC-07]. Pure and dependency-free so Vitest can test it.
export const DSR_TYPES = ["access", "rectification", "erasure", "restriction", "objection", "portability"] as const;
export type DsrType = (typeof DSR_TYPES)[number];
export const isDsrType = (v: unknown): v is DsrType => typeof v === "string" && (DSR_TYPES as readonly string[]).includes(v);

export const REAUTH_PURPOSES = ["dsr", "export"] as const;
export type ReauthPurpose = (typeof REAUTH_PURPOSES)[number];
export const isReauthPurpose = (v: unknown): v is ReauthPurpose => typeof v === "string" && (REAUTH_PURPOSES as readonly string[]).includes(v);

export const CODE = /^\d{6}$/;
const PURPOSE_KEY = /^[a-z_]{2,40}$/;

export type PrivacyAction =
  | { action: "challenge"; purpose: ReauthPurpose }
  | { action: "submit"; type: DsrType; details: string; code: string }
  | { action: "consent"; purpose: string; granted: boolean };

export function validatePrivacyAction(raw: unknown): { ok: true; value: PrivacyAction } | { ok: false; fields: Record<string, string> } {
  const r = (raw ?? {}) as Record<string, unknown>;
  const fail = (fields: Record<string, string>) => ({ ok: false as const, fields });
  switch (r["action"]) {
    case "challenge":
      return isReauthPurpose(r["purpose"]) ? { ok: true, value: { action: "challenge", purpose: r["purpose"] } } : fail({ purpose: "Unknown purpose" });
    case "submit": {
      const details = typeof r["details"] === "string" ? r["details"].trim().slice(0, 2000) : "";
      if (!isDsrType(r["type"])) return fail({ type: "Choose a request type" });
      if (!CODE.test(String(r["code"] ?? ""))) return fail({ code: "Enter the 6-digit code" });
      return { ok: true, value: { action: "submit", type: r["type"], details, code: String(r["code"]) } };
    }
    case "consent":
      if (typeof r["purpose"] !== "string" || !PURPOSE_KEY.test(r["purpose"]) || typeof r["granted"] !== "boolean") return fail({ purpose: "Invalid consent" });
      return { ok: true, value: { action: "consent", purpose: r["purpose"], granted: r["granted"] } };
    default:
      return fail({ action: "Unknown action" });
  }
}

export const RECTIFIABLE = ["phone", "email", "address", "dob"] as const;
export type Rectifiable = (typeof RECTIFIABLE)[number];

/** Corrected values a DPO enters for a rectification request. Each is checked before it is encrypted. */
export function validateCorrections(raw: unknown): { ok: true; value: Partial<Record<Rectifiable, string>> } | { ok: false; fields: Record<string, string> } {
  const r = (raw ?? {}) as Record<string, unknown>;
  const out: Partial<Record<Rectifiable, string>> = {};
  const fields: Record<string, string> = {};
  for (const [k, v] of Object.entries(r)) {
    if (!(RECTIFIABLE as readonly string[]).includes(k)) { fields[k] = "This field cannot be corrected here"; continue; }
    if (typeof v !== "string" || v.trim() === "") { fields[k] = "Enter a value"; continue; }
    const s = v.trim();
    if (k === "phone" && !/^(0\d{10}|234\d{10}|\+234\d{10})$/.test(s.replace(/[\s-]/g, ""))) fields[k] = "Enter a valid Nigerian phone number";
    else if (k === "email" && !/^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s]{2,}$/.test(s)) fields[k] = "Enter a valid email address";
    else if (k === "address" && (s.length < 5 || s.length > 200)) fields[k] = "Enter an address of 5 to 200 characters";
    else if (k === "dob" && !/^\d{4}-\d{2}-\d{2}$/.test(s)) fields[k] = "Use the format YYYY-MM-DD";
    else out[k as Rectifiable] = s;
  }
  if (Object.keys(fields).length === 0 && Object.keys(out).length === 0) fields["corrections"] = "Enter at least one corrected value";
  return Object.keys(fields).length ? { ok: false, fields } : { ok: true, value: out };
}

export type DsrDecision =
  | { action: "review"; requestId: string }
  | { action: "reject"; requestId: string; note: string }
  | { action: "complete"; requestId: string; note: string; corrections?: unknown };

export function validateDsrDecision(raw: unknown, isUuid: (v: unknown) => boolean): { ok: true; value: DsrDecision } | { ok: false; fields: Record<string, string> } {
  const r = (raw ?? {}) as Record<string, unknown>;
  const note = typeof r["note"] === "string" ? r["note"].trim().slice(0, 1000) : "";
  if (!isUuid(r["requestId"])) return { ok: false, fields: { requestId: "Invalid request" } };
  const requestId = r["requestId"] as string;
  if (r["action"] === "review") return { ok: true, value: { action: "review", requestId } };
  if (r["action"] === "reject") return note.length < 5 ? { ok: false, fields: { note: "Give the reason" } } : { ok: true, value: { action: "reject", requestId, note } };
  if (r["action"] === "complete") return { ok: true, value: { action: "complete", requestId, note, corrections: r["corrections"] } };
  return { ok: false, fields: { action: "Unknown action" } };
}

const DB_ERRORS: Record<string, [string, number]> = {
  not_found: ["not_found", 404],
  required_consent: ["required_consent", 409],
  invalid_state: ["invalid_state", 409],
  not_dpo: ["forbidden", 403],
  note_required: ["validation", 422],
};
export function mapPrivacyError(error: { code?: string; message?: string }): [string, number] {
  const msg = error.message ?? "";
  for (const [k, v] of Object.entries(DB_ERRORS)) if (msg.includes(k)) return v;
  if (error.code === "23505") return ["already_exists", 409];
  return ["server_error", 500];
}

/** Flattens an export into printable lines: "Section" headings, then "key: value" (nested keys joined with dots). */
export function exportLines(data: Record<string, unknown>): string[] {
  const lines: string[] = [];
  const walk = (prefix: string, v: unknown) => {
    if (v === null || v === undefined) return void lines.push(`${prefix}: -`);
    if (Array.isArray(v)) {
      if (v.length === 0) return void lines.push(`${prefix}: none`);
      v.forEach((item, i) => walk(`${prefix}[${i + 1}]`, item));
      return;
    }
    if (typeof v === "object") {
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) walk(prefix ? `${prefix}.${k}` : k, x);
      return;
    }
    lines.push(`${prefix}: ${String(v)}`);
  };
  for (const [section, v] of Object.entries(data)) {
    lines.push(`# ${section}`);
    walk(section, v);
  }
  return lines;
}

/** Splits long lines so they fit a PDF page. */
export function wrapLine(line: string, width = 92): string[] {
  if (line.length <= width) return [line];
  const out: string[] = [];
  for (let i = 0; i < line.length; i += width) out.push((i === 0 ? "" : "    ") + line.slice(i, i + width));
  return out;
}
