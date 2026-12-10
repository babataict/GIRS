// Re-authentication codes for sensitive actions [FR-PRIV-02]. Only an HMAC of the code is stored.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { generateCode, hashCode, OTP_MAX_ATTEMPTS, OTP_RESEND_SECONDS, OTP_TTL_MINUTES, timingSafeEqual } from "./otp.ts";
import type { ReauthPurpose } from "./privacy.ts";

export async function issueChallenge(admin: SupabaseClient, secret: string, userId: string, purpose: ReauthPurpose) {
  const { data: prev } = await admin.from("reauth_otps").select("last_sent_at").eq("user_id", userId).eq("purpose", purpose).maybeSingle();
  if (prev && Date.now() - Date.parse(prev.last_sent_at) < OTP_RESEND_SECONDS * 1000) return { ok: false as const, error: "too_many_requests" };
  const code = generateCode();
  const { error } = await admin.from("reauth_otps").upsert({
    user_id: userId, purpose, code_hash: await hashCode(secret, userId, code),
    expires_at: new Date(Date.now() + OTP_TTL_MINUTES * 60_000).toISOString(), attempts: 0, last_sent_at: new Date().toISOString(),
  });
  if (error) return { ok: false as const, error: "server_error" };
  return { ok: true as const, code, ttlMinutes: OTP_TTL_MINUTES };
}

/** One use only: a correct code is consumed, a wrong one counts against the attempt limit. */
export async function checkChallenge(admin: SupabaseClient, secret: string, userId: string, purpose: ReauthPurpose, code: string) {
  const { data: row } = await admin.from("reauth_otps").select("code_hash, expires_at, attempts").eq("user_id", userId).eq("purpose", purpose).maybeSingle();
  if (!row) return "code_invalid" as const;
  if (Date.parse(row.expires_at) < Date.now()) return "code_expired" as const;
  if (row.attempts >= OTP_MAX_ATTEMPTS) return "too_many_attempts" as const;
  if (!timingSafeEqual(row.code_hash, await hashCode(secret, userId, code))) {
    await admin.from("reauth_otps").update({ attempts: row.attempts + 1 }).eq("user_id", userId).eq("purpose", purpose);
    return "code_invalid" as const;
  }
  await admin.from("reauth_otps").delete().eq("user_id", userId).eq("purpose", purpose);
  return "ok" as const;
}
