// Validation for an administrator's edit of a taxpayer record [FR-ADM-02]. Pure and dependency-free.
import { GOMBE_LGAS } from "./registration.ts";

export type TaxpayerEdit = { displayName?: string; businessName?: string; lga?: string; status?: "active" | "restricted" | "closed"; phone?: string; email?: string };
type Result = { ok: true; value: TaxpayerEdit } | { ok: false; fields: Record<string, string> };

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");

/** Only the fields that were sent are changed. An empty business name clears it. */
export function validateTaxpayerEdit(r: Record<string, unknown>): Result {
  const f: Record<string, string> = {};
  const v: TaxpayerEdit = {};
  if (r["displayName"] !== undefined) { const n = clean(r["displayName"], 120); if (n.length < 2) f["displayName"] = "Enter the taxpayer's name"; else v.displayName = n; }
  if (r["businessName"] !== undefined) { v.businessName = clean(r["businessName"], 150); }
  if (r["lga"] !== undefined) { if (typeof r["lga"] === "string" && (GOMBE_LGAS as readonly string[]).includes(r["lga"])) v.lga = r["lga"]; else f["lga"] = "Choose a local government area"; }
  if (r["status"] !== undefined) { if (r["status"] === "active" || r["status"] === "restricted" || r["status"] === "closed") v.status = r["status"]; else f["status"] = "Choose a status"; }
  if (r["phone"] !== undefined && r["phone"] !== "") {
    const d = clean(r["phone"], 30).replace(/\D/g, "");
    const local = d.startsWith("234") && d.length === 13 ? `0${d.slice(3)}` : d;
    if (/^0\d{10}$/.test(local)) v.phone = local; else f["phone"] = "Enter a valid 11-digit Nigerian phone number";
  }
  if (r["email"] !== undefined && r["email"] !== "") {
    const e = clean(r["email"], 254).toLowerCase();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) v.email = e; else f["email"] = "Enter a valid email address";
  }
  if (Object.keys(f).length) return { ok: false, fields: f };
  if (Object.keys(v).length === 0) return { ok: false, fields: { form: "Change at least one field" } };
  return { ok: true, value: v };
}
