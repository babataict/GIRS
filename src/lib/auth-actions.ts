import { getSupabase } from "@/lib/supabase";

export type PasswordSignInResult =
  | { ok: true }
  | { ok: false; error: "invalid_credentials" | "locked" | "not_configured" | "server_error"; retryAfterSeconds?: number };

/** Password sign-in goes through the auth-login Edge Function so failures are counted and locked [SR-10]. */
export async function signInWithPassword(email: string, password: string): Promise<PasswordSignInResult> {
  let res: Response;
  try {
    res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/auth-login`, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: import.meta.env.VITE_SUPABASE_ANON_KEY ?? "" },
      body: JSON.stringify({ email, password }),
    });
  } catch {
    return { ok: false, error: "server_error" };
  }
  const data = (await res.json().catch(() => ({}))) as {
    session?: { access_token: string; refresh_token: string };
    error?: string;
    retryAfterSeconds?: number;
  };
  if (res.ok && data.session) {
    const { error } = await getSupabase().auth.setSession(data.session);
    return error ? { ok: false, error: "server_error" } : { ok: true };
  }
  if (res.status === 423) return { ok: false, error: "locked", retryAfterSeconds: data.retryAfterSeconds ?? 900 };
  if (res.status === 503) return { ok: false, error: "not_configured" };
  if (res.status === 401) return { ok: false, error: "invalid_credentials" };
  return { ok: false, error: "server_error" };
}

export type OtpTarget = { email: string } | { phone: string };

/** One-time code sign-in for existing accounts only; it never creates accounts [FR-AUTH-04]. */
export async function sendSignInOtp(target: OtpTarget) {
  const { error } = await getSupabase().auth.signInWithOtp({ ...target, options: { shouldCreateUser: false } });
  return { ok: !error };
}

export async function verifySignInOtp(target: OtpTarget, token: string) {
  const sb = getSupabase().auth;
  const { error } =
    "email" in target
      ? await sb.verifyOtp({ email: target.email, token, type: "email" })
      : await sb.verifyOtp({ phone: target.phone, token, type: "sms" });
  return { ok: !error };
}

export async function signOut() {
  await getSupabase().auth.signOut();
}

/** Always reports success so the response cannot be used to discover registered emails. */
export async function requestPasswordReset(email: string) {
  await getSupabase().auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
}

export async function updatePassword(password: string) {
  const { error } = await getSupabase().auth.updateUser({ password });
  return { ok: !error, message: error?.message };
}

export async function getTotpStatus() {
  const { data, error } = await getSupabase().auth.mfa.listFactors();
  if (error) return { verifiedFactorId: null as string | null };
  return { verifiedFactorId: data.totp[0]?.id ?? null };
}

export async function startTotpEnrolment() {
  const mfa = getSupabase().auth.mfa;
  // Drop abandoned, never-verified factors so enrolment can be retried.
  const { data: list } = await mfa.listFactors();
  for (const f of list?.all ?? []) {
    if (f.status === "unverified") await mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await mfa.enroll({ factorType: "totp", friendlyName: "GIRS e-Tax authenticator" });
  if (error || !data) return null;
  return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
}

export async function verifyTotp(factorId: string, code: string) {
  const { error } = await getSupabase().auth.mfa.challengeAndVerify({ factorId, code });
  return { ok: !error };
}
