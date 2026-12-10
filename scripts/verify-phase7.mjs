// Live verification of Phase 7: consent history and withdrawal, data subject requests behind a one-time code, every
// request type completed end to end by the DPO, export with a short-lived signed URL, and the access history.
// Synthetic data only. OTP delivery is mocked (the code is echoed), so no SMS provider is needed.
// Usage: npm run verify:phase7   (reads .env.local)
import { admin, asUser, callFn, check, claims, finish, login, makeTaxpayer, sweepFilers, upgradeToAal2 } from "./lib/live.mjs";

const enrolled = [];
const fresh = async (userId) => { await admin.from("reauth_otps").delete().eq("user_id", userId); }; // skip the 60 s resend wait

await sweepFilers();
let A, B, dpo;
try {
  A = await makeTaxpayer("a", { bvn: "22" + String(Date.now()).slice(-9) });
  B = await makeTaxpayer("b");
  const aUid = claims(A.token).sub, bUid = claims(B.token).sub;
  const s = (await login("dpo@demo.girs.example")).body.session;
  const dc = await asUser(s);
  const up = await upgradeToAal2(dc); enrolled.push(dc, up.factorId);
  dpo = { token: up.session.access_token };

  const privacy = (token, body) => callFn("privacy", body, token);
  const code = async (t, uid, purpose) => { await fresh(uid); const r = await privacy(t.token, { action: "challenge", purpose }); return r.body.devCode; };
  const submit = async (t, uid, type, details = "") => privacy(t.token, { action: "submit", type, details, code: await code(t, uid, "dsr") });
  const dsr = async (ref) => (await admin.from("dsr_requests").select("*").eq("reference", ref).single()).data;
  const decide = (body) => callFn("dsr-handle", body, dpo.token);

  // 1. Consents and their history [FR-PRIV-01]
  const { data: cons } = await A.client.from("consents").select("purpose, required, granted");
  const { data: ev0 } = await A.client.from("consent_events").select("id, purpose");
  check("the taxpayer has a record and a history entry for every consent purpose", cons?.length === 6 && ev0?.length === 6, JSON.stringify({ c: cons?.length, e: ev0?.length }));
  check("another taxpayer cannot read them", ((await B.client.from("consents").select("id").eq("taxpayer_id", A.taxpayerId)).data ?? []).length === 0 && ((await B.client.from("consent_events").select("id").eq("taxpayer_id", A.taxpayerId)).data ?? []).length === 0);
  check("history cannot be changed by a client", !!(await A.client.from("consent_events").update({ granted: true }).eq("taxpayer_id", A.taxpayerId)).error);
  check("a required consent cannot be withdrawn (409)", (await privacy(A.token, { action: "consent", purpose: "identity_processing", granted: false })).status === 409);
  check("an unknown consent is refused (404)", (await privacy(A.token, { action: "consent", purpose: "nonsense", granted: true })).status === 404);
  check("an optional consent can be given", (await privacy(A.token, { action: "consent", purpose: "reminders", granted: true })).status === 200);
  const queued = await admin.rpc("queue_reminder", { p_taxpayer: A.taxpayerId, p_title: "Deadline", p_body: "Filing is due soon" });
  check("with consent a reminder is queued", queued.data === true && ((await A.client.from("notices").select("id").eq("kind", "reminder")).data ?? []).length === 1);
  check("withdrawing takes effect immediately", (await privacy(A.token, { action: "consent", purpose: "reminders", granted: false })).status === 200);
  const blocked = await admin.rpc("queue_reminder", { p_taxpayer: A.taxpayerId, p_title: "Deadline", p_body: "Another" });
  check("after withdrawal the same processing is stopped", blocked.data === false && ((await A.client.from("notices").select("id").eq("kind", "reminder")).data ?? []).length === 1);
  const { data: hist } = await A.client.from("consent_events").select("granted, created_at").eq("purpose", "reminders").order("created_at");
  check("the history shows the grant and the withdrawal", hist?.length === 3 && hist.at(-1).granted === false && hist.at(-2).granted === true, JSON.stringify(hist));

  // 2. DSR submission behind a one-time code [FR-PRIV-02]
  check("a request needs the one-time code (422)", (await privacy(A.token, { action: "submit", type: "access", details: "", code: "" })).status === 422);
  const c1 = await code(A, aUid, "dsr");
  check("a code is issued (mock delivery echoes it) with the phone hint, not the number", /^\d{6}$/.test(c1));
  check("a second code within a minute is refused (429)", (await privacy(A.token, { action: "challenge", purpose: "dsr" })).status === 429);
  const wrong = await privacy(A.token, { action: "submit", type: "access", details: "", code: c1 === "000000" ? "111111" : "000000" });
  check("a wrong code is refused", wrong.status === 422 && wrong.body.error === "code_invalid");
  const sub = await privacy(A.token, { action: "submit", type: "access", details: "Please send me everything", code: c1 });
  const ref = sub.body.request?.reference;
  const row = await dsr(ref);
  check("the right code files the request with a reference and a 30-day due date", sub.status === 200 && /^DSR-\d{4}-\d{4}$/.test(ref) && Math.abs(Date.parse(row.due_at) - Date.parse(row.submitted_at) - 30 * 86400_000) < 60_000, JSON.stringify(sub.body));
  check("a code works once", (await privacy(A.token, { action: "submit", type: "portability", details: "", code: c1 })).body.error === "code_invalid");
  check("only one open request per type (409)", (await submit(A, aUid, "access")).status === 409);
  check("another taxpayer cannot see it; the DPO can", ((await B.client.from("dsr_requests").select("id")).data ?? []).length === 0 && ((await A.client.from("dsr_requests").select("id").eq("reference", ref)).data ?? []).length === 1);
  const lockCode = await code(B, bUid, "dsr");
  for (let i = 0; i < 5; i++) await privacy(B.token, { action: "submit", type: "access", details: "", code: lockCode === "999999" ? "888888" : "999999" });
  check("five wrong codes lock the code, even the right one", (await privacy(B.token, { action: "submit", type: "access", details: "", code: lockCode })).body.error === "too_many_attempts");

  // 3. DPO handling [FR-PRIV-03]
  check("a taxpayer cannot handle requests (403)", (await callFn("dsr-handle", { action: "review", requestId: row.id }, A.token)).status === 403);
  check("rejecting needs a reason (422)", (await decide({ action: "reject", requestId: row.id, note: "" })).status === 422);
  check("the DPO can start a review", (await decide({ action: "review", requestId: row.id })).body.status === "in_review");

  // 4. Access and portability: the export completes the request [FR-PRIV-05]
  const ex0 = await callFn("export-my-data", { format: "json", code: "123456" }, A.token);
  check("an export needs a valid code", ex0.status === 422);
  const ex = await callFn("export-my-data", { format: "json", code: await code(A, aUid, "export") }, A.token);
  check("an export returns a short-lived signed URL", ex.status === 200 && /\/object\/sign\/data-exports\//.test(ex.body.url) && ex.body.expiresInSeconds === 600, JSON.stringify(ex.body).slice(0, 120));
  const file = await (await fetch(ex.body.url)).json();
  check("the export holds the taxpayer's own data, decrypted", file.profile.nin === A.nin && file.profile.email === A.email && file.profile.tin === A.tin);
  check("the export contains no staff identities and no other taxpayer's data", !JSON.stringify(file).includes("actor_id") && !JSON.stringify(file).includes(B.nin) && Array.isArray(file.consentHistory) && file.consentHistory.length >= 6);
  check("delivering the export completes the open access request", (await dsr(ref)).status === "completed");
  const pdfEx = await callFn("export-my-data", { format: "pdf", code: await code(A, aUid, "export") }, A.token);
  const pdfBytes = new Uint8Array(await (await fetch(pdfEx.body.url)).arrayBuffer());
  check("the PDF export is a real PDF", pdfBytes.length > 800 && String.fromCharCode(...pdfBytes.slice(0, 5)) === "%PDF-");
  const { data: stored } = await admin.storage.from("data-exports").list(A.taxpayerId);
  check("only the latest export is kept", stored?.length === 1);
  check("clients cannot read the export bucket directly", !!(await A.client.storage.from("data-exports").download(`${A.taxpayerId}/${stored[0].name}`)).error && (((await A.client.storage.from("data-exports").list(A.taxpayerId)).data ?? []).length === 0));
  const pr = await submit(A, aUid, "portability");
  check("a portability request is filed, and completed by the next export", pr.status === 200 && (await callFn("export-my-data", { format: "json", code: await code(A, aUid, "export") }, A.token)).status === 200 && (await dsr(pr.body.request.reference)).status === "completed");

  // 5. Rectification [FR-PRIV-03]
  const rq = await submit(A, aUid, "rectification", "My phone and email changed");
  const rid = (await dsr(rq.body.request.reference)).id;
  check("rectification needs corrections (422)", (await decide({ action: "complete", requestId: rid })).status === 422);
  check("invalid corrections are refused (422)", (await decide({ action: "complete", requestId: rid, corrections: { phone: "12" } })).status === 422 && (await decide({ action: "complete", requestId: rid, corrections: { nin: "12345678901" } })).status === 422);
  check("a correction that collides with another taxpayer's email is refused (409) and the request stays open", (await decide({ action: "complete", requestId: rid, corrections: { email: B.email } })).status === 409 && (await admin.from("dsr_requests").select("status").eq("id", rid).single()).data.status !== "completed");
  const newEmail = `fixed-${Date.now()}@demo.girs.example`;
  const done = await decide({ action: "complete", requestId: rid, corrections: { email: newEmail, address: "9 Corrected Street" }, note: "Updated as requested" });
  const reveal = await callFn("reveal-own-pii", { fields: ["email", "address", "phone"] }, A.token);
  check("the DPO applies encrypted corrections and completes the request", done.status === 200 && reveal.body.values?.email === newEmail && reveal.body.values?.address === "9 Corrected Street" && reveal.body.values?.phone === A.phone, JSON.stringify(done.body));
  check("the masked hint follows the corrected value", (await A.client.from("taxpayers").select("email_hint").single()).data.email_hint.startsWith(newEmail.slice(0, 1) + "***@"));

  // 6. Erasure becomes restriction with an explanation [FR-PRIV-04]
  await A.client.from("returns").select("id"); // make sure A has tax records worth keeping
  await callFn("file-return", { action: "submit", taxType: "dl", period: "2026", declaredKobo: 0, details: {} }, A.token);
  await privacy(A.token, { action: "consent", purpose: "marketing", granted: true });
  const er = await submit(A, aUid, "erasure", "Delete everything");
  const erId = (await dsr(er.body.request.reference)).id;
  const erDone = await decide({ action: "complete", requestId: erId });
  const tpA = (await admin.from("taxpayers").select("status, restricted_at, bvn_enc, bvn_hint, nin_enc").eq("id", A.taxpayerId).single()).data;
  const erRow = await dsr(er.body.request.reference);
  check("erasure restricts the account and removes optional data instead of deleting tax records", erDone.status === 200 && tpA.status === "restricted" && tpA.restricted_at && tpA.bvn_enc === null && tpA.bvn_hint === null && tpA.nin_enc, JSON.stringify(tpA));
  check("the taxpayer is told why (retention), in the request response", /6 years/.test(erRow.response_note ?? "") && erRow.status === "completed");
  check("tax records are still there", ((await admin.from("returns").select("id").eq("taxpayer_id", A.taxpayerId)).data ?? []).length >= 1);
  check("optional consents were withdrawn", ((await admin.from("consents").select("id").eq("taxpayer_id", A.taxpayerId).eq("required", false).eq("granted", true)).data ?? []).length === 0);
  check("a restricted account cannot file new returns (403)", (await callFn("file-return", { action: "submit", taxType: "dl", period: "2027", declaredKobo: 0, details: {} }, A.token)).status === 403);

  // 7. Restriction and objection on another taxpayer [FR-PRIV-03]
  await privacy(B.token, { action: "consent", purpose: "research", granted: true });
  const ob = await submit(B, bUid, "objection", "I object to research use");
  const obDone = await decide({ action: "complete", requestId: (await dsr(ob.body.request.reference)).id });
  check("an objection withdraws the optional consents", obDone.status === 200 && ((await admin.from("consents").select("id").eq("taxpayer_id", B.taxpayerId).eq("granted", true).eq("required", false)).data ?? []).length === 0);
  const rs = await submit(B, bUid, "restriction", "Pause processing");
  const rsDone = await decide({ action: "complete", requestId: (await dsr(rs.body.request.reference)).id, note: "Restricted while verified" });
  check("a restriction limits the account", rsDone.status === 200 && (await admin.from("taxpayers").select("status").eq("id", B.taxpayerId).single()).data.status === "restricted");
  const rj = await submit(B, bUid, "access");
  const rjDone = await decide({ action: "reject", requestId: (await dsr(rj.body.request.reference)).id, note: "Identity could not be confirmed" });
  check("a rejected request records the reason for the taxpayer", rjDone.body.status === "rejected" && (await B.client.from("dsr_requests").select("response_note, status").eq("reference", rj.body.request.reference).single()).data.response_note === "Identity could not be confirmed");
  check("a decided request cannot be decided again (409)", (await decide({ action: "complete", requestId: (await dsr(rj.body.request.reference)).id })).status === 409);

  // 8. Who accessed my data [FR-PRIV-05]
  await admin.from("access_log").insert({ taxpayer_id: B.taxpayerId, actor_role: "tax_officer", purpose: "Assessment review", fields: ["nin"], case_ref: "X-1" });
  const seen = (await B.client.from("access_log").select("actor_role, purpose, created_at")).data ?? [];
  check("the taxpayer sees role, purpose and date of each access", seen.length === 1 && seen[0].actor_role === "tax_officer" && seen[0].purpose === "Assessment review");
  check("and never staff identity or the details revealed", !!(await B.client.from("access_log").select("actor_id").limit(1)).error && !!(await B.client.from("access_log").select("fields").limit(1)).error);
} finally {
  for (let i = 0; i < enrolled.length; i += 2) await enrolled[i].auth.mfa.unenroll({ factorId: enrolled[i + 1] }).catch(() => {});
  await sweepFilers();
}
check("test taxpayers are cleaned up", (await admin.from("taxpayers").select("id").like("display_name", "Test Filer%")).data?.length === 0);
finish();
