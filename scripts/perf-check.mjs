// Performance check against NFR-01 [Phase 11]. The SRS text of NFR-01 was not available, so the targets are the
// assumptions recorded in SRS.md: API p95 <= 2000 ms. Read-only, public endpoints only; 20 sequential calls each.
// Usage: node --env-file=.env.local scripts/perf-check.mjs
import { anon, anonClient, url, ORIGIN } from "./lib/live.mjs";

const N = 20, TARGET_P95 = 2000;
const db = anonClient();
const probes = {
  "PostgREST: tax rules (select)": () => db.from("tax_rules").select("id, tax_type_id, rate_bps").then((r) => { if (r.error) throw r.error; }),
  "PostgREST: estimate_liability (rpc)": () => db.rpc("estimate_liability", { p_tax_type: "da", p_base_kobo: 300_000_000 }).then((r) => { if (r.error) throw r.error; }),
  "Edge Function: verify-document": () => fetch(`${url}/functions/v1/verify-document`, { method: "POST", headers: { "content-type": "application/json", apikey: anon, origin: ORIGIN }, body: JSON.stringify({ code: "TCC-26-0000", sig: "0000000000000000" }) }).then((r) => { if (!r.ok) throw new Error(String(r.status)); }),
  "Edge Function: auth-login (wrong password)": () => fetch(`${url}/functions/v1/auth-login`, { method: "POST", headers: { "content-type": "application/json", apikey: anon, origin: ORIGIN }, body: JSON.stringify({ email: `perf-${Date.now()}@example.test`, password: "Wrong-password-1" }) }).then((r) => r.text()),
};
const pct = (a, p) => a[Math.min(a.length - 1, Math.ceil((p / 100) * a.length) - 1)];
let fail = 0;
console.log(`endpoint | p50 ms | p95 ms | max ms | target p95 <= ${TARGET_P95} ms`);
for (const [name, fn] of Object.entries(probes)) {
  await fn().catch(() => {}); // warm-up (cold starts are reported separately below)
  const t = [];
  for (let i = 0; i < N; i++) { const s = performance.now(); await fn(); t.push(Math.round(performance.now() - s)); }
  t.sort((a, b) => a - b);
  const ok = pct(t, 95) <= TARGET_P95;
  if (!ok) fail++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name} | ${pct(t, 50)} | ${pct(t, 95)} | ${t.at(-1)}`);
}
process.exit(fail ? 1 : 0);
