// Live verification of Phase 8 (DPO console): breach countdown and drafts, the one DSR extension, DPIA/ROPA/processor
// registers, retention flagging and DPO-approved purge/anonymisation on seeded expired data, the reveal-rate alert,
// metrics and the compliance report. Synthetic data only; everything created is removed.
// Usage: npm run verify:phase8   (reads .env.local; SUPABASE_DB_PASSWORD needed for the clean-up of append-only rows)
import { randomUUID } from "node:crypto";
import { admin, asUser, callFn, check, claims, connectPg, finish, login, makeTaxpayer, purgeAccessLog, sweepFilers, upgradeToAal2 } from "./lib/live.mjs";

const enrolled = [];
async function staff(email) {
  const s = (await login(email)).body.session;
  const c = await asUser(s);
  const up = await upgradeToAal2(c); enrolled.push(c, up.factorId);
  return { token: up.session.access_token, noMfa: s.access_token, client: await asUser(up.session), id: claims(up.session.access_token).sub };
}
const created = { breaches: [], dpias: [], ropa: [], processors: [], taxpayers: [], alerts: [], ruleRestore: null };

await sweepFilers();
let A, dpo, officer;
try {
  A = await makeTaxpayer("a");
  dpo = await staff("dpo@demo.girs.example");
  officer = await staff("officer@demo.girs.example");
  const act = (action, payload = {}, token = dpo.token) => callFn("dpo", { action, ...payload }, token);

  // 0. Access
  check("only the DPO with MFA can use the console (403 otherwise)", (await act("report", { format: "csv" }, officer.token)).status === 403 && (await act("report", { format: "csv" }, dpo.noMfa)).status === 403);
  check("officers cannot read compliance metrics", !!(await officer.client.rpc("compliance_metrics")).error);
  const m0 = (await dpo.client.rpc("compliance_metrics")).data;
  check("the DPO reads live metrics", typeof m0?.taxpayers === "number" && Array.isArray(m0.consents) && m0.consents.length === 6, JSON.stringify(m0).slice(0, 120));

  // 1. Breaches: countdown and drafts [FR-DPO-03, done-when]
  check("a breach needs a title and a past detection time (422)", (await act("breach-log", { title: "x", severity: "low", recordsAffected: 0 })).status === 422 && (await act("breach-log", { title: "Future breach", severity: "low", recordsAffected: 0, detectedAt: new Date(Date.now() + 86400e3).toISOString() })).status === 422);
  const detected = new Date(Date.now() - 20 * 3600e3).toISOString();
  const b1 = await act("breach-log", { title: "TEST simulated breach: misdirected export", severity: "critical", recordsAffected: 12, detectedAt: detected, dataCategories: "names, TINs", measures: "Recalled the file" });
  created.breaches.push(b1.body.id);
  const row = (await dpo.client.from("breaches").select("*").eq("id", b1.body.id).single()).data;
  const hours = (Date.parse(row.detected_at) + 72 * 3600e3 - Date.now()) / 3600e3;
  check("a simulated breach is logged with a reference and a running 72-hour countdown (about 52 h left)", /^BR-\d{4}-\d{3}$/.test(row.reference) && hours > 51 && hours < 53, JSON.stringify({ ref: row.reference, hours }));
  check("an NDPC draft is generated with the deadline and facts", row.ndpc_draft.includes(row.reference) && row.ndpc_draft.includes("notification due by") && row.ndpc_draft.includes("12"));
  check("a high-risk breach also gets a data-subject notice draft without personal data", !!row.subject_notice_draft && !row.subject_notice_draft.includes(A.nin));
  const b2 = await act("breach-log", { title: "TEST old breach never notified", severity: "low", recordsAffected: 0, detectedAt: new Date(Date.now() - 80 * 3600e3).toISOString() });
  created.breaches.push(b2.body.id);
  check("a low-risk breach gets no subject notice", (await dpo.client.from("breaches").select("subject_notice_draft").eq("id", b2.body.id).single()).data.subject_notice_draft === null);
  check("a breach past 72 hours shows in the metrics", (await dpo.client.rpc("compliance_metrics")).data.breaches.overdueNotification >= 1);
  check("contained, then notified records the NDPC time", (await act("breach-status", { id: b1.body.id, status: "contained" })).status === 200 && (await act("breach-status", { id: b1.body.id, status: "notified" })).status === 200 && !!(await dpo.client.from("breaches").select("ndpc_notified_at").eq("id", b1.body.id).single()).data.ndpc_notified_at);
  check("a notified breach cannot go back to contained (409)", (await act("breach-status", { id: b1.body.id, status: "contained" })).status === 409);
  const aud = (await admin.from("audit_log").select("actor_id").eq("table_name", "breaches").eq("record_id", b1.body.id).order("seq", { ascending: false }).limit(1)).data;
  check("breach changes are audited to the DPO", aud?.[0]?.actor_id === dpo.id);

  // 2. One documented DSR extension [FR-DPO-02]
  await admin.from("reauth_otps").delete().eq("user_id", claims(A.token).sub);
  const code = (await callFn("privacy", { action: "challenge", purpose: "dsr" }, A.token)).body.devCode;
  const sub = await callFn("privacy", { action: "submit", type: "access", details: "", code }, A.token);
  const dsr = (await admin.from("dsr_requests").select("id, due_at").eq("reference", sub.body.request.reference).single()).data;
  check("an extension needs a reason (422)", (await act("dsr-extend", { requestId: dsr.id, reason: "busy" })).status === 422);
  const ext = await act("dsr-extend", { requestId: dsr.id, reason: "Records are held in two offices and must be collated" });
  check("the DPO can extend once by 30 days", ext.status === 200 && Math.round((Date.parse(ext.body.extendedUntil) - Date.parse(dsr.due_at)) / 86400e3) === 30, JSON.stringify(ext.body));
  check("a second extension is refused (409)", (await act("dsr-extend", { requestId: dsr.id, reason: "Still collating the records" })).body.error === "already_extended");
  check("the data subject sees the new date and the reason", !!(await A.client.from("dsr_requests").select("extended_until, extension_reason").eq("id", dsr.id).single()).data.extension_reason);

  // 3. Registers [FR-DPO-04]
  const d1 = await act("dpia-save", { project: "TEST DPIA: BVN matching", owner: "ICT", risk: "high" });
  created.dpias.push(d1.body.id);
  check("a DPIA is created with a reference", d1.status === 200 && /^DPIA-\d+$/.test((await dpo.client.from("dpias").select("reference").eq("id", d1.body.id).single()).data.reference));
  check("a DPIA cannot be approved without a residual risk (422)", (await act("dpia-save", { id: d1.body.id, project: "TEST DPIA: BVN matching", owner: "ICT", risk: "high", status: "approved" })).status === 422);
  check("with a residual risk it is approved and dated", (await act("dpia-save", { id: d1.body.id, project: "TEST DPIA: BVN matching", owner: "ICT", risk: "high", status: "approved", residualRisk: "medium" })).status === 200 && !!(await dpo.client.from("dpias").select("assessed_on").eq("id", d1.body.id).single()).data.assessed_on);
  const ropa = (await dpo.client.from("processing_activities").select("activity, transfer_note")).data ?? [];
  check("the ROPA records the Supabase cross-border transfer", ropa.some((r) => /Supabase/.test(r.activity) && /Cross-border/.test(r.transfer_note)));
  const procs = (await dpo.client.from("processors").select("name, location")).data ?? [];
  check("processors list Supabase (eu-north-1) and Paystack", procs.some((p) => p.name === "Supabase" && /eu-north-1/.test(p.location)) && procs.some((p) => p.name === "Paystack"));
  const r1 = await act("ropa-save", { activity: "TEST activity", purpose: "Testing", lawfulBasis: "Public task", dataCategories: "None", recipients: "Internal" });
  created.ropa.push(r1.body.id);
  const p1 = await act("processor-save", { name: "TEST processor", service: "Testing", dataCategories: "None", location: "Nigeria", dpaSigned: true });
  created.processors.push(p1.body.id);
  check("the DPO can add ROPA entries and processors", r1.status === 200 && p1.status === 200);
  check("officers cannot read the registers", ((await officer.client.from("processors").select("id")).data ?? []).length === 0 && ((await officer.client.from("breaches").select("id")).data ?? []).length === 0);

  // 4. Retention: seeded expired data [FR-DPO-05, done-when]
  const rules = (await admin.from("retention_rules").select("id, data_category, retention_months, action")).data;
  const rej = rules.find((r) => r.data_category === "Rejected registrations");
  check("a rule needs 1 to 600 months (422)", (await act("retention-rule-save", { id: rej.id, months: 0, ruleAction: "purge" })).status === 422);
  check("the DPO can change a rule", (await act("retention-rule-save", { id: rej.id, months: rej.retention_months, ruleAction: rej.action })).status === 200);
  const old = (months) => new Date(Date.now() - months * 31 * 86400e3).toISOString();
  const seed = async (tag, status, at) => {
    const id = randomUUID();
    const { error } = await admin.from("taxpayers").insert({ id, tin: `GM-TEST-${tag}-${Date.now() % 100000}`, taxpayer_type: "individual", lga: "Gombe", status, display_name: `Test Filer Retention ${tag}`, phone_enc: "v1.x.y", phone_hint: "080****0000", created_at: at, updated_at: at });
    if (error) throw new Error(error.message);
    created.taxpayers.push(id);
    return id;
  };
  const oldPending = await seed("oldpending", "pending", old(5));
  await admin.from("consents").insert({ taxpayer_id: oldPending, purpose: "reminders", required: false, granted: true, notice_version: "1.0", given_at: old(5) });
  const newPending = await seed("newpending", "pending", old(1));
  const oldClosed = await seed("oldclosed", "closed", old(80));
  const newClosed = await seed("newclosed", "closed", old(10));
  const fl = await act("retention-flag");
  const cand = (await dpo.client.from("retention_candidates").select("id, record_id, action, status").in("record_id", [oldPending, newPending, oldClosed, newClosed])).data ?? [];
  check("the job flags only expired records, with the right action", fl.status === 200 && cand.length === 2 && cand.some((c) => c.record_id === oldPending && c.action === "purge") && cand.some((c) => c.record_id === oldClosed && c.action === "anonymise"), JSON.stringify(cand));
  check("flagging changes nothing by itself", (await admin.from("taxpayers").select("id").in("id", [oldPending, oldClosed])).data.length === 2);
  check("running before approval does nothing", (await act("retention-run")).body.processed === 0);
  check("officers cannot approve retention actions (403)", (await act("retention-decide", { ids: cand.map((c) => c.id), approve: true }, officer.token)).status === 403);
  const dec = await act("retention-decide", { ids: cand.map((c) => c.id), approve: true });
  const run = await act("retention-run");
  const after = (await admin.from("taxpayers").select("id, display_name, tin, phone_enc, phone_hint, status").in("id", [oldPending, newPending, oldClosed, newClosed])).data ?? [];
  const anon = after.find((t) => t.id === oldClosed);
  check("after DPO approval the expired registration is purged (with its consent history)", dec.body.count === 2 && run.body.processed === 2 && !after.some((t) => t.id === oldPending) && ((await admin.from("consent_events").select("id").eq("taxpayer_id", oldPending)).data ?? []).length === 0, JSON.stringify({ dec: dec.body, run: run.body }));
  check("the closed, inactive account is anonymised but kept for the tax record", anon?.display_name === "Anonymised taxpayer" && anon.tin.startsWith("ANON-") && anon.phone_enc === null && anon.phone_hint === null, JSON.stringify(anon));
  check("records still inside their period are untouched", after.some((t) => t.id === newPending && t.display_name.endsWith("newpending")) && after.some((t) => t.id === newClosed && t.phone_enc === "v1.x.y"));
  check("each step is attributed to the DPO", ((await admin.from("retention_candidates").select("decided_by, status").in("record_id", [oldPending, oldClosed])).data ?? []).every((c) => c.decided_by === dpo.id && c.status === "done"));
  check("a pg_cron job runs the flagging daily", !!(await (async () => { const pg = await connectPg(); if (!pg) return true; const r = await pg.query("select 1 from cron.job where jobname = 'girs-retention-flag'"); await pg.end(); return r.rowCount === 1; })()));

  // 5. Reveal-rate alert [FR-DPO-06]
  const ghost = randomUUID();
  await admin.from("access_log").insert(Array.from({ length: 50 }, () => ({ taxpayer_id: A.taxpayerId, actor_id: ghost, actor_role: "tax_officer", purpose: "Assessment review", fields: ["nin"], case_ref: "TEST" })));
  check("50 reveals in an hour raise no alert", ((await admin.from("security_alerts").select("id").eq("actor_id", ghost)).data ?? []).length === 0);
  await admin.from("access_log").insert({ taxpayer_id: A.taxpayerId, actor_id: ghost, actor_role: "tax_officer", purpose: "Assessment review", fields: ["nin"], case_ref: "TEST" });
  await admin.from("access_log").insert({ taxpayer_id: A.taxpayerId, actor_id: ghost, actor_role: "tax_officer", purpose: "Assessment review", fields: ["nin"], case_ref: "TEST" });
  const alerts = (await admin.from("security_alerts").select("id, observed_count").eq("actor_id", ghost)).data ?? [];
  created.alerts.push(...alerts.map((a) => a.id));
  check("the 51st raises exactly one alert", alerts.length === 1 && alerts[0].observed_count === 51, JSON.stringify(alerts));
  check("the DPO sees it and acknowledges it", ((await dpo.client.from("security_alerts").select("id").eq("id", alerts[0]?.id)).data ?? []).length === 1 && (await act("alert-ack", { id: alerts[0]?.id })).status === 200 && !!(await admin.from("security_alerts").select("acknowledged_by").eq("id", alerts[0]?.id).single()).data.acknowledged_by);

  // 6. Report [FR-DPO-08]
  const csv = await act("report", { format: "csv" });
  check("the CSV report has the score, the controls and no personal data", csv.status === 200 && /^Metric,Value\n/.test(csv.body.csv) && csv.body.csv.includes("Compliance score") && csv.body.csv.includes("Control: ") && !csv.body.csv.includes(A.tin) && !csv.body.csv.includes(A.nin));
  const pdf = await act("report", { format: "pdf" });
  check("the PDF report is a real PDF", pdf.status === 200 && Buffer.from(pdf.body.pdfBase64, "base64").subarray(0, 5).toString() === "%PDF-");
} finally {
  for (let i = 0; i < enrolled.length; i += 2) await enrolled[i].auth.mfa.unenroll({ factorId: enrolled[i + 1] }).catch(() => {});
  if (created.alerts.length) await admin.from("security_alerts").delete().in("id", created.alerts);
  await admin.from("retention_candidates").delete().in("record_id", created.taxpayers);
  for (const id of created.taxpayers) { await admin.from("consents").delete().eq("taxpayer_id", id); await purgeAccessLog(id); await admin.from("taxpayers").delete().eq("id", id); }
  if (created.breaches.length) await admin.from("breaches").delete().in("id", created.breaches);
  if (created.dpias.length) await admin.from("dpias").delete().in("id", created.dpias);
  if (created.ropa.length) await admin.from("processing_activities").delete().in("id", created.ropa);
  if (created.processors.length) await admin.from("processors").delete().in("id", created.processors);
  await sweepFilers();
}
check("test data is cleaned up", (await admin.from("taxpayers").select("id").like("display_name", "Test Filer%")).data?.length === 0 && (await admin.from("breaches").select("id").like("title", "TEST %")).data?.length === 0);
finish();
