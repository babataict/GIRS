// Live verification of Phase 3 (registration, mock identity, OTP, TIN, consent) against the linked project.
// Usage: npm run verify:phase3   (reads .env.local). Synthetic data only; everything it creates is deleted.
import { randomUUID } from "node:crypto";
import { admin, anon, asUser, check, claims, finish, login, password, purgeAccessLog, url, ORIGIN } from "./lib/live.mjs";
import { createPiiCrypto, loadKeyRing } from "../supabase/functions/_shared/crypto.ts";

const pii = createPiiCrypto(loadKeyRing((n) => process.env[n]));
const call = async (fn, body) => {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(`${url}/functions/v1/${fn}`, { method: "POST", headers: { "content-type": "application/json", origin: ORIGIN, apikey: anon }, body: JSON.stringify(body) });
      return { status: res.status, body: await res.json().catch(() => ({})) };
    } catch (e) {
      if (attempt >= 4) throw e; // transient network errors only; the functions themselves are idempotent per request
      await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
  }
};
async function sweep() {
  const { data: old } = await admin.from("taxpayers").select("id").or("display_name.like.Test Person%,business_name.like.Test Ventures%");
  for (const t of old ?? []) { await admin.from("consents").delete().eq("taxpayer_id", t.id); await purgeAccessLog(t.id); await admin.from("taxpayers").delete().eq("id", t.id); }
  const { data: users } = await admin.auth.admin.listUsers({ perPage: 200 });
  for (const u of users?.users ?? []) if (/^reg-[a-z0-9]+-\d{4}@demo\.girs\.example$/.test(u.email ?? "")) await admin.auth.admin.deleteUser(u.id);
}
await sweep();
const run = randomUUID().slice(0, 6);
let seq = 0;
const unique = () => String(++seq).padStart(4, "0");
const base = () => {
  const n = unique();
  return {
    kind: "individual", firstName: "Test", lastName: `Person${run}${n}`, phone: `0800${run.replace(/\D/g, "").padEnd(3, "1").slice(0, 3)}${n}`.slice(0, 11).padEnd(11, "0"),
    email: `reg-${run}-${n}@${"demo.girs.example"}`, password: "Gombe2026Tax", nin: `99${String(Date.now()).slice(-5)}${n}`.slice(0, 11), dob: "1990-05-20",
    address: "1 Synthetic Street", town: "Test Ward", lga: "Gombe", noticeVersion: "1.0",
    consents: { identity_processing: true, privacy_notice_ack: true, reminders: true, research: false },
  };
};
const created = [];
const emailsToClean = new Set();

try {
  // 1. Happy path (individual)
  const a = base(); emailsToClean.add(a.email);
  const r1 = await call("register-taxpayer", a);
  check("registration succeeds and the mock OTP is returned", r1.status === 200 && r1.body.ok && /^\d{6}$/.test(r1.body.devCode) && /^080/.test(r1.body.otp?.sentTo ?? ""), JSON.stringify(r1.body));
  check("the response carries no PII and no TIN yet", !JSON.stringify(r1.body).includes(a.nin) && !JSON.stringify(r1.body).includes(a.email) && !r1.body.tin);

  const { data: tp } = await admin.from("taxpayers").select("*").eq("email_bidx", await pii.blindIndex("email", a.email)).single();
  created.push(tp.id);
  check("taxpayer starts pending, with encrypted PII and hints", tp.status === "pending" && /^v1\./.test(tp.nin_enc) && !JSON.stringify(tp).includes(a.nin) && tp.nin_hint.endsWith(a.nin.slice(-4)) && tp.taxpayer_type === "individual");
  check("decrypted fields match what was submitted", (await pii.decrypt("email", tp.email_enc)) === a.email && (await pii.decrypt("dob", tp.dob_enc)) === a.dob && (await pii.decrypt("address", tp.address_enc)) === "1 Synthetic Street, Test Ward");
  const { data: cons } = await admin.from("consents").select("purpose, required, granted, notice_version, given_at").eq("taxpayer_id", tp.id);
  check("every consent purpose is recorded against notice version 1.0 (PR-08)", cons.length === 6 && cons.every((c) => c.notice_version === "1.0") && cons.find((c) => c.purpose === "reminders").granted && !cons.find((c) => c.purpose === "marketing").granted && cons.find((c) => c.purpose === "identity_processing").required);
  check("ungranted consents have no given_at", cons.filter((c) => !c.granted).every((c) => c.given_at === null));
  const { data: otpRow } = await admin.from("registration_otps").select("code_hash").eq("user_id", tp.user_id).single();
  check("the OTP is stored only as an HMAC", otpRow.code_hash !== r1.body.devCode && /^[0-9a-f]{64}$/.test(otpRow.code_hash));
  check("cannot sign in before the OTP is verified", (await login(a.email, a.password)).status === 401);

  // 2. OTP verification
  const wrong = await call("verify-registration-otp", { email: a.email, code: r1.body.devCode === "000000" ? "111111" : "000000" });
  check("a wrong code is rejected with attempts left", wrong.status === 400 && wrong.body.error === "invalid_code" && wrong.body.attemptsLeft === 4, JSON.stringify(wrong.body));
  const early = await call("verify-registration-otp", { email: a.email, resend: true });
  check("resend is rate-limited (429)", early.status === 429 && early.body.retryAfterSeconds > 0, JSON.stringify(early.body));
  const ok = await call("verify-registration-otp", { email: a.email, code: r1.body.devCode });
  check("the right code verifies and releases a TIN in the GM-YYYY-NNNN-NNNN format", ok.status === 200 && /^GM-\d{4}-\d{4}-\d{4}$/.test(ok.body.tin) && ok.body.tin === tp.tin, JSON.stringify(ok.body));
  check("the code cannot be used twice", (await call("verify-registration-otp", { email: a.email, code: r1.body.devCode })).status === 400);
  const signin = await login(a.email, a.password);
  check("after verification the taxpayer can sign in as a taxpayer", signin.status === 200 && claims(signin.body.session.access_token).app_role === "taxpayer");
  const mine = await asUser(signin.body.session);
  const myRows = await mine.from("taxpayers").select("tin, status, nin_hint");
  const myConsents = await mine.from("consents").select("purpose, granted");
  check("the new taxpayer is active and reads only their own record and consents", myRows.data?.length === 1 && myRows.data[0].status === "active" && myConsents.data?.length === 6);

  // 3. Duplicates and rejections
  const dupEmail = await call("register-taxpayer", { ...base(), email: a.email });
  check("a repeated email is rejected (409)", dupEmail.status === 409 && dupEmail.body.error === "already_registered", JSON.stringify(dupEmail.body));
  const dupNin = await call("register-taxpayer", { ...base(), nin: a.nin });
  check("a repeated NIN is rejected through the blind index (409)", dupNin.status === 409);
  const dupPhone = await call("register-taxpayer", { ...base(), phone: a.phone });
  check("a repeated phone number is rejected (409)", dupPhone.status === 409);

  const failId = base(); failId.nin = failId.nin.slice(0, 7) + "0000"; emailsToClean.add(failId.email);
  const rId = await call("register-taxpayer", failId);
  check("a failed identity check is rejected and leaves nothing behind (UC-01 failure path)", rId.status === 422 && rId.body.error === "identity_verification_failed" && (await admin.from("taxpayers").select("id").eq("email_bidx", await pii.blindIndex("email", failId.email))).data.length === 0);
  const mismatch = base(); mismatch.nin = mismatch.nin.slice(0, 7) + "9999";
  check("a mismatching identity is rejected", (await call("register-taxpayer", mismatch)).body.error === "identity_verification_failed");

  const young = base(); const y = new Date().getUTCFullYear() - 17; young.dob = `${y}-01-01`;
  const rY = await call("register-taxpayer", young);
  check("under-18 registration is blocked server-side (FR-REG)", rY.status === 422 && !!rY.body.fields?.dob, JSON.stringify(rY.body));
  const noConsent = base(); noConsent.consents = { identity_processing: true, privacy_notice_ack: false };
  const rC = await call("register-taxpayer", noConsent);
  check("required consents must be accepted", rC.status === 422 && !!rC.body.fields?.consents);
  check("unknown consent purposes are rejected", (await call("register-taxpayer", { ...base(), consents: { identity_processing: true, privacy_notice_ack: true, spy: true } })).status === 422);
  const weak = base(); weak.password = "short";
  check("weak passwords are rejected", (await call("register-taxpayer", weak)).body.fields?.password !== undefined);
  check("an invalid LGA is rejected", !!(await call("register-taxpayer", { ...base(), lga: "Atlantis" })).body.fields?.lga);
  const stale = await call("register-taxpayer", { ...base(), noticeVersion: "0.9" });
  check("a stale privacy notice version is rejected (409)", stale.status === 409 && stale.body.error === "notice_outdated");
  check("no stray accounts were created by the rejected attempts", (await admin.from("taxpayers").select("id").like("display_name", `Test Person${run}%`)).data.length === 1);

  // 4. OTP lockout after 5 wrong codes
  const b = base(); emailsToClean.add(b.email);
  const rB = await call("register-taxpayer", b);
  let last; for (let i = 0; i < 5; i++) last = await call("verify-registration-otp", { email: b.email, code: "000000" === rB.body.devCode ? "111111" : "000000" });
  check("5 wrong codes lock the OTP; the right code is then refused", last.body.error === "too_many_attempts" && (await call("verify-registration-otp", { email: b.email, code: rB.body.devCode })).body.error === "too_many_attempts");
  const unknown = await call("verify-registration-otp", { email: `nobody-${run}@demo.girs.example`, resend: true });
  check("resend for an unknown email looks the same as for a real one (no enumeration)", unknown.status === 200 && unknown.body.ok === true && !unknown.body.devCode);
  const { data: tpB } = await admin.from("taxpayers").select("id").eq("email_bidx", await pii.blindIndex("email", b.email)).single(); created.push(tpB.id);

  // 5. Business registration
  const biz = { ...base(), kind: "business", businessName: `Test Ventures ${run} Ltd`, cac: `RC-${String(Date.now()).slice(-7)}` };
  delete biz.firstName; delete biz.lastName; delete biz.dob; emailsToClean.add(biz.email);
  const rBiz = await call("register-taxpayer", biz);
  check("a business registers with its CAC number and officer NIN", rBiz.status === 200, JSON.stringify(rBiz.body));
  const { data: tpBiz } = await admin.from("taxpayers").select("*").eq("email_bidx", await pii.blindIndex("email", biz.email)).single(); created.push(tpBiz.id);
  check("the business has an encrypted RC number and no individual NIN index", tpBiz.taxpayer_type === "business" && /^v1\./.test(tpBiz.rc_enc) && tpBiz.nin_bidx === null && tpBiz.business_name.startsWith("Test Ventures"));
  await call("verify-registration-otp", { email: biz.email, code: rBiz.body.devCode });
  const bizSignin = await login(biz.email, biz.password);
  const bizClaims = claims(bizSignin.body.session.access_token);
  const { data: link } = await admin.from("business_agents").select("agent_user_id").eq("business_taxpayer_id", tpBiz.id).single();
  check("the business account is a business_agent linked to the business record", bizClaims.app_role === "business_agent" && link.agent_user_id === bizClaims.sub);
  const bizSees = await (await asUser(bizSignin.body.session)).from("taxpayers_masked").select("tin");
  check("the business agent sees the business record", bizSees.data?.length === 1);
  const dupRc = await call("register-taxpayer", { ...base(), kind: "business", businessName: "Other Ltd", cac: biz.cac });
  check("a repeated CAC number is rejected (409)", dupRc.status === 409);

  // 6. Public data needed by the form, and CORS
  const anonClient = (await import("./lib/live.mjs")).anonClient();
  const catalog = await anonClient.from("data_catalog").select("column_name, description").eq("column_name", "nin_enc");
  check("the data catalog is readable before sign-in for the form's 'why we need this' text", /purpose=/.test(catalog.data?.[0]?.description ?? ""));
  const notice = await anonClient.from("privacy_notice_versions").select("version").eq("is_current", true);
  check("the current privacy notice version is public", notice.data?.length === 1 && notice.data[0].version === "1.0");
  let cross;
  for (let i = 1; i <= 4 && !cross; i++) {
    cross = await fetch(`${url}/functions/v1/register-taxpayer`, { method: "POST", headers: { "content-type": "application/json", origin: "https://evil.example", apikey: anon }, body: "{}" }).catch(() => null);
  }
  check("cross-origin calls are refused (403)", cross?.status === 403);
} finally {
  await sweep();
}
check("test records are cleaned up", (await admin.from("taxpayers").select("id").like("display_name", `Test Person${run}%`)).data.length === 0);
finish();
