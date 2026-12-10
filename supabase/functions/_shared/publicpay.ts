// Public "pay without signing in" helpers [FR-PAY-01, PR-*]. Pure and dependency-free so Vitest can test it.
import { MAX_KOBO } from "./filing.ts";
import { TIN_PATTERN } from "./tin.ts";

export type LookupKind = "tin" | "phone" | "email" | "name";

/** Decides how a search box entry should be matched. Exact identifiers use blind indexes; anything else is a name search. */
export function classifyQuery(raw: unknown): { kind: LookupKind; value: string } | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim().replace(/\s+/g, " ");
  if (v.length < 3 || v.length > 120) return null;
  if (TIN_PATTERN.test(v.toUpperCase())) return { kind: "tin", value: v.toUpperCase() };
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return { kind: "email", value: v.toLowerCase() };
  const digits = v.replace(/[\s()+-]/g, "");
  if (/^(\+?234|0)\d{10}$|^\d{10}$/.test(digits) && /^[\d\s()+-]+$/.test(v)) return { kind: "phone", value: v };
  return { kind: "name", value: v };
}

/** "Sanee Itas" -> "S**** I***". Name search results show only this, never the full name. */
export function maskName(name: string): string {
  return name.trim().split(/\s+/).map((w) => (w.length <= 1 ? w : `${w[0]}${"*".repeat(Math.min(w.length - 1, 5))}`)).join(" ");
}

/** Escapes characters that are special in a PostgREST ilike pattern. */
export const likePattern = (v: string) => `%${v.replace(/[\\%_,()*]/g, " ").trim()}%`;

export type PayerInput = { name: string; kind: "individual" | "business"; phone: string; email: string };
type Result<T> = { ok: true; value: T } | { ok: false; fields: Record<string, string> };

export function validatePayer(r: Record<string, unknown>): Result<PayerInput> {
  const f: Record<string, string> = {};
  const s = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
  const name = s(r["name"], 120), phone = s(r["phone"], 30), email = s(r["email"], 254).toLowerCase();
  const kind = r["kind"];
  if (name.length < 2) f["name"] = "Enter your name or business name";
  if (kind !== "individual" && kind !== "business") f["kind"] = "Choose individual or business";
  const digits = phone.replace(/\D/g, "");
  const local = digits.startsWith("234") && digits.length === 13 ? `0${digits.slice(3)}` : digits;
  if (!/^0\d{10}$/.test(local)) f["phone"] = "Enter a valid 11-digit Nigerian phone number";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) f["email"] = "Enter a valid email address";
  if (Object.keys(f).length) return { ok: false, fields: f };
  return { ok: true, value: { name, kind: kind as PayerInput["kind"], phone: local, email } };
}

export function validateAmount(v: unknown): number | null {
  return typeof v === "number" && Number.isSafeInteger(v) && v > 0 && v <= MAX_KOBO ? v : null;
}

const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b as ArrayBuffer)].map((x) => x.toString(16).padStart(2, "0")).join("");

/** A random secret that only the paying browser keeps; the database stores a keyed hash of it. */
export function newClaim(random: (a: Uint8Array) => Uint8Array = (a) => crypto.getRandomValues(a)): string {
  return hex(random(new Uint8Array(24)));
}
export const isClaim = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{48}$/.test(v);

export async function claimHash(claim: string, key: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`claim:${claim}`)));
}

/** Anonymous rate-limit bucket: a salted hash of the caller address, so no address is stored. */
export async function bucketKey(action: string, address: string, salt: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}|${address}`));
  return `pp:${action}:${hex(d).slice(0, 32)}`;
}

const DB_ERRORS: Record<string, [string, number]> = {
  not_found: ["not_found", 404], invalid_state: ["invalid_state", 409], already_paid: ["already_paid", 409], nothing_to_pay: ["nothing_to_pay", 409],
  account_not_active: ["account_not_active", 409], inactive_item: ["inactive_item", 409], invalid_amount: ["invalid_amount", 422],
  amount_out_of_range: ["amount_out_of_range", 422], payer_required: ["validation", 422],
};
export function mapPublicPayError(error: { code?: string; message?: string }): [string, number] {
  const msg = error.message ?? "";
  for (const [k, v] of Object.entries(DB_ERRORS)) if (msg.includes(k)) return v;
  return ["server_error", 500];
}
