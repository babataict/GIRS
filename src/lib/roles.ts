export const APP_ROLES = [
  "taxpayer",
  "business_agent",
  "tax_officer",
  "dpo",
  "system_admin",
] as const;
export type AppRole = (typeof APP_ROLES)[number];

export const STAFF_ROLES = ["tax_officer", "dpo", "system_admin"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const isAppRole = (v: unknown): v is AppRole =>
  typeof v === "string" && (APP_ROLES as readonly string[]).includes(v);
export const isStaffRole = (r: AppRole | null): r is StaffRole =>
  r !== null && (STAFF_ROLES as readonly string[]).includes(r);

/** Labels used by the staff portal UI (see components/staff/role.tsx). */
export const STAFF_ROLE_LABEL = {
  tax_officer: "Tax Officer",
  dpo: "Data Protection Officer",
  system_admin: "System Admin",
} as const satisfies Record<StaffRole, string>;

export type HomePath = "/portal" | "/staff" | "/staff/dpo";
export const homePathFor = (role: AppRole | null): HomePath =>
  role === "dpo" ? "/staff/dpo" : isStaffRole(role) ? "/staff" : "/portal";

/** Idle timeouts in minutes [SR-11]: 15 for staff, 30 for taxpayers, unless an administrator set others. */
export const idleMinutesFor = (role: AppRole | null, settings?: Record<string, number> | null) =>
  isStaffRole(role) ? (settings?.["staff_idle_minutes"] ?? 15) : (settings?.["taxpayer_idle_minutes"] ?? 30);

export type AccessRule = "taxpayer-portal" | "staff-portal";
export type AccessDecision =
  | { kind: "allow" }
  | { kind: "login" }
  | { kind: "mfa" }
  | { kind: "no-role" }
  | { kind: "redirect"; to: HomePath };

/**
 * Pure route-guard decision. The UI uses this for navigation only; the database (RLS) and
 * the API re-check the signed JWT, so a tampered client gains nothing.
 * MFA: system admins always need a TOTP-verified (aal2) session. For other staff it is optional, but once they have
 * enrolled an authenticator they must verify it. `mfaEnrolled` undefined is treated as enrolled (the safe default).
 */
export function decideAccess(
  rule: AccessRule,
  s: { signedIn: boolean; role: AppRole | null; aal: string | null; mfaEnrolled?: boolean | null },
): AccessDecision {
  if (!s.signedIn) return { kind: "login" };
  if (s.role === null) return { kind: "no-role" };
  if (isStaffRole(s.role)) {
    const mfaNeeded = s.role === "system_admin" || s.mfaEnrolled !== false;
    if (s.aal !== "aal2" && mfaNeeded) return { kind: "mfa" };
    return rule === "staff-portal" ? { kind: "allow" } : { kind: "redirect", to: homePathFor(s.role) };
  }
  return rule === "taxpayer-portal" ? { kind: "allow" } : { kind: "redirect", to: "/portal" };
}

/** Only same-origin absolute paths may be used as a post-login redirect (no open redirect). */
export function safeRedirect(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return undefined;
  return value;
}
