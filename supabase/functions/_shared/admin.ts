// Administration rules [FR-ADM-01..04]. Pure and dependency-free so Vitest can test it.
export const STAFF_ROLES = ["tax_officer", "dpo", "system_admin"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];
export const LGAS = ["Akko", "Balanga", "Billiri", "Dukku", "Funakaye", "Gombe", "Kaltungo", "Kwami", "Nafada", "Shongom", "Yamaltu/Deba"] as const;
export const SECURITY_KEYS = ["staff_idle_minutes", "taxpayer_idle_minutes"] as const;
/** Roles that work within LGAs; the others are organisation-wide. */
export const LGA_ROLES: readonly StaffRole[] = ["tax_officer"];

type Result<T> = { ok: true; value: T } | { ok: false; fields: Record<string, string> };
const isRole = (v: unknown): v is StaffRole => typeof v === "string" && (STAFF_ROLES as readonly string[]).includes(v);

function lgasFor(role: StaffRole, raw: unknown, f: Record<string, string>): string[] {
  const list = Array.isArray(raw) ? [...new Set(raw)] : [];
  if (!Array.isArray(raw) && raw !== undefined) f["lgas"] = "Invalid LGAs";
  if (list.some((l) => !(LGAS as readonly string[]).includes(l as string))) f["lgas"] = "Unknown LGA";
  if (LGA_ROLES.includes(role) && list.length === 0) f["lgas"] = "Assign at least one LGA";
  return LGA_ROLES.includes(role) ? (list as string[]) : [];
}

export type CreateStaff = { fullName: string; email: string; role: StaffRole; lgas: string[]; reason: string };
export function validateCreateStaff(raw: unknown): Result<CreateStaff> {
  const r = (raw ?? {}) as Record<string, unknown>;
  const f: Record<string, string> = {};
  const fullName = typeof r["fullName"] === "string" ? r["fullName"].trim().replace(/\s+/g, " ") : "";
  if (fullName.length < 3 || fullName.length > 100 || /[<>]/.test(fullName)) f["fullName"] = "Enter the full name";
  const email = typeof r["email"] === "string" ? r["email"].trim().toLowerCase() : "";
  if (!/^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s]{2,}$/.test(email)) f["email"] = "Enter a valid work email";
  if (!isRole(r["role"])) f["role"] = "Choose a staff role";
  const lgas = isRole(r["role"]) ? lgasFor(r["role"], r["lgas"], f) : [];
  if (Object.keys(f).length) return { ok: false, fields: f };
  return { ok: true, value: { fullName, email, role: r["role"] as StaffRole, lgas, reason: typeof r["reason"] === "string" ? r["reason"].trim().slice(0, 500) : "" } };
}

export type RoleChange = { role: StaffRole; lgas: string[]; reason: string };
export function validateRoleChange(raw: unknown): Result<RoleChange> {
  const r = (raw ?? {}) as Record<string, unknown>;
  const f: Record<string, string> = {};
  if (!isRole(r["role"])) f["role"] = "Choose a staff role";
  const lgas = isRole(r["role"]) ? lgasFor(r["role"], r["lgas"], f) : [];
  const reason = typeof r["reason"] === "string" ? r["reason"].trim().slice(0, 500) : "";
  if (reason.length < 5) f["reason"] = "Say why the change is needed";
  return Object.keys(f).length ? { ok: false, fields: f } : { ok: true, value: { role: r["role"] as StaffRole, lgas, reason } };
}

export function validateSecuritySetting(raw: unknown, bounds: Record<string, [number, number]>): Result<{ key: string; value: number }> {
  const r = (raw ?? {}) as Record<string, unknown>;
  const key = r["key"];
  if (typeof key !== "string" || !(SECURITY_KEYS as readonly string[]).includes(key) || !bounds[key]) return { ok: false, fields: { key: "Unknown setting" } };
  const [min, max] = bounds[key]!;
  const v = r["value"];
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) return { ok: false, fields: { value: `Enter ${min} to ${max}` } };
  return { ok: true, value: { key, value: v } };
}

/** Banned until a second admin approves; "none" lifts the ban. Supabase refuses sign-in and token refresh while banned. */
export const BAN_FOREVER = "876000h";

const DB_ERRORS: Record<string, [string, number]> = {
  not_admin: ["forbidden", 403], self_change: ["self_change", 403], self_approval: ["self_approval", 403], not_staff: ["not_staff", 403],
  last_admin: ["last_admin", 409], invalid_state: ["invalid_state", 409], not_found: ["not_found", 404], invalid_lga: ["validation", 422],
  invalid_status: ["validation", 422], role_in_use: ["role_in_use", 409],
};
export function mapAdminError(error: { code?: string; message?: string }): [string, number] {
  const msg = error.message ?? "";
  for (const [k, v] of Object.entries(DB_ERRORS)) if (msg.includes(k)) return v;
  if (error.code === "23505") return ["request_pending", 409];
  if (error.code === "23514") return ["validation", 422];
  return ["server_error", 500];
}

/**
 * One-time temporary password for a new staff account, shown once to the admin to hand over. 16 characters from an
 * alphabet without look-alikes, always with upper case, lower case and a digit (meets the sign-in password policy).
 */
export function tempPassword(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ", lower = "abcdefghijkmnpqrstuvwxyz", digits = "23456789";
  const all = upper + lower + digits;
  for (;;) {
    const bytes = random(16);
    const pw = [...bytes].map((b) => all[b % all.length]).join("");
    if (/[A-Z]/.test(pw) && /[a-z]/.test(pw) && /\d/.test(pw)) return `${pw.slice(0, 4)}-${pw.slice(4, 8)}-${pw.slice(8, 12)}-${pw.slice(12)}`;
  }
}
