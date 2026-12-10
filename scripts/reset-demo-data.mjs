// Removes the seeded demo records and any leftover synthetic test records, KEEPING every user account and role
// [Rule 10]. Use it to start testing the flows from a clean slate.
//   - demo accounts (*@demo.girs.example): their taxpayer record and all its history (returns, assessments, payments,
//     certificates, objections, requests, consents, notices, exports, access history); the login stays
//   - test records left by interrupted verify/E2E runs ("Test Filer ...", "TEST ..." breaches)
//   - the seeded breach (BR-*-DEMO) and DPIA (DPIA-DEMO)
// Accounts registered through the app with other emails are left alone unless you pass --all-taxpayers.
// The audit log keeps its entries (append-only by design).
// Usage: npm run reset:demo-data [-- --all-taxpayers]   (reads .env.local; needs SUPABASE_DB_PASSWORD)
import { admin, connectPg, purgeAccessLog } from "./lib/live.mjs";

// The append-only history tables need the owner connection; check it first so nothing is half-deleted.
const probe = await connectPg();
if (!probe) { console.error("Cannot reach the database directly (SUPABASE_DB_PASSWORD or network). Nothing was changed."); process.exit(1); }
await probe.end();

const all = process.argv.includes("--all-taxpayers");
const { data: users } = await admin.auth.admin.listUsers({ perPage: 1000 });
const demoIds = new Set((users?.users ?? []).filter((u) => /@demo\.girs\.example$/.test(u.email ?? "")).map((u) => u.id));
const { data: tps } = await admin.from("taxpayers").select("id, tin, user_id, display_name");
const targets = (tps ?? []).filter((t) => all || !t.user_id || demoIds.has(t.user_id) || /^Test Filer/.test(t.display_name));

const must = async (p, what) => { const { error } = await p; if (error) throw new Error(`${what}: ${error.message}`); };
for (const t of targets) {
  const id = t.id;
  for (const b of ["taxpayer-documents", "data-exports"]) {
    const { data: files } = await admin.storage.from(b).list(id);
    if (files?.length) await admin.storage.from(b).remove(files.map((f) => `${id}/${f.name}`));
  }
  const { data: docs } = await admin.from("documents").select("storage_path").eq("taxpayer_id", id);
  if (docs?.length) await admin.storage.from("taxpayer-documents").remove(docs.map((d) => d.storage_path));
  const { data: pays } = await admin.from("payments").select("reference").eq("taxpayer_id", id);
  if (pays?.length) await must(admin.from("payment_events").delete().in("payment_reference", pays.map((p) => p.reference)), "payment events");
  for (const tbl of ["objections", "payments", "tccs", "assessments", "documents", "returns", "dsr_requests", "notification_preferences", "consents", "notices", "retention_candidates"]) {
    await must(admin.from(tbl).delete().eq(tbl === "retention_candidates" ? "record_id" : "taxpayer_id", id), tbl);
  }
  await admin.from("business_agents").delete().eq("business_taxpayer_id", id);
  await purgeAccessLog(id); // access_log and consent_events are append-only; removed for synthetic records only
  await must(admin.from("taxpayers").delete().eq("id", id), "taxpayer");
  if (t.user_id && demoIds.has(t.user_id)) await admin.from("profiles").update({ full_name: null }).eq("id", t.user_id);
  console.log(`removed taxpayer record ${t.tin} (${t.display_name})${t.user_id ? "; account kept" : ""}`);
}

const b = await admin.from("breaches").delete().or("reference.like.BR-%-DEMO,title.like.TEST %,title.like.E2E %").select("reference");
const d = await admin.from("dpias").delete().or("reference.eq.DPIA-DEMO,project.like.TEST %").select("reference");
console.log(`removed ${b.data?.length ?? 0} breach(es) and ${d.data?.length ?? 0} DPIA(s)`);
console.log(`kept ${users?.users.length ?? 0} accounts and their roles`);
