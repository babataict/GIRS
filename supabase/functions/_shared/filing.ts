// Return input validation and money parsing, shared by the browser and the file-return function
// [FR-FILE-01..05, Rule 7]. No dependencies, so it runs in Deno, Node and Vitest.

export const TAX_TYPE_IDS = ["paye", "da", "wht", "dl", "bpl"] as const;
export type TaxTypeId = (typeof TAX_TYPE_IDS)[number];

export const MAX_KOBO = 100_000_000_000_000; // ₦1 trillion: far above any real return, below 2^53

/** "1,500,000.50" -> 150000050 kobo. Strings only, so no floating-point rounding; null if invalid. */
export function nairaToKobo(input: string): number | null {
  const s = input.trim().replace(/,/g, "").replace(/^₦/, "");
  if (s === "") return 0;
  const m = s.match(/^(\d{1,15})(?:\.(\d{1,2}))?$/);
  if (!m) return null;
  const kobo = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0") || "0");
  return Number.isSafeInteger(kobo) && kobo <= MAX_KOBO ? kobo : null;
}

/** Amount the tax rule is applied to. Mirrors save_return() in the database, which is authoritative. */
export function liabilityBaseKobo(taxType: TaxTypeId, declaredKobo: number, reliefsKobo = 0): number {
  if (taxType === "da") return Math.max(0, declaredKobo - reliefsKobo);
  if (taxType === "paye" || taxType === "wht") return declaredKobo;
  return 0; // flat levies
}

export type ReturnInput = {
  returnId?: string;
  taxType: TaxTypeId;
  period: string;
  declaredKobo: number;
  /** Whitelisted keys only (snake_case, as stored in returns.details). */
  details: Record<string, string | number>;
  payeDocumentId?: string;
  /** Supporting documents to attach to this return (already uploaded and verified). */
  documentIds?: string[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

const isControl = (s: string) => Array.from(s).some((c) => c.charCodeAt(0) < 32 && c !== "\n");

export function validateReturn(raw: unknown): { ok: true; value: ReturnInput } | { ok: false; fields: Record<string, string> } {
  const fields: Record<string, string> = {};
  const r = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const d = (typeof r["details"] === "object" && r["details"] !== null ? r["details"] : {}) as Record<string, unknown>;

  const taxType = r["taxType"];
  if (!(TAX_TYPE_IDS as readonly string[]).includes(taxType as string)) fields["taxType"] = "Choose a tax type";
  const period = typeof r["period"] === "string" ? r["period"].trim() : "";
  if (!/^[A-Za-z0-9 \-/]{1,40}$/.test(period)) fields["period"] = "Enter the period, e.g. 2026 or October 2026";
  const declared = r["declaredKobo"];
  if (typeof declared !== "number" || !Number.isSafeInteger(declared) || declared < 0 || declared > MAX_KOBO) {
    fields["declaredKobo"] = "Enter a valid amount";
  }
  if (r["returnId"] !== undefined && !isUuid(r["returnId"])) fields["returnId"] = "Invalid return";
  if (r["payeDocumentId"] !== undefined && !isUuid(r["payeDocumentId"])) fields["payeDocumentId"] = "Invalid schedule";
  const ids = r["documentIds"];
  if (ids !== undefined && (!Array.isArray(ids) || ids.length > 10 || ids.some((x) => !isUuid(x)))) fields["documentIds"] = "Invalid documents";

  const details: Record<string, string | number> = {};
  const kobo = (key: string, label: string) => {
    const v = d[key];
    if (v === undefined) return;
    if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0 || v > MAX_KOBO) fields[key] = `Enter a valid ${label}`;
    else details[key] = v;
  };
  const str = (key: string, max: number, label: string, pattern?: RegExp) => {
    const v = d[key];
    if (v === undefined || v === "") return;
    if (typeof v !== "string" || v.trim().length > max || isControl(v) || (pattern && !pattern.test(v.trim()))) fields[key] = `Check the ${label}`;
    else details[key] = v.trim();
  };

  if (taxType === "da") kobo("reliefs_kobo", "reliefs amount");
  if (taxType === "paye") {
    const v = d["employee_count"];
    if (v !== undefined) {
      if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > 100_000) fields["employee_count"] = "Enter a valid number of employees";
      else details["employee_count"] = v;
    }
  }
  if (taxType === "wht") str("beneficiary_tin", 30, "beneficiary TIN", /^[A-Za-z0-9-]{3,30}$/);
  if (taxType === "bpl") {
    str("premises_address", 200, "premises address");
    str("business_category", 80, "business category");
  }
  str("notes", 500, "notes");

  if (Object.keys(fields).length) return { ok: false, fields };
  return {
    ok: true,
    value: {
      ...(r["returnId"] !== undefined ? { returnId: r["returnId"] as string } : {}),
      taxType: taxType as TaxTypeId,
      period,
      declaredKobo: declared as number,
      details,
      ...(r["payeDocumentId"] !== undefined ? { payeDocumentId: r["payeDocumentId"] as string } : {}),
      ...(Array.isArray(ids) && ids.length ? { documentIds: ids as string[] } : {}),
    },
  };
}
