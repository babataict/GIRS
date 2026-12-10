// Live verification of Phase 2 against the linked Supabase project: PII is ciphertext at rest,
// RLS per role, money constraints, and the tamper-evident audit chain. Synthetic data only.
// Usage: npm run verify:phase2   (reads .env.local; SUPABASE_DB_PASSWORD enables the dump/tamper checks)
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { createPiiCrypto, hintFor, loadKeyRing } from "../supabase/functions/_shared/crypto.ts";
import { admin, anonClient, asUser, check, claims, finish, login, upgradeToAal2 } from "./lib/live.mjs";

const pii = createPiiCrypto(loadKeyRing((n) => process.env[n]));
const DOMAIN = "demo.girs.example";
const sessionFor = async (prefix) => {
  const r = await login(`${prefix}@${DOMAIN}`);
  if (!r.body.session) throw new Error(`cannot sign in ${prefix}: ${r.status}`);
  return r.body.session;
};
const denied = (r) => !!r.error;
const none = (r) => !r.error && r.data.length === 0;

// ---- synthetic people (fake identifiers, never real data) ----
const PEOPLE = {
  A: { tin: "GM-TEST-0001", name: "Test Taxpayer A", lga: "Gombe", nin: "99900011122", bvn: "99900033344", phone: "08000000001", email: "test.a@example.test", address: "1 Synthetic Street, Gombe", dob: "01/01/1990" },
  B: { tin: "GM-TEST-0002", name: "Test Taxpayer B", lga: "Akko", nin: "99900055566", bvn: "99900077788", phone: "08000000002", email: "test.b@example.test", address: "2 Synthetic Street, Akko", dob: "02/02/1991" },
};
async function buildRow(p, userId) {
  const row = { tin: p.tin, taxpayer_type: "individual", lga: p.lga, display_name: p.name, user_id: userId };
  for (const field of ["nin", "bvn", "phone", "email", "address", "dob"]) {
    row[`${field}_enc`] = await pii.encrypt(field, p[field]);
    row[`${field}_hint`] = hintFor(field, p[field]);
    if (field !== "address" && field !== "dob") row[`${field}_bidx`] = await pii.blindIndex(field, p[field]);
  }
  return row;
}

// ---- clean slate from any earlier run ----
await admin.from("assessments").delete().like("reference", "TEST-%");
await admin.from("taxpayers").delete().like("tin", "GM-TEST-%");

const tmp = await admin.auth.admin.createUser({ email: `tmp-${randomUUID().slice(0, 8)}@${DOMAIN}`, password: process.env.DEMO_USER_PASSWORD, email_confirm: true });
const tmpEmail = tmp.data.user.email;
// Person A gets a throw-away account too: the demo taxpayer account may already own a (seeded) taxpayer record.
const tmpA = await admin.auth.admin.createUser({ email: `tmpa-${randomUUID().slice(0, 8)}@${DOMAIN}`, password: process.env.DEMO_USER_PASSWORD, email_confirm: true });
const enrolled = [];
let pgc;
try {
  const tpSession = await sessionFor(tmpA.data.user.email.split("@")[0]);
  const tpId = claims(tpSession.access_token).sub;
  const officerSession = await sessionFor("officer");
  const officerId = claims(officerSession.access_token).sub;

  const insA = await admin.from("taxpayers").insert(await buildRow(PEOPLE.A, tpId)).select("id").single();
  const insB = await admin.from("taxpayers").insert(await buildRow(PEOPLE.B, tmp.data.user.id)).select("id").single();
  check("service role can create encrypted taxpayer records", !insA.error && !insB.error, insA.error?.message ?? insB.error?.message);
  const A = insA.data.id, B = insB.data.id;

  // 1. Encryption at rest [SR-02, SR-03]
  const stored = (await admin.from("taxpayers").select("*").eq("id", A).single()).data;
  const plain = [PEOPLE.A.nin, PEOPLE.A.bvn, PEOPLE.A.phone, PEOPLE.A.email, PEOPLE.A.address, PEOPLE.A.dob];
  check("stored PII columns are versioned ciphertext", ["nin", "bvn", "phone", "email", "address", "dob"].every((f) => /^v1\.[\w-]+\.[\w-]+$/.test(stored[`${f}_enc`])));
  check("hints are masked and need no decryption", stored.nin_hint === "****-***-1122" && stored.phone_hint === "080****0001" && stored.email_hint === "t***@example.test");
  check("ciphertext decrypts back to the original", (await pii.decrypt("nin", stored.nin_enc)) === PEOPLE.A.nin && (await pii.decrypt("email", stored.email_enc)) === PEOPLE.A.email);
  const swapped = await admin.from("taxpayers").select("nin_enc").eq("id", A).single();
  let swapRejected = false;
  try { await pii.decrypt("bvn", swapped.data.nin_enc); } catch { swapRejected = true; }
  check("a ciphertext moved to another column will not decrypt", swapRejected);
  const dup = await admin.from("taxpayers").insert({ ...(await buildRow({ ...PEOPLE.B, tin: "GM-TEST-0003" }, null)), nin_bidx: await pii.blindIndex("nin", "999-000-11122") });
  check("duplicate NIN is rejected through the blind index (23505)", dup.error?.code === "23505", JSON.stringify(dup.error));
  const found = await admin.from("taxpayers").select("tin").eq("nin_bidx", await pii.blindIndex("nin", "999 000 11122"));
  check("blind index finds a record by an identifier typed differently", found.data?.length === 1 && found.data[0].tin === PEOPLE.A.tin);

  // 2. Database dump shows ciphertext only (direct connection as the owner)
  const dbPw = process.env.SUPABASE_DB_PASSWORD;
  if (dbPw) {
    const base = readFileSync("supabase/.temp/pooler-url", "utf8").trim().replace(/\/\/([^@]+)@/, (_, u) => `//${u.split(":")[0]}:${encodeURIComponent(dbPw)}@`);
    pgc = new pg.Client({ connectionString: base, ssl: { rejectUnauthorized: false } });
    await pgc.connect();
    const dump = (await pgc.query("select row_to_json(t)::text as j from public.taxpayers t where tin like 'GM-TEST-%'")).rows.map((r) => r.j).join("\n");
    check("a raw dump of taxpayers contains none of the plaintext values", plain.every((p) => !dump.includes(p)) && dump.includes("v1."));
  } else {
    console.log("SKIP  database dump and tamper checks (set SUPABASE_DB_PASSWORD)");
  }

  // 3. RLS per role [SR-04, SR-06]
  const tp = await asUser(tpSession);
  const ownRows = await tp.from("taxpayers").select("id, tin, nin_hint");
  check("taxpayer sees only their own record and its masked hint", !ownRows.error && ownRows.data.length === 1 && ownRows.data[0].id === A && ownRows.data[0].nin_hint === "****-***-1122");
  check("taxpayer cannot select ciphertext or blind-index columns", denied(await tp.from("taxpayers").select("nin_enc")) && denied(await tp.from("taxpayers").select("nin_bidx")) && denied(await tp.from("taxpayers").select("*")));
  check("taxpayer cannot write taxpayer records", denied(await tp.from("taxpayers").update({ display_name: "x" }).eq("id", A)) && denied(await tp.from("taxpayers").insert({ tin: "x" })));
  check("masked view works for the owner", (await tp.from("taxpayers_masked").select("tin")).data?.length === 1);

  const bSession = await sessionFor(tmpEmail.split("@")[0]);
  const bClient = await asUser(bSession);
  const bRows = await bClient.from("taxpayers").select("id");
  check("another taxpayer sees only their own record", bRows.data?.length === 1 && bRows.data[0].id === B);

  const anon = anonClient();
  check("anonymous visitors cannot read taxpayers but can read public reference data", denied(await anon.from("taxpayers").select("id")) && (await anon.from("lgas").select("name")).data?.length === 11 && (await anon.from("tax_types").select("id")).data?.length === 5);
  check("anonymous visitors cannot read retention rules or the audit log", denied(await anon.from("retention_rules").select("id")) && denied(await anon.from("audit_log").select("seq")));

  const officerAal1 = await asUser(officerSession);
  check("officer without MFA sees no taxpayers", none(await officerAal1.from("taxpayers").select("id").like("tin", "GM-TEST-%")));
  const off = await upgradeToAal2(officerAal1); enrolled.push(officerAal1, off.factorId);
  const officer = await asUser(off.session);
  const offRows = await officer.from("taxpayers_masked").select("tin").like("tin", "GM-TEST-%");
  check("officer with MFA sees only taxpayers in their LGA (Gombe, not Akko)", offRows.data?.length === 1 && offRows.data[0].tin === PEOPLE.A.tin, JSON.stringify(offRows));
  check("officer cannot select ciphertext either", denied(await officer.from("taxpayers").select("nin_enc")));
  check("officer sees no consents, DSRs, breaches or audit log", none(await officer.from("consents").select("id")) && none(await officer.from("dsr_requests").select("id")) && none(await officer.from("breaches").select("id")) && none(await officer.from("audit_log").select("seq")));

  const adminS = await sessionFor("admin");
  const adm0 = await asUser(adminS);
  const adm = await upgradeToAal2(adm0); enrolled.push(adm0, adm.factorId);
  const adminClient = await asUser(adm.session);
  check("system admin (with MFA) cannot read any taxpayer data", none(await adminClient.from("taxpayers").select("id")) && none(await adminClient.from("taxpayers_masked").select("id")));
  // Since Phase 9 admins reach the audit log only through the redacting audit_search function [FR-ADM-06].
  check("system admin reads the audit log through the redacting viewer, not directly, and not retention rules", ((await adminClient.rpc("audit_search", { p_limit: 1 })).data?.length ?? 0) === 1 && none(await adminClient.from("audit_log").select("seq").limit(1)) && none(await adminClient.from("retention_rules").select("id")));

  const dpoS = await sessionFor("dpo");
  const dpo0 = await asUser(dpoS);
  const dp = await upgradeToAal2(dpo0); enrolled.push(dpo0, dp.factorId);
  const dpo = await asUser(dp.session);
  check("DPO (with MFA) sees all taxpayers masked, plus retention rules and ROPA", (await dpo.from("taxpayers_masked").select("id").like("tin", "GM-TEST-%")).data?.length === 2 && (await dpo.from("retention_rules").select("id")).data?.length >= 6 && (await dpo.from("processing_activities").select("id")).data?.length >= 5);
  check("DPO cannot read ciphertext", denied(await dpo.from("taxpayers").select("nin_enc")));
  const catalog = await tp.from("data_catalog").select("table_name, column_name, description");
  check("data catalog lists purpose, basis and retention for PII columns (PR-19)", catalog.data?.some((r) => r.column_name === "nin_enc" && /basis=.*retention=/.test(r.description)));
  check("access log hides staff identity from data subjects", denied(await tp.from("access_log").select("actor_id")) && !(await tp.from("access_log").select("purpose, actor_role")).error);

  // 4. Money and approval constraints [Rule 7, Rule 8]
  const base = { taxpayer_id: A, tax_type_id: "da", period_label: "2026", due_date: "2027-03-31", created_by: officerId };
  const self = await admin.from("assessments").insert({ ...base, reference: "TEST-SELF", amount_kobo: 100, approved_by: officerId, approved_at: new Date().toISOString() });
  check("an assessment cannot be approved by its creator (23514)", self.error?.code === "23514", JSON.stringify(self.error));
  check("negative money is rejected (23514)", (await admin.from("assessments").insert({ ...base, reference: "TEST-NEG", amount_kobo: -5 })).error?.code === "23514");
  const good = await admin.from("assessments").insert({ ...base, reference: "TEST-OK", amount_kobo: 54_000_000 }).select("id").single();
  check("kobo amounts are stored as exact integers", (await tp.from("assessments").select("amount_kobo").eq("reference", "TEST-OK")).data?.[0]?.amount_kobo === 54_000_000 && !good.error);
  check("assessments are visible to the owner and in-scope staff only", (await officer.from("assessments").select("id").eq("reference", "TEST-OK")).data?.length === 1 && none(await bClient.from("assessments").select("id").eq("reference", "TEST-OK")));

  // 5. Audit log [SR-07, SR-08]
  await admin.from("taxpayers").update({ status: "restricted" }).eq("id", A);
  const logRows = (await admin.from("audit_log").select("*").eq("table_name", "taxpayers").eq("record_id", A).order("seq")).data ?? [];
  const ins = logRows.find((r) => r.action === "INSERT"), upd = logRows.find((r) => r.action === "UPDATE");
  check("inserts and updates are written to the audit log", !!ins && !!upd && upd.changed_columns.includes("status"));
  const blob = JSON.stringify(logRows);
  check("audit rows contain no ciphertext, blind indexes, hints or plaintext PII", !/_(enc|bidx|hint)"/.test(blob) && plain.every((p) => !blob.includes(p)));
  const chain = await admin.rpc("verify_audit_chain");
  check("verify_audit_chain() passes on the live log", chain.data?.[0]?.ok === true && chain.data[0].checked > 0, JSON.stringify(chain));
  check("taxpayers cannot run verify_audit_chain()", denied(await tp.rpc("verify_audit_chain")));
  check("DPO can run verify_audit_chain()", (await dpo.rpc("verify_audit_chain")).data?.[0]?.ok === true);
  check("the service role cannot update or delete audit rows", denied(await admin.from("audit_log").update({ actor_role: "x" }).eq("seq", ins.seq)) && denied(await admin.from("audit_log").delete().eq("seq", ins.seq)));
  check("clients have no write access to the audit log", denied(await tp.from("audit_log").insert({ action: "INSERT", table_name: "x" })) && denied(await dpo.from("audit_log").delete().eq("seq", ins.seq)));

  if (pgc) {
    const asService = async () => pgc.query("select set_config('request.jwt.claims', '{\"role\":\"service_role\"}', true)");
    const verify = async () => (await pgc.query("select * from public.verify_audit_chain()")).rows[0];
    const { rows: [{ s: top }] } = await pgc.query("select max(seq)::int as s from public.audit_log");
    const mid = top - 1;

    await pgc.query("begin");
    await pgc.query("alter table public.audit_log disable trigger audit_log_no_update_delete");
    await pgc.query("update public.audit_log set actor_role = 'system_admin' where seq = $1", [mid]);
    await asService();
    const edited = await verify();
    await pgc.query("rollback");
    check("editing an audit row is detected at the right sequence number", edited.ok === false && Number(edited.first_bad_seq) === mid, JSON.stringify(edited));

    await pgc.query("begin");
    await pgc.query("alter table public.audit_log disable trigger audit_log_no_update_delete");
    await pgc.query("delete from public.audit_log where seq = $1", [mid]);
    await asService();
    const gap = await verify();
    await pgc.query("rollback");
    check("deleting an audit row is detected (sequence gap)", gap.ok === false, JSON.stringify(gap));

    await pgc.query("begin");
    let truncateBlocked = false;
    try { await pgc.query("truncate public.audit_log"); } catch (e) { truncateBlocked = e.code === "42501"; }
    await pgc.query("rollback");
    check("even the table owner cannot truncate the audit log", truncateBlocked);

    await pgc.query("begin");
    await pgc.query("insert into public.access_log (taxpayer_id, actor_role, purpose, fields) values ($1, 'tax_officer', 'Assessment review', '{nin}')", [A]);
    await pgc.query("savepoint s");
    let accessBlocked = false;
    try { await pgc.query("update public.access_log set purpose = 'x'"); } catch (e) { accessBlocked = e.code === "42501"; }
    await pgc.query("rollback");
    check("access_log rows cannot be modified", accessBlocked);

    check("the untouched chain still verifies after the tamper tests", (await admin.rpc("verify_audit_chain")).data?.[0]?.ok === true);
  }
} finally {
  for (let i = 0; i < enrolled.length; i += 2) await enrolled[i].auth.mfa.unenroll({ factorId: enrolled[i + 1] }).catch(() => {});
  await admin.from("assessments").delete().like("reference", "TEST-%");
  await admin.from("taxpayers").delete().like("tin", "GM-TEST-%");
  await admin.auth.admin.deleteUser(tmp.data.user.id);
  await admin.auth.admin.deleteUser(tmpA.data.user.id);
  await pgc?.end();
}
check("test records are cleaned up", (await admin.from("taxpayers").select("id").like("tin", "GM-TEST-%")).data?.length === 0);
finish();
