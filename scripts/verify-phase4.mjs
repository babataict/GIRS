// Live verification of Phase 4: tax rules and estimates, filing, documents, PAYE schedules, self-reveal and
// admin rule editing, against the linked project. Synthetic data only; everything created is removed.
// Usage: npm run verify:phase4   (reads .env.local; SUPABASE_DB_PASSWORD enables the rule-restore step)
import { admin, anonClient, asUser, callFn, check, claims, connectPg, finish, login, makeTaxpayer, sweepFilers, upgradeToAal2 } from "./lib/live.mjs";

const bytes = (s) => new TextEncoder().encode(s);
const PDF = bytes("%PDF-1.4\n% synthetic test file\n");
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const EICAR = bytes("X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*");
const BUCKET = "taxpayer-documents";
const denied = (r) => !!r.error;

async function upload(t, content, { name = "file", mime, docType = "supporting", size = content.length } = {}) {
  const req = await callFn("documents", { action: "request-upload", filename: name, mime, size, docType }, t.token);
  if (!req.body.ok) return { req };
  let put;
  for (let i = 1; i <= 4; i++) { // transient network errors only
    put = await t.client.storage.from(BUCKET).uploadToSignedUrl(req.body.path, req.body.token, new Blob([content], { type: mime }), { contentType: mime });
    if (!put.error || !/fetch failed|timeout|network/i.test(String(put.error.message))) break;
    await new Promise((r) => setTimeout(r, 1500 * i));
  }
  const confirm = await callFn("documents", { action: "confirm-upload", documentId: req.body.documentId }, t.token);
  return { req, put, confirm };
}

await sweepFilers();
let A, B, adminRule;
const snapshot = [];
const enrolled = [];
try {
  A = await makeTaxpayer("a");
  B = await makeTaxpayer("b");

  // 1. Tax rules are public and templates are labelled as such [FR-ADM-05]
  const anon = anonClient();
  const rules = await anon.from("tax_rules").select("id, tax_type_id, rate_bps, flat_amount_kobo, threshold_kobo, is_template, label");
  const byType = Object.fromEntries((rules.data ?? []).map((r) => [r.tax_type_id, r]));
  check("template rules exist for all five tax types and are flagged as templates", ["paye", "da", "wht", "dl", "bpl"].every((t) => byType[t]?.is_template === true), JSON.stringify(rules.data));

  // 2. Estimates are computed in the database [FR-FILE-02]
  const est = async (type, base) => (await anon.rpc("estimate_liability", { p_tax_type: type, p_base_kobo: base })).data?.[0];
  const wht = await est("wht", 100_000_000);
  check("withholding tax: 10% of ₦1,000,000 is ₦100,000 (exact kobo)", wht?.estimated_kobo === 10_000_000 && wht.is_template === true, JSON.stringify(wht));
  check("direct assessment applies the threshold: 15% of (₦2,000,000 - ₦800,000)", (await est("da", 200_000_000))?.estimated_kobo === 18_000_000);
  check("income below the threshold gives zero tax", (await est("da", 50_000_000))?.estimated_kobo === 0);
  check("flat levies ignore the base", (await est("dl", 0))?.estimated_kobo === 200_000 && (await est("bpl", 0))?.estimated_kobo === 2_500_000);
  check("negative bases return no estimate", (await anon.rpc("estimate_liability", { p_tax_type: "wht", p_base_kobo: -1 })).data?.length === 0);

  // 3. Filing: draft, update, submit [FR-FILE-01..03]
  const draftBody = { action: "save", taxType: "da", period: "2026", declaredKobo: 200_000_000, details: { reliefs_kobo: 20_000_000, notes: "synthetic" } };
  const d1 = await callFn("file-return", draftBody, A.token);
  check("a draft is saved with a server-computed estimate (15% of ₦1.8m after ₦200k reliefs - ₦800k threshold)", d1.status === 200 && d1.body.return.status === "draft" && d1.body.return.estimated_kobo === 15_000_000 && d1.body.return.estimate_is_template === true, JSON.stringify(d1.body));
  const retId = d1.body.return?.id;
  const d2 = await callFn("file-return", { ...draftBody, returnId: retId, declaredKobo: 300_000_000, details: { reliefs_kobo: 0 } }, A.token);
  check("a draft can be edited and the estimate follows", d2.body.return?.estimated_kobo === 33_000_000, JSON.stringify(d2.body));
  const sub = await callFn("file-return", { ...draftBody, action: "submit", returnId: retId, declaredKobo: 300_000_000, details: { reliefs_kobo: 0 } }, A.token);
  check("submitting issues an acknowledgement number", sub.status === 200 && sub.body.return.status === "submitted" && /^ACK-\d{4}-\d{6}$/.test(sub.body.return.ack_number), JSON.stringify(sub.body));
  check("a submitted return cannot be edited (409)", (await callFn("file-return", { ...draftBody, returnId: retId }, A.token)).status === 409);
  const again = await callFn("file-return", { ...draftBody, action: "submit" }, A.token);
  check("the same period cannot be filed twice (409)", again.status === 409 && again.body.error === "already_filed", JSON.stringify(again.body));
  const mine = await A.client.from("returns").select("id, status, declared_kobo, ack_number");
  check("the taxpayer reads their own returns with exact kobo amounts", mine.data?.some((r) => r.id === retId && r.declared_kobo === 300_000_000 && r.status === "submitted"));
  check("another taxpayer sees none of them", (await B.client.from("returns").select("id")).data?.length === 0);
  check("a taxpayer cannot write returns directly", denied(await A.client.from("returns").update({ declared_kobo: 1 }).eq("id", retId)) && denied(await A.client.from("returns").insert({ taxpayer_id: A.taxpayerId, tax_type_id: "da", period_label: "x" })));
  check("floats and negatives are rejected (422)", (await callFn("file-return", { ...draftBody, declaredKobo: 10.5 }, A.token)).status === 422 && (await callFn("file-return", { ...draftBody, declaredKobo: -1 }, A.token)).status === 422);
  check("filing requires sign-in, and only taxpayers may file", (await callFn("file-return", draftBody)).status === 401 && (await callFn("file-return", draftBody, (await login("officer@demo.girs.example")).body.session.access_token)).status === 403);
  check("another taxpayer cannot edit someone else's draft", (await callFn("file-return", { ...draftBody, returnId: d1.body.return.id, period: "2027" }, B.token)).status === 409);

  // 4. Documents [SR-12]
  const up = await upload(A, PDF, { name: "../../receipt.pdf", mime: "application/pdf" });
  check("a PDF uploads through a signed URL and is verified clean", up.req.body.ok && !up.put.error && up.confirm.body.scanStatus === "clean", JSON.stringify({ r: up.req.body, p: up.put?.error, c: up.confirm?.body }));
  const { data: docRow } = await admin.from("documents").select("*").eq("id", up.req.body.documentId).single();
  check("the storage path is random and holds no file name; the SHA-256 is recorded", !docRow.storage_path.includes("receipt") && /^[0-9a-f-]{36}\/[0-9a-f-]{36}$/.test(docRow.storage_path) && /^[0-9a-f]{64}$/.test(docRow.sha256) && docRow.original_name === "receipt.pdf");
  const disguised = await upload(A, PNG, { name: "invoice.pdf", mime: "application/pdf" });
  check("a PNG disguised as a PDF is rejected and removed", disguised.confirm.status === 422 && disguised.confirm.body.error === "file_type_mismatch" && (await admin.storage.from(BUCKET).download(disguised.req.body.path)).error !== null);
  const virus = await upload(A, EICAR, { name: "x.csv", mime: "text/csv" });
  check("the scan hook flags the EICAR test file and deletes it", virus.confirm.status === 422 && virus.confirm.body.error === "infected_file" && (await admin.storage.from(BUCKET).download(virus.req.body.path)).error !== null);
  check("unsupported types and oversize files are refused before upload", (await callFn("documents", { action: "request-upload", filename: "a.exe", mime: "application/x-msdownload", size: 10, docType: "supporting" }, A.token)).status === 422 && (await callFn("documents", { action: "request-upload", filename: "big.pdf", mime: "application/pdf", size: 6 * 1024 * 1024, docType: "supporting" }, A.token)).status === 422);
  const dl = await callFn("documents", { action: "download", documentId: up.req.body.documentId }, A.token);
  const fetched = dl.body.url ? new Uint8Array(await (await fetch(dl.body.url)).arrayBuffer()) : null;
  check("the owner can download through a 60-second signed URL", dl.status === 200 && fetched && new TextDecoder().decode(fetched).startsWith("%PDF-"));
  check("another taxpayer cannot download it (404)", (await callFn("documents", { action: "download", documentId: up.req.body.documentId }, B.token)).status === 404);
  check("clients have no direct storage access (list, download, upload, anonymous)", denied(await A.client.storage.from(BUCKET).download(docRow.storage_path)) && ((await A.client.storage.from(BUCKET).list(A.taxpayerId)).data ?? []).length === 0 && denied(await B.client.storage.from(BUCKET).upload(`${B.taxpayerId}/direct`, new Blob([PDF]))) && denied(await anonClient().storage.from(BUCKET).download(docRow.storage_path)));
  check("document metadata is visible to its owner only", (await A.client.from("documents").select("id")).data?.length >= 1 && (await B.client.from("documents").select("id")).data?.length === 0);

  // 5. PAYE schedule upload [FR-FILE-05]
  const csv = "employee_ref,gross_naira\nE001,150000.50\nE002,200000\nE003,99999.50\n";
  const sched = await upload(A, bytes(csv), { name: "schedule.csv", mime: "text/csv", docType: "paye_schedule" });
  const payeSub = await callFn("file-return", { action: "submit", taxType: "paye", period: "October 2026", declaredKobo: 0, payeDocumentId: sched.req.body.documentId }, A.token);
  check("a PAYE schedule sets the declared total and employee count from the file", payeSub.status === 200 && payeSub.body.return.estimated_kobo === 4_500_000 /* 10% of ₦450,000 = ₦45,000 */, JSON.stringify(payeSub.body));
  const { data: payeRow } = await admin.from("returns").select("declared_kobo, details").eq("id", payeSub.body.return.id).single();
  check("the stored return reflects the schedule (₦450,000 across 3 employees)", payeRow.declared_kobo === 45_000_000 && payeRow.details.employee_count === 3);
  const badCsv = await upload(A, bytes("employee_ref,gross_naira\n=cmd,5\nE2,-1\n"), { name: "bad.csv", mime: "text/csv", docType: "paye_schedule" });
  const badSub = await callFn("file-return", { action: "submit", taxType: "paye", period: "November 2026", declaredKobo: 0, payeDocumentId: badCsv.req.body.documentId }, A.token);
  check("a schedule with formula injection or negatives is rejected with row errors (422)", badSub.status === 422 && badSub.body.error === "schedule_invalid" && badSub.body.errors.length >= 2, JSON.stringify(badSub.body));
  check("another taxpayer cannot use someone else's schedule", (await callFn("file-return", { action: "save", taxType: "paye", period: "December 2026", declaredKobo: 0, payeDocumentId: sched.req.body.documentId }, B.token)).status === 422);

  // 6. Self-reveal of own PII is logged [FR-PROF-02]
  const rev = await callFn("reveal-own-pii", { fields: ["nin", "email"] }, A.token);
  check("a taxpayer can reveal their own NIN and email", rev.status === 200 && rev.body.values.nin === A.nin && rev.body.values.email === A.email, JSON.stringify(rev.body));
  const { data: logRow } = await admin.from("access_log").select("*").eq("taxpayer_id", A.taxpayerId);
  check("the reveal is in the access log with field names only, never values", logRow.length === 1 && logRow[0].purpose === "Self-service view" && logRow[0].fields.join() === "nin,email" && !JSON.stringify(logRow).includes(A.nin));
  const seen = await A.client.from("access_log").select("purpose, actor_role");
  check("the taxpayer can see the entry by role and purpose, but not staff identity or field names", seen.data?.length === 1 && seen.data[0].actor_role === "taxpayer" && seen.data[0].purpose === "Self-service view" && denied(await A.client.from("access_log").select("actor_id")) && denied(await A.client.from("access_log").select("fields")));
  check("nobody else sees it, and reveal rejects unknown fields and anonymous callers", (await B.client.from("access_log").select("id")).data?.length === 0 && (await callFn("reveal-own-pii", { fields: ["password"] }, A.token)).status === 400 && (await callFn("reveal-own-pii", { fields: ["nin"] })).status === 401);
  check("another taxpayer's reveal returns their own data only", (await callFn("reveal-own-pii", { fields: ["nin"] }, B.token)).body.values?.nin === B.nin);

  // 7. Admin tax-rule configuration [FR-ADM-05]
  const tpAdmin = await callFn("admin-tax-rules", { taxType: "dl", effectiveFrom: "2026-01-01", flatKobo: 1 }, A.token);
  check("a taxpayer cannot change tax rules (403)", tpAdmin.status === 403);
  const adminSession = (await login("admin@demo.girs.example")).body.session;
  const adminClient = await asUser(adminSession);
  const noMfa = await callFn("admin-tax-rules", { taxType: "dl", effectiveFrom: "2026-01-01", flatKobo: 1 }, adminSession.access_token);
  check("a system admin without MFA cannot change tax rules (403)", noMfa.status === 403);
  const up2 = await upgradeToAal2(adminClient); enrolled.push(adminClient, up2.factorId);
  const adminToken = up2.session.access_token;
  const adminId = claims(adminToken).sub;
  adminRule = byType["dl"]; snapshot.push(adminRule);
  const overlap = await callFn("admin-tax-rules", { taxType: "dl", effectiveFrom: "2026-06-01", flatKobo: 999 }, adminToken);
  check("an overlapping rule is rejected (409)", overlap.status === 409 && overlap.body.error === "overlaps_existing_rule", JSON.stringify(overlap.body));
  check("a rule with no rate and no flat amount is rejected (422)", (await callFn("admin-tax-rules", { taxType: "dl", effectiveFrom: "2030-01-01" }, adminToken)).status === 422);
  const { data: before } = await admin.from("tax_rules").select("*").eq("id", adminRule.id).single();
  const edit = await callFn("admin-tax-rules", { id: adminRule.id, taxType: "dl", effectiveFrom: before.effective_from, flatKobo: 300_000, label: "Development Levy 2026", note: "Set by verify script" }, adminToken);
  check("an admin with MFA can change a rule", edit.status === 200 && edit.body.ok, JSON.stringify(edit.body));
  const after = await anon.rpc("estimate_liability", { p_tax_type: "dl", p_base_kobo: 0 });
  check("the new rate takes effect immediately and the template flag is cleared", after.data?.[0]?.estimated_kobo === 300_000 && after.data[0].is_template === false);
  const { data: aud } = await admin.from("audit_log").select("actor_id, actor_role, action, changed_columns").eq("table_name", "tax_rules").eq("record_id", adminRule.id).order("seq", { ascending: false }).limit(1);
  check("the audit log attributes the change to the acting admin", aud?.[0]?.actor_id === adminId && aud[0].action === "UPDATE" && aud[0].changed_columns.includes("flat_amount_kobo"), JSON.stringify(aud));
  check("system admins still cannot read taxpayer returns", (await adminClient.from("returns").select("id")).data?.length === 0);
} finally {
  for (let i = 0; i < enrolled.length; i += 2) await enrolled[i].auth.mfa.unenroll({ factorId: enrolled[i + 1] }).catch(() => {});
  // Restore the template rule exactly as it was (owner connection, so the template flag comes back too).
  const pgc = await connectPg().catch(() => null);
  if (pgc && snapshot[0]) {
    const s = snapshot[0];
    await pgc.query("update public.tax_rules set rate_bps=$2, flat_amount_kobo=$3, threshold_kobo=$4, is_template=$5, label=$6, note=$7, updated_by=null where id=$1", [s.id, s.rate_bps, s.flat_amount_kobo, s.threshold_kobo, s.is_template, s.label, "TEMPLATE placeholder, not an official rate. Replace in Tax rules."]);
    const r = await pgc.query("select flat_amount_kobo, is_template from public.tax_rules where id=$1", [s.id]);
    check("the template rule was restored after the test", r.rows[0].flat_amount_kobo === "200000" || Number(r.rows[0].flat_amount_kobo) === 200000 ? r.rows[0].is_template === true : false);
    await pgc.end();
  } else if (snapshot[0]) {
    console.log("WARN  SUPABASE_DB_PASSWORD not set: the 'dl' template rule was left as edited by this script");
  }
  await sweepFilers();
}
check("test taxpayers are cleaned up", (await admin.from("taxpayers").select("id").like("display_name", "Test Filer%")).data?.length === 0);
finish();
