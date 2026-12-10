// Runs the pgTAP suites in supabase/tests against the linked project without Docker [Phase 11].
// Each file runs in one transaction that is always rolled back (CREATE EXTENSION pgtap included), so nothing persists.
// Usage: npm run test:db:remote   (reads .env.local; needs SUPABASE_DB_PASSWORD)
import { readdirSync, readFileSync } from "node:fs";
import { connectPg } from "./lib/live.mjs";

const dir = "supabase/tests";
const files = readdirSync(dir).filter((f) => f.endsWith(".test.sql")).sort();
let failed = 0, passed = 0;

for (const f of files) {
  const pg = await connectPg();
  if (!pg) { console.error("Set SUPABASE_DB_PASSWORD in .env.local"); process.exit(1); }
  pg.on("notice", () => {}); // "already a transaction in progress" from the file's own BEGIN
  // The file's own BEGIN/ROLLBACK are kept; the extension is created inside the same transaction.
  const sql = readFileSync(`${dir}/${f}`, "utf8").replace(/^\s*begin;\s*$/im, "begin;\ncreate extension if not exists pgtap with schema extensions;");
  let results;
  try {
    results = await pg.query(sql);
  } catch (e) {
    console.log(`not ok - ${f}: ${e.message}`);
    failed++;
    await pg.query("rollback").catch(() => {});
    await pg.end();
    continue;
  }
  const lines = (Array.isArray(results) ? results : [results]).flatMap((r) => (r.rows ?? []).map((row) => String(Object.values(row)[0] ?? "")));
  for (const l of lines) {
    if (/^ok \d+/.test(l)) passed++;
    else if (/^not ok \d+/.test(l)) { failed++; console.log(`${f}: ${l}`); }
    else if (/^\s*#/.test(l) && /Failed|Looks like|got|expected|caught|wanted/i.test(l)) console.log(`${f}: ${l}`);
  }
  console.log(`${f}: ${lines.filter((l) => /^ok \d+/.test(l)).length} passed`);
  await pg.end();
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
