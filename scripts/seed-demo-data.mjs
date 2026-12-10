// Seeds SYNTHETIC demo data for the capstone defence [Rule 10]. Run after `npm run seed:demo`.
// The demo taxpayer (taxpayer@demo.girs.example) gets a verified taxpayer record with encrypted PII and a small history:
//   2024 Direct Assessment  - assessed, paid, receipt issued
//   2025 Direct Assessment  - assessed, unpaid (pay it in the demo, then request a TCC)
//   2026 Direct Assessment  - submitted, waiting in the Gombe officer's queue
// plus one rights request for the DPO, one breach detected 20 hours ago and one draft DPIA.
// Idempotent: nothing is added if the demo taxpayer already has a record. Never use real people's data here.
// Usage: npm run seed:demo-data   (reads .env.local; needs the PII_* keys that the Edge Functions use)
import { admin } from "./lib/live.mjs";
import { createPiiCrypto, hintFor, loadKeyRing } from "../supabase/functions/_shared/crypto.ts";
import { generateTin } from "../supabase/functions/_shared/tin.ts";

const pii = createPiiCrypto(loadKeyRing((n) => process.env[n]));
const findUser = async (email) => {
  for (let page = 1; page < 50; page++) {
    const { data } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    const hit = data?.users.find((u) => u.email === email);
    if (hit) return hit.id;
    if (!data || data.users.length < 200) return null;
  }
  return null;
};
const must = (r, what) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; };

const tpUser = await findUser("taxpayer@demo.girs.example");
const officer = await findUser("officer@demo.girs.example");
if (!tpUser || !officer) { console.error("Run `npm run seed:demo` first."); process.exit(1); }
const { data: existing } = await admin.from("taxpayers").select("id, tin").eq("user_id", tpUser).maybeSingle();
if (existing) { console.log(`Demo taxpayer already seeded (TIN ${existing.tin}). Nothing to do.`); process.exit(0); }

const person = { nin: "90000000017", phone: "08000000017", email: "taxpayer@demo.girs.example", dob: "1988-04-12", address: "17 Synthetic Avenue, Gombe" };
const enc = {};
for (const [f, v] of Object.entries(person)) {
  enc[`${f}_enc`] = await pii.encrypt(f, v);
  enc[`${f}_hint`] = hintFor(f, v);
  if (f === "nin" || f === "phone" || f === "email") enc[`${f}_bidx`] = await pii.blindIndex(f, v);
}
const year = new Date().getFullYear();
const tp = must(await admin.from("taxpayers").insert({
  user_id: tpUser, tin: generateTin(year), taxpayer_type: "individual", lga: "Gombe", status: "active", display_name: "Demo Taxpayer", ...enc,
}).select("id, tin").single(), "taxpayer");
await admin.from("profiles").update({ full_name: "Demo Taxpayer" }).eq("id", tpUser);
const { data: notice } = await admin.from("privacy_notice_versions").select("version").eq("is_current", true).single();
const { data: purposes } = await admin.from("consent_purposes").select("key, required");
must(await admin.from("consents").insert(purposes.map((p) => ({
  taxpayer_id: tp.id, purpose: p.key, required: p.required, granted: p.required || p.key === "reminders", notice_version: notice.version,
  given_at: p.required || p.key === "reminders" ? new Date().toISOString() : null,
}))), "consents");

const ret = async (period, status, declared) => must(await admin.from("returns").insert({
  taxpayer_id: tp.id, tax_type_id: "da", period_label: period, declared_kobo: declared, status, details: { reliefs_kobo: 0 },
  submitted_at: new Date().toISOString(), ack_number: `ACK-${year}-${String(Math.floor(Math.random() * 900000) + 100000)}`,
  estimated_kobo: Math.round(Math.max(0, declared - 80_000_000) * 0.15), estimate_is_template: true, assigned_officer: status === "submitted" ? null : officer,
}).select("id").single(), `return ${period}`);
const asm = async (r, period, amount, status) => must(await admin.from("assessments").insert({
  reference: `ASM-${String(year).slice(2)}-${Math.floor(Math.random() * 90000) + 10000}`, taxpayer_id: tp.id, return_id: r.id, tax_type_id: "da",
  period_label: period, amount_kobo: amount, due_date: `${year}-12-31`, status, created_by: officer, proposed_by: officer, issued_at: new Date().toISOString(),
}).select("id, reference").single(), `assessment ${period}`);

const r24 = await ret(String(year - 2), "assessed", 250_000_000);
const a24 = await asm(r24, String(year - 2), 25_500_000, "assessed");
const payRef = `GIRS-PAY-${String(Date.now()).slice(-8)}`;
must(await admin.rpc("create_payment", { p_actor: tpUser, p_assessment: a24.id, p_method: "bank_transfer", p_reference: payRef }), "payment");
must(await admin.rpc("confirm_payment", { p_reference: payRef, p_amount_kobo: 25_500_000, p_gateway_ref: `seed-${payRef}`, p_channel: "bank_transfer", p_event_key: `seed:${payRef}`, p_via: "webhook" }), "confirm");
const r25 = await ret(String(year - 1), "assessed", 300_000_000);
await asm(r25, String(year - 1), 33_000_000, "assessed");
await ret(String(year), "submitted", 320_000_000);

must(await admin.from("dsr_requests").insert({ reference: `DSR-${year}-${Math.floor(Math.random() * 9000) + 1000}`, taxpayer_id: tp.id, request_type: "access", details: "Please send me a copy of my records." }), "dsr");
must(await admin.from("breaches").insert({
  reference: `BR-${year}-DEMO`, title: "Demo: misdirected notice email", description: "A notice email was sent to the wrong address (synthetic scenario).",
  detected_at: new Date(Date.now() - 20 * 3600e3).toISOString(), severity: "medium", records_affected: 1, data_categories: "Name, TIN",
  ndpc_draft: "Draft generated when logged through the console. Log a new breach in the demo to see the full draft.",
}), "breach");
must(await admin.from("dpias").insert({ reference: "DPIA-DEMO", project: "Online payments through Paystack", owner_unit: "Revenue Operations", risk: "medium" }), "dpia");

console.log(`Seeded demo taxpayer ${tp.tin} (taxpayer@demo.girs.example): ${year - 2} paid, ${year - 1} assessed and unpaid, ${year} waiting for the officer.`);
console.log("See DEMO.md for the walkthrough.");
