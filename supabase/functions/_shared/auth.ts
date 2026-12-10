// Authenticates a browser call to an Edge Function. The token is verified by Supabase Auth, and the role
// comes from the database (authoritative), not from claims the client could replay.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

/**
 * `mfaOk`: the session meets the MFA rule. System admins always need a TOTP-verified (aal2) session. For everyone
 * else MFA is optional, but once they have enrolled an authenticator the session must be verified with it.
 */
export type Caller = { userId: string; role: string | null; aal: string | null; mfaOk: boolean };

export async function authenticate(req: Request, admin: SupabaseClient): Promise<Caller | null> {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return null;

  let aal: string | null = null;
  try {
    const part = token.split(".")[1] ?? "";
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
    aal = (JSON.parse(atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, "="))) as { aal?: string }).aal ?? null;
  } catch {
    aal = null;
  }
  const { data: roleRow } = await admin.from("user_roles").select("role").eq("user_id", data.user.id).maybeSingle();
  const role = roleRow?.role ?? null;
  const enrolled = (data.user.factors ?? []).some((f) => f.status === "verified");
  const mfaOk = aal === "aal2" || (role !== "system_admin" && !enrolled);
  return { userId: data.user.id, role, aal, mfaOk };
}
