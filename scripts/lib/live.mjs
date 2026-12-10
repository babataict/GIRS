// Shared helpers for the live verification scripts (run with --env-file=.env.local).
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";

const env = process.env;
export const url = env.VITE_SUPABASE_URL;
export const anon = env.VITE_SUPABASE_ANON_KEY;
export const service = env.SUPABASE_SERVICE_ROLE_KEY;
export const password = env.DEMO_USER_PASSWORD;
if (!url || !anon || !service || !password) throw new Error("Set the Supabase keys and DEMO_USER_PASSWORD in .env.local");

export const FN = `${url}/functions/v1/auth-login`;
export const ORIGIN = "http://localhost:8080";
// Dropped connections are retried so a failing check means a real problem, not a network blip.
// Only thrown network errors are retried; HTTP error responses are returned as they are.
const retryFetch = async (input, init) => {
  for (let attempt = 1; ; attempt++) {
    try { return await fetch(input, init); } catch (e) {
      if (attempt >= 4) throw e;
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
};
export const clientOpts = { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: retryFetch } };
export const admin = createClient(url, service, clientOpts);
export const anonClient = () => createClient(url, anon, clientOpts);

let passed = 0, failed = 0;
export const check = (name, ok, extra = "") => { (ok ? passed++ : failed++); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  " + extra}`); };
export const finish = () => { console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0); };

export const login = async (email, pw = password) => {
  const res = await fetch(FN, { method: "POST", headers: { "content-type": "application/json", origin: ORIGIN, apikey: anon }, body: JSON.stringify({ email, password: pw }) });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
export const claims = (jwt) => JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString());
export const asUser = async (session) => { const c = anonClient(); await c.auth.setSession(session); return c; };

const base32 = (s) => { let bits = ""; for (const ch of s.replace(/=+$/, "").toUpperCase()) bits += "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(ch).toString(2).padStart(5, "0"); return Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2))); };
export const totp = (secret) => { const t = Buffer.alloc(8); t.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000))); const h = createHmac("sha1", base32(secret)).update(t).digest(); const o = h[19] & 15; return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6, "0"); };

/** Enrols a TOTP factor on a signed-in client and verifies it, upgrading the session to aal2. */
export async function upgradeToAal2(client) {
  // Factors left by an interrupted run cannot be removed from an aal1 session, so clear them with the admin API.
  const { data: s } = await client.auth.getSession();
  const userId = s.session?.user.id;
  if (userId) {
    const { data: fs } = await admin.auth.admin.mfa.listFactors({ userId });
    for (const f of fs?.factors ?? []) await admin.auth.admin.mfa.deleteFactor({ userId, id: f.id }).catch(() => {});
  }
  const enrol = await client.auth.mfa.enroll({ factorType: "totp", friendlyName: `verify-script-${Date.now()}` });
  if (!enrol.data) throw new Error(`TOTP enrolment failed: ${enrol.error?.message}`);
  const v = await client.auth.mfa.challengeAndVerify({ factorId: enrol.data.id, code: totp(enrol.data.totp.secret) });
  const d = v.data;
  return { factorId: enrol.data.id, session: d ? { access_token: d.access_token, refresh_token: d.refresh_token } : null, error: enrol.error ?? v.error };
}

/** Calls an Edge Function with retries on network errors; token is an optional user access token. */
export async function callFn(fn, body, token) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(`${url}/functions/v1/${fn}`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN, apikey: anon, ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(body),
      });
      return { status: res.status, body: await res.json().catch(() => ({})) };
    } catch (e) {
      if (attempt >= 4) throw e;
      await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
  }
}

/** Registers and verifies a synthetic taxpayer through the real Phase 3 functions (mock identity and OTP). */
export async function makeTaxpayer(tag, extra = {}) {
  const n = String(Math.floor(Math.random() * 9000) + 1000);
  const stamp = String(Date.now()).slice(-5);
  const person = {
    kind: "individual", firstName: "Test", lastName: `Filer${tag}${n}`, phone: `0801${stamp}${n}`.slice(0, 11),
    email: `fil-${tag}-${stamp}${n}@${"demo.girs.example"}`, password, nin: `98${stamp}${n}`.slice(0, 11), dob: "1985-06-15",
    address: "5 Synthetic Road", lga: "Gombe", noticeVersion: "1.0",
    consents: { identity_processing: true, privacy_notice_ack: true }, ...extra,
  };
  const reg = await callFn("register-taxpayer", person);
  if (!reg.body.ok) throw new Error(`register failed: ${JSON.stringify(reg.body)}`);
  const ver = await callFn("verify-registration-otp", { email: person.email, code: reg.body.devCode });
  if (!ver.body.ok) throw new Error(`verify failed: ${JSON.stringify(ver.body)}`);
  const sign = await login(person.email, person.password);
  const { data } = await admin.from("taxpayers").select("id").eq("tin", ver.body.tin).single();
  return { ...person, tin: ver.body.tin, taxpayerId: data.id, session: sign.body.session, token: sign.body.session.access_token, client: await asUser(sign.body.session) };
}

/** Removes everything a synthetic taxpayer created (audit rows stay: the log is append-only). */
export async function removeTaxpayer(t) {
  const { data: docs } = await admin.from("documents").select("storage_path").eq("taxpayer_id", t.taxpayerId);
  if (docs?.length) await admin.storage.from("taxpayer-documents").remove(docs.map((d) => d.storage_path));
  const { data: exp } = await admin.storage.from("data-exports").list(t.taxpayerId);
  if (exp?.length) await admin.storage.from("data-exports").remove(exp.map((o) => `${t.taxpayerId}/${o.name}`));
  await admin.from("dsr_requests").delete().eq("taxpayer_id", t.taxpayerId);
  await admin.from("payments").delete().eq("taxpayer_id", t.taxpayerId);
  await admin.from("tccs").delete().eq("taxpayer_id", t.taxpayerId);
  await admin.from("objections").delete().eq("taxpayer_id", t.taxpayerId);
  await admin.from("assessments").delete().eq("taxpayer_id", t.taxpayerId);
  await admin.from("documents").delete().eq("taxpayer_id", t.taxpayerId);
  await admin.from("returns").delete().eq("taxpayer_id", t.taxpayerId);
  await admin.from("consents").delete().eq("taxpayer_id", t.taxpayerId);
  await purgeAccessLog(t.taxpayerId);
  await admin.from("taxpayers").delete().eq("id", t.taxpayerId);
  if (t.userId) await admin.auth.admin.deleteUser(t.userId);
  else if (t.email) {
    const { data: u } = await admin.auth.admin.listUsers({ perPage: 200 });
    const hit = u?.users.find((x) => x.email === t.email);
    if (hit) await admin.auth.admin.deleteUser(hit.id);
  }
}

/** Direct database connection as the owner (needs SUPABASE_DB_PASSWORD). Null when not configured. */
export async function connectPg() {
  const dbPw = process.env.SUPABASE_DB_PASSWORD;
  if (!dbPw) return null;
  const base = readFileSync("supabase/.temp/pooler-url", "utf8").trim().replace(/\/\/([^@]+)@/, (_, u) => `//${u.split(":")[0]}:${encodeURIComponent(dbPw)}@`);
  for (let attempt = 1; ; attempt++) {
    const c = new pg.Client({ connectionString: base, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 15000 });
    try { await c.connect(); return c; } catch (e) {
      await c.end().catch(() => {});
      if (attempt >= 4) { console.log("WARN  database connection unavailable:", e.code ?? e.message); return null; }
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
}

/**
 * access_log and consent_events are append-only, so test rows can only be removed by the table owner with the guard trigger
 * switched off for one transaction. Used for synthetic test taxpayers only.
 */
export async function purgeAccessLog(taxpayerId) {
  const c = await connectPg();
  if (!c) return;
  try {
    await c.query("begin");
    await c.query("alter table public.access_log disable trigger access_log_no_update_delete");
    await c.query("delete from public.access_log where taxpayer_id = $1", [taxpayerId]);
    await c.query("alter table public.consent_events disable trigger consent_events_no_update_delete");
    await c.query("delete from public.consent_events where taxpayer_id = $1", [taxpayerId]);
    await c.query("alter table public.consent_events enable trigger consent_events_no_update_delete");
    await c.query("alter table public.access_log enable trigger access_log_no_update_delete");
    await c.query("commit");
  } catch (e) {
    await c.query("rollback").catch(() => {});
    console.log("WARN  could not purge test access_log rows:", e.message);
  } finally {
    await c.end();
  }
}

/** Removes every synthetic filer left behind by this or an earlier (interrupted) run. */
export async function sweepFilers() {
  const { data: tps } = await admin.from("taxpayers").select("id, user_id").like("display_name", "Test Filer%");
  for (const t of tps ?? []) await removeTaxpayer({ taxpayerId: t.id, email: null, userId: t.user_id });
  const { data: u } = await admin.auth.admin.listUsers({ perPage: 200 });
  for (const x of u?.users ?? []) if (/^fil-/.test(x.email ?? "")) await admin.auth.admin.deleteUser(x.id);
}
