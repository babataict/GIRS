// POST /functions/v1/privacy [FR-PRIV-01, FR-PRIV-02, UC-07]
// Body: { action: "challenge", purpose: "dsr" | "export" }          sends a re-authentication code
//       { action: "submit", type, details, code }                    files a data subject request (code required)
//       { action: "consent", purpose, granted }                      gives or withdraws an optional consent
// Required consents cannot be withdrawn here. A withdrawal is effective in the same transaction.
import { authenticate } from "../_shared/auth.ts";
import { mapPrivacyError, validatePrivacyAction } from "../_shared/privacy.ts";
import { otpIsMocked } from "../_shared/otp.ts";
import { checkChallenge, issueChallenge } from "../_shared/reauth.ts";
import { createRuntime, env, handlePost, TAXPAYER_ROLES, taxpayerForUser } from "../_shared/runtime.ts";

const rt = createRuntime();

Deno.serve((req) =>
  handlePost(req, rt, async ({ admin, body, reply }) => {
    const caller = await authenticate(req, admin);
    if (!caller) return reply({ error: "unauthorized" }, 401);
    if (!TAXPAYER_ROLES.includes(caller.role ?? "")) return reply({ error: "forbidden" }, 403);
    const secret = env("OTP_SECRET");
    if (!secret || !otpIsMocked(env)) return reply({ error: "not_configured" }, 503); // fails closed until a real sender exists

    const v = validatePrivacyAction(body);
    if (!v.ok) return reply({ error: "validation", fields: v.fields }, 422);
    const a = v.value;
    const fail = (e: { code?: string; message?: string }) => { const [c, s] = mapPrivacyError(e); return reply({ error: c }, s); };

    if (a.action === "challenge") {
      const tp = await taxpayerForUser(admin, caller.userId);
      if (!tp) return reply({ error: "forbidden" }, 403);
      const c = await issueChallenge(admin, secret, caller.userId, a.purpose);
      if (!c.ok) return reply({ error: c.error }, c.error === "too_many_requests" ? 429 : 500);
      const { data } = await admin.from("taxpayers").select("phone_hint").eq("id", tp.id).single();
      // Mock delivery only: the code is echoed so the flow can be tested without an SMS provider.
      return reply({ ok: true, sentTo: data?.phone_hint ?? null, expiresInMinutes: c.ttlMinutes, devCode: c.code });
    }

    if (a.action === "submit") {
      const check = await checkChallenge(admin, secret, caller.userId, "dsr", a.code);
      if (check !== "ok") return reply({ error: check }, check === "too_many_attempts" ? 429 : 422);
      const { data, error } = await admin.rpc("dsr_submit", { p_actor: caller.userId, p_type: a.type, p_details: a.details || null });
      if (error) return fail(error);
      return reply({ ok: true, request: { reference: data?.[0]?.reference, dueAt: data?.[0]?.due_at } });
    }

    const { error } = await admin.rpc("set_consent", { p_actor: caller.userId, p_purpose: a.purpose, p_granted: a.granted });
    return error ? fail(error) : reply({ ok: true });
  }),
);
