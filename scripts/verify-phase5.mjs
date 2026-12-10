// Live verification of Phase 5: officer scope, masked search, logged reveals, assessments with four-eyes approval,
// objections, admin threshold and small-cell suppression, against the linked project. Synthetic data only.
// Usage: npm run verify:phase5   (reads .env.local; SUPABASE_DB_PASSWORD enables the DB-level checks and restores settings)
import { admin, asUser, callFn, check, claims, connectPg, finish, login, makeTaxpayer, sweepFilers, upgradeToAal2 } from "./lib/live.mjs";

const enrolled = [];
const THRESHOLD_KEY = "assessment_approval_threshold_kobo";

async function staff(email) {
  const s = (await login(email)).body.session;
  const client = await asUser(s);
  const noMfaToken = s.access_token;
  const up = await upgradeToAal2(client);
  enrolled.push(client, up.factorId);
  const token = up.session.access_token;
  const aClient = await asUser(up.session);
  return { client: aClient, token, noMfaToken, id: claims(token).sub };
}
const file = async (t, period, tax = "da", base = 300_000_000) =>
  (await callFn("file-return", { action: "submit", taxType: tax, period, declaredKobo: base, details: { reliefs_kobo: 0 } }, t.token)).body.return;
const cases = (token, body) => callFn("assessments", body, token);
const asmOf = async (id) => (await admin.from("assessments").select("*").eq("id", id).single()).data;

await sweepFilers();
let A, B, C, officer, sup, adm;
const pgc = await connectPg().catch(() => null);
try {
  A = await makeTaxpayer("a");
  B = await makeTaxpayer("b");
  C = await makeTaxpayer("c", { lga: "Akko" });
  officer = await staff("officer@demo.girs.example");
  sup = await staff("supervisor@demo.girs.example");
  adm = await staff("admin@demo.girs.example");
  const aId = A.taxpayerId;

  const rA1 = await file(A, "2026"), rB1 = await file(B, "2026"), rC1 = await file(C, "2026");
  check("test returns were filed", !!(rA1?.id && rB1?.id && rC1?.id), JSON.stringify([rA1, rB1, rC1]));

  // 1. Scope: officer works Gombe only [FR-STAFF-01, SR-06]
  const q = (await officer.client.from("returns").select("id, taxpayer_id")).data ?? [];
  check("officer queue holds returns for their LGA and none for another LGA", q.some((r) => r.id === rA1.id) && q.some((r) => r.id === rB1.id) && !q.some((r) => r.id === rC1.id), JSON.stringify(q.length));
  const noMfa = await callFn("reveal-pii", { taxpayerId: aId, fields: ["nin"], purpose: "Assessment review", caseRef: rA1.ack_number }, officer.noMfaToken);
  check("staff without MFA cannot reveal (403)", noMfa.status === 403);
  check("staff without MFA cannot use casework (403)", (await cases(officer.noMfaToken, { action: "claim", returnId: rA1.id })).status === 403);

  // 2. Masked search [FR-STAFF-02]
  const found = (await officer.client.from("taxpayers_masked").select("id, tin, display_name, nin_hint").eq("tin", A.tin)).data ?? [];
  check("search over the masked view finds an in-scope taxpayer with a hint only", found.length === 1 && found[0].nin_hint && !JSON.stringify(found).includes(A.nin));
  check("search does not return taxpayers outside scope", ((await officer.client.from("taxpayers_masked").select("id").eq("tin", C.tin)).data ?? []).length === 0);
  check("officers cannot read ciphertext columns", !!(await officer.client.from("taxpayers").select("nin_enc").eq("id", aId)).error);

  // 3. Reveal rules [FR-STAFF-03, PR-13, Rule 4]
  const base = { taxpayerId: aId, fields: ["nin", "phone"], purpose: "Assessment review", caseRef: rA1.ack_number };
  const rv = (over, tok = officer.token) => callFn("reveal-pii", { ...base, ...over }, tok);
  check("a taxpayer cannot call reveal-pii (403) and anonymous gets 401", (await rv({}, A.token)).status === 403 && (await rv({}, null)).status === 401);
  check("reveal needs a purpose from the list (422)", (await rv({ purpose: undefined })).status === 422 && (await rv({ purpose: "Curiosity" })).status === 422);
  check("reveal needs a case reference (422)", (await rv({ caseRef: "" })).status === 422 && (await rv({ caseRef: "bad ref with spaces" })).status === 422);
  check("reveal rejects unknown fields (422)", (await rv({ fields: ["password"] })).status === 422);
  check("an officer cannot reveal outside their scope (403)", (await rv({ taxpayerId: C.taxpayerId, caseRef: rC1.ack_number })).status === 403);
  const rC0 = await file(C, "2027");
  check("an officer cannot query a return outside their scope (403)", (await cases(officer.token, { action: "query", returnId: rC0.id, note: "Please correct" })).status === 403);
  check("a case reference that belongs to another taxpayer is refused (422)", (await rv({ caseRef: rB1.ack_number })).status === 422);
  const okRv = await rv({});
  check("an in-scope reveal with purpose and case reference returns the values", okRv.status === 200 && okRv.body.values?.nin === A.nin && okRv.body.values?.phone === A.phone, JSON.stringify(okRv.body).slice(0, 80));
  check("a system admin cannot reveal (403)", (await rv({}, adm.token)).status === 403);
  const supRv = await rv({ fields: ["email"] }, sup.token);
  check("a supervisor in scope can reveal", supRv.status === 200 && supRv.body.values?.email === A.email);

  // 4. Every reveal is in the taxpayer's access history [Done-when]
  const hist = (await A.client.from("access_log").select("actor_role, purpose, created_at")).data ?? [];
  check("the taxpayer sees each reveal by role and purpose", hist.length === 2 && hist.some((h) => h.actor_role === "tax_officer" && h.purpose === "Assessment review") && hist.some((h) => h.actor_role === "supervisor"), JSON.stringify(hist));
  check("the taxpayer cannot see staff identity, case reference or field names", !!(await A.client.from("access_log").select("actor_id").limit(1)).error && !!(await A.client.from("access_log").select("fields").limit(1)).error && !!(await A.client.from("access_log").select("case_ref").limit(1)).error);
  const { data: logRows } = await admin.from("access_log").select("actor_id, case_ref, fields").eq("taxpayer_id", aId).order("id");
  check("the log stores the actor, case reference and field names, never values", logRows?.length === 2 && logRows[0].actor_id === officer.id && logRows[0].case_ref === rA1.ack_number && JSON.stringify(logRows).indexOf(A.nin) === -1);

  // 5. Case assignment extends scope [FR-STAFF-01]
  const taxpayerUid = claims(A.token).sub;
  check("an assignee must be an officer or supervisor (422)", (await cases(sup.token, { action: "assign", returnId: rC1.id, assigneeId: taxpayerUid })).body.error === "invalid_assignee");
  check("an officer cannot assign cases (403)", (await cases(officer.token, { action: "assign", returnId: rC1.id, assigneeId: officer.id })).status === 403);
  const asg = await cases(sup.token, { action: "assign", returnId: rC1.id, assigneeId: officer.id });
  check("a supervisor can assign an Akko case to the Gombe officer", asg.status === 200, JSON.stringify(asg.body));
  check("the assigned officer now sees that return and taxpayer", ((await officer.client.from("returns").select("id").eq("id", rC1.id)).data ?? []).length === 1 && ((await officer.client.from("taxpayers_masked").select("id").eq("tin", C.tin)).data ?? []).length === 1);
  check("and can reveal for that case", (await callFn("reveal-pii", { taxpayerId: C.taxpayerId, fields: ["nin"], purpose: "Assessment review", caseRef: rC1.ack_number }, officer.token)).status === 200);

  // 6. Claim and query [FR-STAFF-02]
  check("an officer can take a return in their LGA", (await cases(officer.token, { action: "claim", returnId: rA1.id })).status === 200 && (await admin.from("returns").select("status, assigned_officer").eq("id", rA1.id).single()).data.assigned_officer === officer.id);
  check("a return held by someone else cannot be taken (409)", (await cases(sup.token, { action: "claim", returnId: rA1.id })).status === 409);
  const rA4 = await file(A, "2029");
  const qr = await cases(officer.token, { action: "query", returnId: rA4.id, note: "Please attach the schedule" });
  const aRet = (await A.client.from("returns").select("status, review_note").eq("id", rA4.id).single()).data;
  check("querying a return sends it back with a note the taxpayer can read", qr.status === 200 && aRet.status === "rejected" && aRet.review_note === "Please attach the schedule", JSON.stringify(aRet));
  check("the taxpayer can file that period again after a query", (await file(A, "2029"))?.status === "submitted");

  // 7. Assessments and four-eyes approval [FR-ASMT-01..04, Rule 8]
  const thr = (await admin.from("app_settings").select("value_kobo, is_template").eq("key", THRESHOLD_KEY).single()).data;
  check("a template approval threshold exists (₦500,000)", thr.value_kobo === 50_000_000 && thr.is_template === true);
  const low = await cases(officer.token, { action: "issue", returnId: rA1.id, amountKobo: 10_000_000, remarks: "Verified", dueDate: "" });
  check("below the threshold an assessment is issued at once", low.status === 200 && low.body.assessment.status === "assessed" && /^ASM-\d\d-\d+$/.test(low.body.assessment.reference), JSON.stringify(low.body));
  const lowId = low.body.assessment?.id;
  check("the taxpayer sees the issued assessment and a notice", ((await A.client.from("assessments").select("id, amount_kobo").eq("id", lowId)).data ?? [])[0]?.amount_kobo === 10_000_000 && ((await A.client.from("notices").select("id").eq("kind", "assessment")).data ?? []).length === 1);
  check("a return cannot be assessed twice (409)", (await cases(officer.token, { action: "issue", returnId: rA1.id, amountKobo: 1, remarks: "", dueDate: "" })).status === 409);

  const high = await cases(officer.token, { action: "issue", returnId: rB1.id, amountKobo: 60_000_000, remarks: "Large", dueDate: "" });
  const highId = high.body.assessment?.id;
  check("at or above the threshold it waits for approval", high.body.assessment?.status === "awaiting_approval", JSON.stringify(high.body));
  check("the taxpayer cannot see an assessment awaiting approval", ((await B.client.from("assessments").select("id").eq("id", highId)).data ?? []).length === 0);
  check("an officer cannot approve (403)", (await cases(officer.token, { action: "decide", assessmentId: highId, approve: true, note: "" })).status === 403);
  const rejectNoReason = await cases(sup.token, { action: "decide", assessmentId: highId, approve: false, note: "" });
  check("rejecting needs a reason (422)", rejectNoReason.status === 422);
  const ok = await cases(sup.token, { action: "decide", assessmentId: highId, approve: true, note: "Checked" });
  const hi = await asmOf(highId);
  check("a supervisor who did not raise it can approve, and who approved is recorded", ok.status === 200 && hi.status === "assessed" && hi.approved_by === sup.id && hi.created_by === officer.id && hi.approved_at, JSON.stringify(hi));
  check("the taxpayer now sees it", ((await B.client.from("assessments").select("id").eq("id", highId)).data ?? []).length === 1);
  const { data: aud } = await admin.from("audit_log").select("actor_id, actor_role, changed_columns, new_data").eq("table_name", "assessments").eq("record_id", highId).order("seq", { ascending: false }).limit(1);
  check("the audit log attributes the approval to the supervisor and omits free text", aud?.[0]?.actor_id === sup.id && aud[0].changed_columns.includes("approved_by") && !("remarks" in aud[0].new_data) && !("decision_note" in aud[0].new_data), JSON.stringify(aud));

  const rA2 = await file(A, "2027");
  const supMade = await cases(sup.token, { action: "issue", returnId: rA2.id, amountKobo: 70_000_000, remarks: "", dueDate: "" });
  check("a supervisor's own large assessment also needs approval", supMade.body.assessment?.status === "awaiting_approval");
  const self = await cases(sup.token, { action: "decide", assessmentId: supMade.body.assessment?.id, approve: true, note: "" });
  check("the creator cannot approve their own assessment (403)", self.status === 403 && self.body.error === "self_approval", JSON.stringify(self.body));
  if (pgc) {
    const r = await pgc.query("update public.assessments set approved_by = created_by, approved_at = now() where id = $1", [supMade.body.assessment?.id]).then(() => "updated", (e) => e.code);
    check("the database also refuses it at constraint level", r === "23514", r);
  }

  const rA3 = await file(A, "2028");
  const decl = await cases(officer.token, { action: "issue", returnId: rA3.id, amountKobo: 90_000_000, remarks: "", dueDate: "" });
  const dec = await cases(sup.token, { action: "decide", assessmentId: decl.body.assessment?.id, approve: false, note: "Amount not supported" });
  check("a supervisor can reject, and the taxpayer never sees it", dec.status === 200 && dec.body.status === "declined" && ((await A.client.from("assessments").select("id").eq("id", decl.body.assessment?.id)).data ?? []).length === 0);
  const redo = await cases(officer.token, { action: "issue", returnId: rA3.id, amountKobo: 20_000_000, remarks: "Revised", dueDate: "" });
  check("after a rejection the officer can issue a corrected assessment", redo.status === 200 && redo.body.assessment.status === "assessed", JSON.stringify(redo.body));

  // 8. Admin-configurable threshold [FR-ASMT-02]
  check("an officer cannot change the threshold (403)", (await callFn("admin-tax-rules", { setting: THRESHOLD_KEY, valueKobo: 1 }, officer.token)).status === 403);
  check("an unknown setting is refused (422)", (await callFn("admin-tax-rules", { setting: "other", valueKobo: 1 }, adm.token)).status === 422);
  const setT = await callFn("admin-tax-rules", { setting: THRESHOLD_KEY, valueKobo: 80_000_000 }, adm.token);
  const thr2 = (await admin.from("app_settings").select("value_kobo, is_template, updated_by").eq("key", THRESHOLD_KEY).single()).data;
  check("an admin with MFA changes it, and the template flag clears", setT.status === 200 && thr2.value_kobo === 80_000_000 && thr2.is_template === false && thr2.updated_by === adm.id, JSON.stringify(thr2));
  const rC2 = await file(C, "2028");
  const viaNew = await cases(sup.token, { action: "issue", returnId: rC2.id, amountKobo: 70_000_000, remarks: "", dueDate: "" });
  check("the new threshold applies to later assessments", viaNew.body.assessment?.status === "assessed", JSON.stringify(viaNew.body));

  // 9. Objections [FR-ASMT-05, UC-09]
  check("an objection needs a real reason (422)", (await cases(A.token, { action: "object", assessmentId: lowId, reason: "no" })).status === 422);
  check("another taxpayer cannot object to it (404)", (await cases(B.token, { action: "object", assessmentId: lowId, reason: "This is not my assessment at all" })).status === 404);
  const ob = await cases(A.token, { action: "object", assessmentId: lowId, reason: "The relief for dependants was not applied" });
  check("the owner can object, and the assessment becomes Disputed", ob.status === 200 && /^OBJ-/.test(ob.body.objection?.reference) && (await asmOf(lowId)).status === "disputed", JSON.stringify(ob.body));
  check("a second objection while one is open is refused (409)", (await cases(A.token, { action: "object", assessmentId: lowId, reason: "Trying again with another reason" })).status === 409);
  check("the objection appears in the officer's queue", ((await officer.client.from("objections").select("id").eq("id", ob.body.objection?.id)).data ?? []).length === 1 && ((await B.client.from("objections").select("id")).data ?? []).length === 0);
  const oid = ob.body.objection?.id;
  check("the officer who raised the assessment cannot decide its objection alone (403)", (await cases(officer.token, { action: "resolve", objectionId: oid, outcome: "maintain", note: "Stands" })).body.error === "conflict_of_interest");
  check("an officer cannot change the amount (403)", (await cases(officer.token, { action: "resolve", objectionId: oid, outcome: "revise", newAmountKobo: 5_000_000, note: "Reduce" })).status === 403);
  check("the officer can escalate it to a supervisor", (await cases(officer.token, { action: "resolve", objectionId: oid, outcome: "escalate", note: "Needs a supervisor" })).body.status === "escalated");
  const rev = await cases(sup.token, { action: "resolve", objectionId: oid, outcome: "revise", newAmountKobo: 5_000_000, note: "Relief applied" });
  const revA = await asmOf(lowId);
  check("a supervisor can revise the amount; it is assessed again with the supervisor recorded", rev.status === 200 && revA.amount_kobo === 5_000_000 && revA.status === "assessed" && revA.approved_by === sup.id, JSON.stringify(revA));
  const oRow = (await admin.from("objections").select("status, previous_amount_kobo, new_amount_kobo, resolved_by").eq("id", oid).single()).data;
  check("the objection keeps the before and after amounts and who decided", oRow.status === "revised" && oRow.previous_amount_kobo === 10_000_000 && oRow.new_amount_kobo === 5_000_000 && oRow.resolved_by === sup.id);
  const ob2 = await cases(B.token, { action: "object", assessmentId: highId, reason: "The assessed amount is too high" });
  const keep = await cases(sup.token, { action: "resolve", objectionId: ob2.body.objection?.id, outcome: "maintain", note: "Assessment stands" });
  check("a supervisor can maintain an assessment", keep.body.status === "maintained" && (await asmOf(highId)).status === "assessed" && (await asmOf(highId)).amount_kobo === 60_000_000);
  if (pgc) {
    await pgc.query("update public.assessments set issued_at = now() - interval '31 days' where id = $1", [redo.body.assessment?.id]);
    const late = await cases(A.token, { action: "object", assessmentId: redo.body.assessment?.id, reason: "I only noticed this assessment now" });
    check("objections after 30 days are refused (409)", late.status === 409 && late.body.error === "objection_window_closed", JSON.stringify(late.body));
  }

  // 10. Analytics with small-cell suppression [FR-STAFF-05, PR-13]
  const sa = await sup.client.rpc("analytics_assessments_by_lga");
  const gombe = sa.data?.find((r) => r.lga === "Gombe"), dukku = sa.data?.find((r) => r.lga === "Dukku");
  // Other (demo) data may also sit in Gombe, so compare with the real count rather than assume an empty database.
  const { data: gombeIds } = await admin.from("taxpayers").select("id").eq("lga", "Gombe");
  const { count: gombeN } = await admin.from("assessments").select("id", { count: "exact", head: true }).in("taxpayer_id", (gombeIds ?? []).map((t) => t.id)).in("status", ["assessed", "disputed", "settled"]);
  check("a group of 1 to 4 assessments is suppressed (no count, no amount); 5 or more is shown",
    gombeN >= 1 && gombeN <= 4 ? gombe?.suppressed === true && gombe.assessments_count === null && gombe.total_kobo === null : gombe?.suppressed === false && gombe.assessments_count === gombeN, JSON.stringify({ gombe, gombeN }));
  check("an empty group is reported as zero, not suppressed", dukku?.suppressed === false && dukku.assessments_count === 0);
  const rows = Array.from({ length: 5 }, (_, i) => ({ reference: `ASM-TEST-${i}`, taxpayer_id: C.taxpayerId, tax_type_id: "wht", period_label: `T${i}`, amount_kobo: 1_000_000, due_date: "2030-01-01", status: "assessed", created_by: officer.id, proposed_by: officer.id }));
  const ins = await admin.from("assessments").insert(rows);
  const sa2 = await sup.client.rpc("analytics_assessments_by_lga");
  const akko = sa2.data?.find((r) => r.lga === "Akko");
  check("a group of 5 or more is shown with its totals", !ins.error && akko?.suppressed === false && akko.assessments_count >= 5 && akko.total_kobo >= 5_000_000, JSON.stringify({ e: ins.error?.message, akko }));
  const st = await sup.client.rpc("analytics_assessments_by_tax_type");
  const { count: daN } = await admin.from("assessments").select("id", { count: "exact", head: true }).eq("tax_type_id", "da").in("status", ["assessed", "disputed", "settled"]);
  check("the tax-type view applies the same suppression", st.data?.find((r) => r.tax_type_id === "wht")?.suppressed === false && st.data?.find((r) => r.tax_type_id === "da")?.suppressed === (daN >= 1 && daN <= 4), JSON.stringify({ daN }));
  check("taxpayers and officers cannot call analytics", !!(await A.client.rpc("analytics_assessments_by_lga")).error && !!(await officer.client.rpc("analytics_assessments_by_lga")).error);
  check("system admins and officers cannot read taxpayers' assessments", ((await adm.client.from("assessments").select("id")).data ?? []).length === 0);
} finally {
  for (let i = 0; i < enrolled.length; i += 2) await enrolled[i].auth.mfa.unenroll({ factorId: enrolled[i + 1] }).catch(() => {});
  if (pgc) {
    await pgc.query("update public.app_settings set value_kobo = 50000000, is_template = true, updated_by = null where key = $1", [THRESHOLD_KEY]).catch(() => {});
    const r = await pgc.query("select value_kobo, is_template from public.app_settings where key = $1", [THRESHOLD_KEY]);
    check("the template threshold was restored after the test", Number(r.rows[0].value_kobo) === 50_000_000 && r.rows[0].is_template === true);
    await pgc.end();
  } else {
    console.log("WARN  SUPABASE_DB_PASSWORD not set: the approval threshold may have been left as edited by this script");
  }
  await sweepFilers();
}
check("test taxpayers are cleaned up", (await admin.from("taxpayers").select("id").like("display_name", "Test Filer%")).data?.length === 0);
finish();
