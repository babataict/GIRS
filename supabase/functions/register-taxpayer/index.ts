// POST /functions/v1/register-taxpayer [FR-REG-01..08, PR-03, PR-04, PR-08, UC-01]
// Validates, verifies identity (mock), rejects duplicates via blind indexes, encrypts PII,
// creates the account and TIN, records consents against the current privacy notice, and issues
// an OTP. Request bodies carry PII and passwords and are never logged.
import { createClient } from "npm:@supabase/supabase-js@2";
import { createPiiCrypto, hintFor, loadKeyRing, type PiiCrypto } from "../_shared/crypto.ts";
import { httpContext } from "../_shared/http.ts";
import { identityProviderFromEnv } from "../_shared/identity.ts";
import { generateCode, hashCode, OTP_TTL_MINUTES, otpIsMocked } from "../_shared/otp.ts";
import { validateRegistration } from "../_shared/registration.ts";
import { generateTin } from "../_shared/tin.ts";

const get = (n: string) => Deno.env.get(n);
const url = get("SUPABASE_URL");
const serviceKey = get("SUPABASE_SERVICE_ROLE_KEY");
const otpSecret = get("OTP_SECRET");
const identity = identityProviderFromEnv(get);
const mocked = otpIsMocked(get);

let pii: PiiCrypto | null = null;
try { pii = createPiiCrypto(loadKeyRing(get)); } catch { pii = null; }

// Delivery must be mocked until a real SMS sender exists, so anything else fails closed.
const configured = Boolean(url && serviceKey && otpSecret && identity && pii && mocked && get("ALLOWED_ORIGINS"));
const admin = configured ? createClient(url!, serviceKey!, { auth: { persistSession: false, autoRefreshToken: false } }) : null;

Deno.serve(async (req) => {
  const { reply, cors, originRejected } = httpContext(req, get("ALLOWED_ORIGINS"));
  if (!configured) return reply({ error: "not_configured" }, 503);
  if (originRejected) return reply({ error: "forbidden" }, 403);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return reply({ error: "method_not_allowed" }, 405);

  const parsed = validateRegistration(await req.json().catch(() => null));
  if (!parsed.ok) return reply({ error: "validation", fields: parsed.fields }, 422);
  const v = parsed.value;

  try {
    // Privacy notice and consents (PR-08)
    const [{ data: notice }, { data: purposes }] = await Promise.all([
      admin!.from("privacy_notice_versions").select("version").eq("is_current", true).single(),
      admin!.from("consent_purposes").select("key, required"),
    ]);
    if (notice?.version !== v.noticeVersion) return reply({ error: "notice_outdated", currentVersion: notice?.version }, 409);
    const known = new Set((purposes ?? []).map((p) => p.key));
    if (Object.keys(v.consents).some((k) => !known.has(k))) return reply({ error: "validation", fields: { consents: "Unknown consent choice" } }, 422);
    if ((purposes ?? []).some((p) => p.required && v.consents[p.key] !== true)) {
      return reply({ error: "validation", fields: { consents: "Required consents must be accepted" } }, 422);
    }

    // Identity (mock provider)
    const idResult =
      v.kind === "individual"
        ? await identity!.verifyIndividual({ nin: v.nin, ...(v.bvn ? { bvn: v.bvn } : {}), dob: v.dob!, firstName: v.firstName!, lastName: v.lastName! })
        : await identity!.verifyBusiness({ cac: v.cac!, officerNin: v.nin, businessName: v.businessName! });
    if (!idResult.verified) return reply({ error: "identity_verification_failed" }, 422);

    // Duplicates, through blind indexes only. A business's principal officer may also hold an
    // individual TIN, so a business is de-duplicated on its CAC number rather than the officer's NIN.
    const bidx = {
      nin: v.kind === "individual" ? await pii!.blindIndex("nin", v.nin) : null,
      bvn: v.bvn ? await pii!.blindIndex("bvn", v.bvn) : null,
      phone: await pii!.blindIndex("phone", v.phone),
      email: await pii!.blindIndex("email", v.email),
      rc: v.cac ? await pii!.blindIndex("rc", v.cac) : null,
    };
    const clauses = Object.entries(bidx).filter(([, h]) => h).map(([f, h]) => `${f}_bidx.eq.${h}`);
    const { data: existing } = await admin!.from("taxpayers").select("id").or(clauses.join(",")).limit(1);
    if (existing?.length) return reply({ error: "already_registered" }, 409);

    // Encrypt (Rule 3)
    const enc = async (f: "nin" | "bvn" | "phone" | "email" | "rc" | "address" | "dob", value: string) =>
      ({ [`${f}_enc`]: await pii!.encrypt(f, value), [`${f}_hint`]: hintFor(f, value) });
    const address = v.town ? `${v.address}, ${v.town}` : v.address;
    const row: Record<string, unknown> = {
      taxpayer_type: v.kind,
      lga: v.lga,
      display_name: v.kind === "individual" ? `${v.firstName} ${v.lastName}` : v.businessName,
      business_name: v.kind === "business" ? v.businessName : null,
      ...(await enc("nin", v.nin)), nin_bidx: bidx.nin,
      ...(await enc("phone", v.phone)), phone_bidx: bidx.phone,
      ...(await enc("email", v.email)), email_bidx: bidx.email,
      ...(await enc("address", address)),
      ...(v.dob ? await enc("dob", v.dob) : {}),
      ...(v.bvn ? { ...(await enc("bvn", v.bvn)), bvn_bidx: bidx.bvn } : {}),
      ...(v.cac ? { ...(await enc("rc", v.cac)), rc_bidx: bidx.rc } : {}),
    };

    // Account (unconfirmed until the OTP is verified)
    const created = await admin!.auth.admin.createUser({
      email: v.email,
      password: v.password,
      email_confirm: false,
      user_metadata: { full_name: row["display_name"] },
    });
    if (created.error || !created.data.user) {
      const msg = created.error?.message?.toLowerCase() ?? "";
      if (msg.includes("already") || msg.includes("registered")) return reply({ error: "already_registered" }, 409);
      if (msg.includes("password")) return reply({ error: "validation", fields: { password: "Password is too weak" } }, 422);
      return reply({ error: "server_error" }, 500);
    }
    const userId = created.data.user.id;

    const code = generateCode();
    const codeHash = await hashCode(otpSecret!, userId, code);
    const expires = new Date(Date.now() + OTP_TTL_MINUTES * 60_000).toISOString();
    const consents = Object.entries(v.consents).map(([purpose, granted]) => ({ purpose, granted }));

    let failure: { message: string } | null = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      const { error } = await admin!.rpc("register_taxpayer", {
        p_user_id: userId,
        p_taxpayer: { ...row, tin: generateTin(new Date().getUTCFullYear()) },
        p_consents: consents,
        p_notice_version: v.noticeVersion,
        p_otp_hash: codeHash,
        p_otp_expires: expires,
      });
      if (!error) { failure = null; break; }
      failure = error;
      if (!error.message.includes("taxpayers_tin_key")) break; // only a TIN collision is worth retrying
    }
    if (failure) {
      await admin!.auth.admin.deleteUser(userId); // leave nothing half-registered
      if (failure.message.includes("notice_outdated")) return reply({ error: "notice_outdated" }, 409);
      if (failure.message.includes("duplicate key")) return reply({ error: "already_registered" }, 409);
      return reply({ error: "server_error" }, 500);
    }

    return reply({
      ok: true,
      otp: { sentTo: row["phone_hint"], expiresInMinutes: OTP_TTL_MINUTES },
      ...(mocked ? { devCode: code } : {}), // mock delivery only
    });
  } catch {
    return reply({ error: "server_error" }, 500);
  }
});
