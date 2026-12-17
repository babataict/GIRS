// MDA / revenue head / sub-head catalogue and invoice rules. Pure and dependency-free so Vitest can test it.
import { isUuid, MAX_KOBO } from "./filing.ts";

export const CODE = /^[A-Z0-9]{2,12}$/;
type Result<T> = { ok: true; value: T } | { ok: false; fields: Record<string, string> };
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
const code = (v: unknown) => (typeof v === "string" ? v.trim().toUpperCase() : "");
const kobo = (v: unknown) => (typeof v === "number" && Number.isSafeInteger(v) && v > 0 && v <= MAX_KOBO ? v : null);

export type CatalogueRow = Record<string, string | number | boolean | null>;

export function validateMda(r: Record<string, unknown>): Result<CatalogueRow> {
  const f: Record<string, string> = {};
  const c = code(r["code"]), name = str(r["name"], 150);
  if (!CODE.test(c)) f["code"] = "Use 2 to 12 letters or digits";
  if (name.length < 3) f["name"] = "Enter the name of the MDA";
  return Object.keys(f).length ? { ok: false, fields: f } : { ok: true, value: { code: c, name, active: r["active"] !== false } };
}

export function validateHead(r: Record<string, unknown>): Result<CatalogueRow> {
  const f: Record<string, string> = {};
  const c = code(r["code"]), name = str(r["name"], 150);
  if (!CODE.test(c)) f["code"] = "Use 2 to 12 letters or digits";
  if (name.length < 3) f["name"] = "Enter the name of the revenue head";
  if (!isUuid(r["mdaId"])) f["mdaId"] = "Choose an MDA";
  return Object.keys(f).length ? { ok: false, fields: f } : { ok: true, value: { mda_id: r["mdaId"] as string, code: c, name, active: r["active"] !== false } };
}

/** A fixed sub-head carries its amount; a variable one is entered on each invoice, within an optional range. */
export function validateSubhead(r: Record<string, unknown>): Result<CatalogueRow> {
  const f: Record<string, string> = {};
  const c = code(r["code"]), name = str(r["name"], 150);
  if (!CODE.test(c)) f["code"] = "Use 2 to 12 letters or digits";
  if (name.length < 3) f["name"] = "Enter the name of the sub-head";
  if (!isUuid(r["headId"])) f["headId"] = "Choose a revenue head";
  const type = r["amountType"];
  if (type !== "fixed" && type !== "variable") f["amountType"] = "Choose fixed or variable";
  const fixed = kobo(r["fixedKobo"]);
  const min = r["minKobo"] == null || r["minKobo"] === "" ? null : (typeof r["minKobo"] === "number" && Number.isSafeInteger(r["minKobo"]) && r["minKobo"] >= 0 ? r["minKobo"] : -1);
  const max = r["maxKobo"] == null || r["maxKobo"] === "" ? null : kobo(r["maxKobo"]);
  if (type === "fixed" && fixed === null) f["fixedKobo"] = "Enter the fixed amount";
  if (type === "variable") {
    if (min === -1) f["minKobo"] = "Enter a valid minimum";
    if (r["maxKobo"] != null && r["maxKobo"] !== "" && max === null) f["maxKobo"] = "Enter a valid maximum";
    if (typeof min === "number" && min >= 0 && max !== null && min > max) f["maxKobo"] = "The maximum must not be below the minimum";
  }
  if (Object.keys(f).length) return { ok: false, fields: f };
  return {
    ok: true,
    value: {
      head_id: r["headId"] as string, code: c, name, amount_type: type as string, active: r["active"] !== false,
      fixed_amount_kobo: type === "fixed" ? fixed : null, min_amount_kobo: type === "variable" ? (min as number | null) : null, max_amount_kobo: type === "variable" ? max : null,
    },
  };
}

export type InvoiceInput = { taxpayerId: string; subheadId: string; amountKobo: number | null; note: string; dueDate: string | null };
export function validateInvoice(r: Record<string, unknown>, today: Date = new Date()): Result<InvoiceInput> {
  const f: Record<string, string> = {};
  if (!isUuid(r["taxpayerId"])) f["taxpayerId"] = "Choose a taxpayer";
  if (!isUuid(r["subheadId"])) f["subheadId"] = "Choose what the invoice is for";
  let amount: number | null = null;
  if (r["amountKobo"] != null) { amount = kobo(r["amountKobo"]); if (amount === null) f["amountKobo"] = "Enter a valid amount"; }
  let due: string | null = null;
  if (r["dueDate"] != null && r["dueDate"] !== "") {
    due = typeof r["dueDate"] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r["dueDate"]) && !Number.isNaN(Date.parse(r["dueDate"])) ? r["dueDate"] : null;
    if (!due) f["dueDate"] = "Enter a valid date";
    else if (due < today.toISOString().slice(0, 10)) f["dueDate"] = "The due date cannot be in the past";
  }
  if (Object.keys(f).length) return { ok: false, fields: f };
  return { ok: true, value: { taxpayerId: r["taxpayerId"] as string, subheadId: r["subheadId"] as string, amountKobo: amount, note: str(r["note"], 300), dueDate: due } };
}

/** Who raised an invoice or assessment, as printed on its receipt. `lookup` is the current profile name, for records older than the saved name. */
export function issuerLabel(o: { source: string; savedName: string | null; lookup?: string | null }): string {
  if (o.source === "self") return "Self-service (online)";
  const name = (o.savedName ?? o.lookup ?? "").trim();
  return name && name !== "Deleted user" ? name : "Gombe State Internal Revenue Service";
}

export const CATALOGUE_TABLES = ["mdas", "revenue_heads", "revenue_subheads"] as const;

const DB_ERRORS: Record<string, [string, number]> = {
  not_admin: ["forbidden", 403], not_found: ["not_found", 404], inactive_item: ["inactive_item", 409], invalid_amount: ["invalid_amount", 422],
  in_use_unpaid: ["in_use_unpaid", 409], amount_out_of_range: ["amount_out_of_range", 422], account_not_active: ["account_not_active", 409], invalid_state: ["invalid_state", 409],
};
export function mapRevenueError(error: { code?: string; message?: string }): [string, number] {
  const msg = error.message ?? "";
  for (const [k, v] of Object.entries(DB_ERRORS)) if (msg.includes(k)) return v;
  if (error.code === "23505") return ["code_in_use", 409];
  if (error.code === "23503") return ["validation", 422];
  if (error.code === "23514") return ["validation", 422];
  return ["server_error", 500];
}
