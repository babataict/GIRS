// POST /functions/v1/verify-registration-otp [FR-REG, UC-01]
// Body: { email, code } to verify, or { email, resend: true } for a new code.
// Never reveals whether an email is registered. OTPs are HMAC-hashed, expire, and lock after 5 tries.
import { createClient } from "npm:@supabase/supabase-js@2";
import { createPiiCrypto, loadKeyRing, type PiiCrypto } from "../_shared/crypto.ts";
import { httpContext } from "../_shared/http.ts";
import { generateCode, hashCode, OTP_MAX_ATTEMPTS, OTP_RESEND_SECONDS, OTP_TTL_MINUTES, otpIsMocked, timingSafeEqual } from "../_shared/otp.ts";

const get = (n: string) => Deno.env.get(n);
const url = get("SUPABASE_URL");
const serviceKey = get("SUPABASE_SERVICE_ROLE_KEY");
const otpSecret = get("OTP_SECRET");
const mocked = otpIsMocked(get);

let pii: PiiCrypto | null = null;
try { pii = createPiiCrypto(loadKeyRing(get)); } catch { pii = null; }
const configured = Boolean(url && serviceKey && otpSecret && pii && mocked && get("ALLOWED_ORIGINS"));
const admin = configured ? createClient(url!, serviceKey!, { auth: { persistSession: false, autoRefreshToken: false } }) : null;

Deno.serve(async (req) => {
  const { reply, cors, originRejected } = httpContext(req, get("ALLOWED_ORIGINS"));
  if (!configured) return reply({ error: "not_configured" }, 503);
  if (originRejected) return reply({ error: "forbidden" }, 403);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return reply({ error: "method_not_allowed" }, 405);

  const body = (await req.json().catch(() => null)) as { email?: unknown; code?: unknown; resend?: unknown } | null;
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const resend = body?.resend === true;
  const code = typeof body?.code === "string" ? body.code.trim() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || (!resend && !/^\d{6}$/.test(code))) {
    return reply({ error: "invalid_request" }, 400);
  }

  try {
    const { data: tp } = await admin!
      .from("taxpayers")
      .select("id, user_id, tin, status, phone_hint")
      .eq("email_bidx", await pii!.blindIndex("email", email))
      .maybeSingle();
    const { data: otp } = tp?.user_id && tp.status === "pending"
      ? await admin!.from("registration_otps").select("*").eq("user_id", tp.user_id).maybeSingle()
      : { data: null };

    if (resend) {
      if (!tp || !otp) return reply({ ok: true }); // same answer for unknown and already-verified accounts
      const waited = (Date.now() - new Date(otp.last_sent_at).getTime()) / 1000;
      if (waited < OTP_RESEND_SECONDS) return reply({ error: "too_soon", retryAfterSeconds: Math.ceil(OTP_RESEND_SECONDS - waited) }, 429);
      const fresh = generateCode();
      await admin!.from("registration_otps").update({
        code_hash: await hashCode(otpSecret!, tp.user_id!, fresh),
        expires_at: new Date(Date.now() + OTP_TTL_MINUTES * 60_000).toISOString(),
        attempts: 0,
        last_sent_at: new Date().toISOString(),
      }).eq("user_id", tp.user_id!);
      return reply({ ok: true, otp: { sentTo: tp.phone_hint, expiresInMinutes: OTP_TTL_MINUTES }, ...(mocked ? { devCode: fresh } : {}) });
    }

    if (!tp || !otp) return reply({ error: "invalid_code" }, 400);
    if (new Date(otp.expires_at).getTime() < Date.now()) return reply({ error: "code_expired" }, 400);
    if (otp.attempts >= OTP_MAX_ATTEMPTS) return reply({ error: "too_many_attempts" }, 400);

    const ok = timingSafeEqual(await hashCode(otpSecret!, tp.user_id!, code), otp.code_hash);
    if (!ok) {
      const attempts = otp.attempts + 1;
      await admin!.from("registration_otps").update({ attempts }).eq("user_id", tp.user_id!);
      return reply({ error: attempts >= OTP_MAX_ATTEMPTS ? "too_many_attempts" : "invalid_code", attemptsLeft: Math.max(0, OTP_MAX_ATTEMPTS - attempts) }, 400);
    }

    const confirmed = await admin!.auth.admin.updateUserById(tp.user_id!, { email_confirm: true });
    if (confirmed.error) return reply({ error: "server_error" }, 500);
    await admin!.from("taxpayers").update({ status: "active" }).eq("id", tp.id);
    await admin!.from("registration_otps").delete().eq("user_id", tp.user_id!);
    return reply({ ok: true, tin: tp.tin });
  } catch {
    return reply({ error: "server_error" }, 500);
  }
});
