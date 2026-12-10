// Live verification of Phase 6 without the gateway: payment creation and idempotent confirmation, settlement,
// the three-year TCC check and officer decision, and the public verify endpoint. Paystack itself (checkout, webhook
// signature with a real key) is covered by unit tests and your own test-mode run. Synthetic data only.
// Usage: npm run verify:phase6   (reads .env.local and supabase/functions/.env)
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import { admin, callFn, check, claims, finish, login, makeTaxpayer, sweepFilers } from "./lib/live.mjs";

const fnEnv = Object.fromEntries(readFileSync("supabase/functions/.env", "utf8").split("\n").filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.split("=")[0], l.slice(l.indexOf("=") + 1)]));
const sig = (code) => createHmac("sha256", fnEnv.DOC_SIGNING_KEY).update(code).digest("hex").slice(0, 16);
const year = new Date().getFullYear();
let ev = 0;
const eventKey = () => `verify-script:${Date.now()}:${++ev}`;

await sweepFilers();
let A, B;
try {
  A = await makeTaxpayer("a");
  B = await makeTaxpayer("b");
  const aUid = claims(A.token).sub, bUid = claims(B.token).sub;
  const officerId = claims((await login("officer@demo.girs.example")).body.session.access_token).sub;

  let n = 0;
  const makeAssessment = async (period, amount = 10_000_000, status = "assessed") => {
    const { data, error } = await admin.from("assessments").insert({
      reference: `ASM-TEST-${Date.now()}-${++n}`, taxpayer_id: A.taxpayerId, tax_type_id: "da", period_label: period, amount_kobo: amount,
      due_date: "2030-01-01", status, created_by: officerId, proposed_by: officerId, issued_at: new Date().toISOString(),
    }).select().single();
    if (error) throw new Error(error.message);
    return data;
  };
  const rpc = async (fn, args) => admin.rpc(fn, args);
  const refOf = () => `GIRS-PAY-${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  const confirm = (ref, amount, key = eventKey(), via = "webhook") => rpc("confirm_payment", { p_reference: ref, p_amount_kobo: amount, p_gateway_ref: `gw-${Date.now()}-${++ev}`, p_channel: "card", p_event_key: key, p_via: via });

  // 1. Creating a payment [FR-PAY-01]
  const asm = await makeAssessment(String(year - 1));
  const r1 = refOf();
  const c1 = await rpc("create_payment", { p_actor: aUid, p_assessment: asm.id, p_method: "card", p_reference: r1 });
  check("a payment takes its amount from the assessment", c1.data?.[0]?.amount_kobo === 10_000_000, JSON.stringify(c1.error ?? c1.data));
  check("another taxpayer cannot start a payment on it", (await rpc("create_payment", { p_actor: bUid, p_assessment: asm.id, p_method: "card", p_reference: refOf() })).error?.message.includes("not_found"));
  const draft = await makeAssessment(String(year - 2), 5_000_000, "awaiting_approval");
  check("an assessment that is not yet issued cannot be paid", (await rpc("create_payment", { p_actor: aUid, p_assessment: draft.id, p_method: "card", p_reference: refOf() })).error?.message.includes("invalid_state"));
  const r2 = refOf();
  await rpc("create_payment", { p_actor: aUid, p_assessment: asm.id, p_method: "ussd", p_reference: r2 });
  check("starting again abandons the earlier unfinished attempt", (await admin.from("payments").select("status").eq("reference", r1).single()).data.status === "failed");
  check("clients cannot call the payment functions", !!(await A.client.rpc("confirm_payment", { p_reference: r2, p_amount_kobo: 10_000_000, p_gateway_ref: "x", p_channel: "card", p_event_key: "x", p_via: "webhook" })).error);

  // 2. Idempotent confirmation [FR-PAY-03]
  const bad = await confirm(r2, 9_999_999);
  check("a payment of the wrong amount is not applied", bad.data === "amount_mismatch" && (await admin.from("assessments").select("status").eq("id", asm.id).single()).data.status === "assessed", JSON.stringify(bad));
  const key = eventKey();
  const ok = await confirm(r2, 10_000_000, key);
  const pay = (await admin.from("payments").select("id, status, receipt_no, method, confirmed_via").eq("reference", r2).single()).data;
  check("a matching confirmation marks it paid with a receipt number, and the assessment Settled", ok.data === "paid" && pay.status === "paid" && /^RCT-\d\d-\d{6}$/.test(pay.receipt_no) && (await admin.from("assessments").select("status").eq("id", asm.id).single()).data.status === "settled", JSON.stringify({ ok, pay }));
  check("the same event delivered again does nothing", (await confirm(r2, 10_000_000, key)).data === "duplicate_event");
  check("another event for a paid payment does nothing", (await confirm(r2, 10_000_000)).data === "already_paid");
  check("the taxpayer sees the payment and a notice; another taxpayer sees neither", ((await A.client.from("payments").select("id").eq("id", pay.id)).data ?? []).length === 1 && ((await A.client.from("notices").select("id").eq("kind", "payment")).data ?? []).length === 1 && ((await B.client.from("payments").select("id")).data ?? []).length === 0);
  const late = await confirm(r1, 10_000_000);
  const lateRow = (await admin.from("payments").select("needs_refund, status").eq("reference", r1).single()).data;
  check("a late confirmation of an abandoned attempt is kept and flagged for refund, not applied twice", late.data === "duplicate_payment" && lateRow.needs_refund === true && lateRow.status === "paid", JSON.stringify({ late, lateRow }));
  check("an unknown reference is reported, not applied", (await confirm("GIRS-PAY-00000000", 1)).data === "not_found");
  const r3 = refOf();
  const asm3 = await makeAssessment(String(year - 1), 2_000_000);
  await rpc("create_payment", { p_actor: aUid, p_assessment: asm3.id, p_method: "card", p_reference: r3 });
  const fk = eventKey();
  await rpc("fail_payment", { p_reference: r3, p_event_key: fk });
  await rpc("fail_payment", { p_reference: r3, p_event_key: fk });
  check("a failed charge marks the payment failed", (await admin.from("payments").select("status").eq("reference", r3).single()).data.status === "failed");

  // 3. Tax clearance [FR-TCC-01..02, Rule 8]
  const unpaid = await makeAssessment(String(year - 2), 3_000_000);
  const notYet = await rpc("tcc_request", { p_actor: aUid, p_purpose: "Visa application" });
  check("an unpaid assessment in the last three years blocks a request", notYet.error?.message.includes("not_eligible"), JSON.stringify(notYet.error));
  const compl = (await A.client.rpc("tcc_compliance", { p_taxpayer: A.taxpayerId })).data ?? [];
  check("the taxpayer can see which year is not clear", compl.length === 3 && compl.find((y) => y.tax_year === year - 2)?.ok === false && compl.find((y) => y.tax_year === year - 3)?.ok === true, JSON.stringify(compl));
  check("another taxpayer cannot read it", ((await B.client.rpc("tcc_compliance", { p_taxpayer: A.taxpayerId })).data ?? []).length === 0);

  const settle = async (a) => { const r = refOf(); await rpc("create_payment", { p_actor: aUid, p_assessment: a.id, p_method: "card", p_reference: r }); return confirm(r, a.amount_kobo); };
  await settle(unpaid); await settle(asm3);
  check("an assessment still awaiting approval also counts as outstanding", ((await A.client.rpc("tcc_compliance", { p_taxpayer: A.taxpayerId })).data ?? []).find((y) => y.tax_year === year - 2)?.ok === false);
  await admin.from("assessments").update({ status: "declined" }).eq("id", draft.id);
  const q1 = await rpc("tcc_request", { p_actor: aUid, p_purpose: "Visa application" });
  check("once everything is settled the taxpayer can request", !q1.error && /^TCC-\d\d-\d{4,}$/.test(q1.data?.[0]?.reference), JSON.stringify(q1.error ?? q1.data));
  check("only one request can be open", (await rpc("tcc_request", { p_actor: aUid, p_purpose: "Loan application" })).error?.code === "23505");
  const tccId = q1.data?.[0]?.id;
  check("a taxpayer cannot decide a request", (await rpc("tcc_decide", { p_actor: aUid, p_tcc: tccId, p_approve: true, p_reason: null })).error?.message.includes("not_in_scope"));
  const lateDebt = await makeAssessment(String(year - 1), 1_000_000);
  check("approval re-checks eligibility", (await rpc("tcc_decide", { p_actor: officerId, p_tcc: tccId, p_approve: true, p_reason: null })).error?.message.includes("not_eligible"));
  await settle(lateDebt);
  const dec = await rpc("tcc_decide", { p_actor: officerId, p_tcc: tccId, p_approve: true, p_reason: null });
  const t = (await admin.from("tccs").select("status, certificate_no, valid_until, decided_by, reference").eq("id", tccId).single()).data;
  check("an officer's approval issues the certificate and records who approved", dec.data === "issued" && t.status === "issued" && t.certificate_no === t.reference && t.valid_until === `${year}-12-31` && t.decided_by === officerId, JSON.stringify(t));
  check("the taxpayer sees it; another taxpayer does not", ((await A.client.from("tccs").select("id").eq("id", tccId)).data ?? []).length === 1 && ((await B.client.from("tccs").select("id")).data ?? []).length === 0);
  const q2 = await rpc("tcc_request", { p_actor: aUid, p_purpose: "Other" });
  const ref = await rpc("tcc_decide", { p_actor: officerId, p_tcc: q2.data?.[0]?.id, p_approve: false, p_reason: "Documents incomplete" });
  check("an officer can refuse with a reason the taxpayer can read", ref.data === "refused" && (await A.client.from("tccs").select("refusal_reason").eq("id", q2.data?.[0]?.id).single()).data?.refusal_reason === "Documents incomplete");
  check("a decided request cannot be decided again", (await rpc("tcc_decide", { p_actor: officerId, p_tcc: tccId, p_approve: false, p_reason: "again please" })).error?.message.includes("invalid_state"));

  // 4. Public verification [FR-PAY-04, FR-TCC-04]
  const verify = (code, s) => callFn("verify-document", { code, sig: s });
  const v = await verify(t.certificate_no, sig(t.certificate_no));
  check("a valid certificate verifies with only name, masked TIN and validity", v.body.found && v.body.document.valid === true && v.body.document.name === A.display_name || v.body.document?.name === `${A.firstName} ${A.lastName}` || v.body.document?.name?.startsWith("Test Filer"), JSON.stringify(v.body));
  const doc = v.body.document ?? {};
  check("the TIN is masked and nothing else is exposed", /^[A-Z]{2}-\*{4}-\*{4}-\d{4}$/.test(doc.tin) && !JSON.stringify(doc).includes(A.nin) && !JSON.stringify(doc).includes(A.phone) && !JSON.stringify(doc).includes(A.email) && Object.keys(doc).sort().join() === "certificateNo,kind,name,status,tin,valid,validUntil");
  check("a wrong signature and an unknown code look the same (not found)", JSON.stringify((await verify(t.certificate_no, "0000000000000000")).body) === JSON.stringify((await verify("TCC-99-9999", sig("TCC-99-9999"))).body) && (await verify(t.certificate_no, undefined)).body.found === false);
  const rv = await verify(pay.receipt_no, sig(pay.receipt_no));
  check("a receipt verifies by number, shows amount and masked TIN, and no name", rv.body.found && rv.body.document.amountKobo === 10_000_000 && !("name" in rv.body.document) && /\*{4}/.test(rv.body.document.tin), JSON.stringify(rv.body));
  check("malformed codes are rejected without a lookup", (await verify("TCC-XX-NOTACODE", "0000000000000000")).body.found === false);
  await admin.from("tccs").update({ valid_until: `${year - 1}-12-31` }).eq("id", tccId).then(() => {}, () => {});
  const exp = await verify(t.certificate_no, sig(t.certificate_no));
  check("an expired certificate verifies as expired, not valid", exp.body.document?.valid === false && exp.body.document?.status === "expired", JSON.stringify(exp.body));

  // 5. Gateway guards
  const noAuth = await callFn("payments", { action: "initiate", assessmentId: asm.id, method: "card" });
  check("payments need sign-in", noAuth.status === 401);
  const wh = await fetch(`${process.env.VITE_SUPABASE_URL}/functions/v1/paystack-webhook`, { method: "POST", headers: { "content-type": "application/json", "x-paystack-signature": "0".repeat(128) }, body: "{}" });
  check("the webhook refuses unsigned calls (503 until a key is set, 401 after)", wh.status === 503 || wh.status === 401, String(wh.status));
} finally {
  await sweepFilers();
  await admin.from("payment_events").delete().like("event_key", "verify-script:%");
}
check("test taxpayers are cleaned up", (await admin.from("taxpayers").select("id").like("display_name", "Test Filer%")).data?.length === 0);
finish();
