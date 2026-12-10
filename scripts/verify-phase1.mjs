// Live smoke test of Phase 1 against the linked Supabase project (uses synthetic demo users).
// Usage: npm run verify:phase1   (reads .env.local). Creates and deletes one temporary user.
import { randomUUID } from "node:crypto";
import { admin, anonClient, asUser, check, claims, finish, login as loginAs, password as pw, totp } from "./lib/live.mjs";

const login = (email, password = pw) => loginAs(email, password);

// 1. Roles and claims in the token [FR-AUTH-02]
const expected = { "taxpayer@": ["taxpayer", []], "officer@": ["tax_officer", ["Gombe"]], "dpo@": ["dpo", []], "admin@": ["system_admin", []] };
const sessions = {};
for (const [prefix, [role, lgas]] of Object.entries(expected)) {
  const r = await login(`${prefix}demo.girs.example`, pw);
  const c = r.body.session ? claims(r.body.session.access_token) : {};
  sessions[prefix] = r.body.session;
  check(`${prefix}* signs in and token carries app_role=${role}`, r.status === 200 && c.app_role === role && JSON.stringify(c.lga_ids) === JSON.stringify(lgas) && c.aal === "aal1", JSON.stringify({ s: r.status, c: { r: c.app_role, l: c.lga_ids, a: c.aal } }));
}

// 2. RLS: a taxpayer sees only their own rows [SR-06]
const tp = await asUser(sessions["taxpayer@"]);
const prof = await tp.from("profiles").select("id");
const roles = await tp.from("user_roles").select("role");
check("taxpayer reads exactly one profile and one role row", prof.data?.length === 1 && roles.data?.length === 1, JSON.stringify({ p: prof.data?.length, r: roles.data?.length, e: prof.error?.message }));
const officerId = claims(sessions["officer@"].access_token).sub;
const other = await tp.from("profiles").select("id").eq("id", officerId);
check("taxpayer cannot read another user's profile", !other.error && other.data.length === 0);
const escalate = await tp.from("user_roles").update({ role: "system_admin" }).eq("user_id", claims(sessions["taxpayer@"].access_token).sub);
check("taxpayer cannot change their own role", !!escalate.error, "update was allowed");
const status = await tp.from("profiles").update({ status: "active" }).eq("id", claims(sessions["taxpayer@"].access_token).sub);
check("taxpayer cannot change their own account status", !!status.error, "update was allowed");
const attemptsRead = await tp.from("auth_attempts").select("*");
check("taxpayer cannot read lockout counters", !!attemptsRead.error || attemptsRead.data.length === 0);
const anonRead = await anonClient().from("profiles").select("id");
check("anonymous visitors cannot read profiles", !!anonRead.error || anonRead.data.length === 0);

// 3. Staff MFA: enrol TOTP, verify, token becomes aal2 [SR-05]
const off = await asUser(sessions["officer@"]);
const { data: facs } = await off.auth.mfa.listFactors();
for (const f of facs?.all ?? []) await off.auth.mfa.unenroll({ factorId: f.id }).catch(() => {});
const enrol = await off.auth.mfa.enroll({ factorType: "totp", friendlyName: "verify-script" });
check("officer can enrol a TOTP factor", !!enrol.data?.totp?.secret, enrol.error?.message);
if (enrol.data) {
  const v = await off.auth.mfa.challengeAndVerify({ factorId: enrol.data.id, code: totp(enrol.data.totp.secret) });
  const aal2 = v.data?.access_token ? claims(v.data.access_token) : {};
  check("after the TOTP code the token is aal2 and keeps app_role", aal2.aal === "aal2" && aal2.app_role === "tax_officer", JSON.stringify({ aal: aal2.aal, role: aal2.app_role, e: v.error?.message }));
  const bad = await off.auth.mfa.challengeAndVerify({ factorId: enrol.data.id, code: "000000" });
  check("a wrong TOTP code is rejected", !!bad.error);
  await off.auth.mfa.unenroll({ factorId: enrol.data.id }); // leave demo officer un-enrolled for the manual UI test
}

// 4. Lockout and suspended accounts on a throwaway user [SR-10]
const email = `tmp-${randomUUID().slice(0, 8)}@demo.girs.example`;
const tmp = await admin.auth.admin.createUser({ email, password: pw, email_confirm: true });
const tmpId = tmp.data.user.id;
try {
  check("temporary user signs in before lockout", (await login(email, pw)).status === 200);
  const codes = [];
  for (let i = 0; i < 5; i++) codes.push((await login(email, "Wrong-Pass-123")).status);
  check("4 wrong passwords give 401, the 5th locks (423)", codes.slice(0, 4).every((c) => c === 401) && codes[4] === 423, JSON.stringify(codes));
  const locked = await login(email, pw);
  check("the correct password is refused while locked", locked.status === 423 && locked.body.retryAfterSeconds > 800, JSON.stringify(locked));
  const ghost = await login(`ghost-${randomUUID().slice(0, 8)}@demo.girs.example`, "Whatever-123");
  check("unknown emails look the same as wrong passwords", ghost.status === 401 && ghost.body.error === "invalid_credentials");
  const rows = await admin.from("auth_attempts").select("identifier_hash");
  check("lockout table stores hashes, not email addresses", rows.data.length > 0 && rows.data.every((r) => /^[0-9a-f]{64}$/.test(r.identifier_hash)));

  await admin.from("auth_attempts").delete().neq("identifier_hash", "");
  await admin.from("profiles").update({ status: "suspended" }).eq("id", tmpId);
  const susp = await login(email, pw);
  check("a suspended account cannot obtain a session", susp.status !== 200 && !susp.body.session, JSON.stringify(susp));
} finally {
  await admin.auth.admin.deleteUser(tmpId);
  await admin.from("auth_attempts").delete().neq("identifier_hash", "");
}
check("temporary user and its profile are cleaned up", (await admin.from("profiles").select("id").eq("id", tmpId)).data.length === 0);

finish();
