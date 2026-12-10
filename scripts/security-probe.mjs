// Scripted security probe [Phase 11]. Not a replacement for an OWASP ZAP scan (see SRS.md Phase 11), but it checks the
// classes of finding a baseline scan reports for this stack, against the linked project and the app server:
// HTTP methods, CORS, authentication on every Edge Function, unsigned webhooks, anonymous data access, open storage,
// secrets in the client bundle and the security headers.
// Usage: node --env-file=.env.local scripts/security-probe.mjs [appUrl]   (appUrl defaults to http://localhost:8080)
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import { anon, anonClient, check, finish, url } from "./lib/live.mjs";

const app = process.argv[2] ?? "http://localhost:8080";
const ORIGIN = "http://localhost:8080";
const fns = readdirSync("supabase/functions").filter((d) => !d.startsWith("_") && !d.startsWith(".") && statSync(join("supabase/functions", d)).isDirectory());
const PUBLIC = new Set(["auth-login", "register-taxpayer", "verify-registration-otp", "verify-document"]); // reachable without a session by design
const SERVER = new Set(["paystack-webhook", "notify-dispatch"]); // server-to-server only, no browser origin
const call = (fn, init) => fetch(`${url}/functions/v1/${fn}`, { ...init, headers: { apikey: anon, "content-type": "application/json", ...(init?.headers ?? {}) } });

// 1. Methods and origins
for (const fn of fns) {
  const get = await call(fn, { method: "GET", headers: { origin: ORIGIN } });
  check(`${fn}: GET is refused`, [401, 403, 405].includes(get.status), String(get.status));
  if (!SERVER.has(fn)) {
    const evil = await call(fn, { method: "POST", headers: { origin: "https://evil.example" }, body: "{}" });
    check(`${fn}: a foreign origin gets no CORS grant`, !evil.headers.get("access-control-allow-origin"), String(evil.headers.get("access-control-allow-origin")));
  }
}

// 2. Authentication
for (const fn of fns.filter((f) => !PUBLIC.has(f) && !SERVER.has(f))) {
  const r = await call(fn, { method: "POST", headers: { origin: ORIGIN }, body: JSON.stringify({ action: "list" }) });
  check(`${fn}: needs a signed-in user (401 without a token)`, r.status === 401, String(r.status));
  const forged = await call(fn, { method: "POST", headers: { origin: ORIGIN, authorization: "Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4Iiwicm9sZSI6InNlcnZpY2Vfcm9sZSJ9.x" }, body: "{}" });
  check(`${fn}: a forged token is rejected`, forged.status === 401, String(forged.status));
}
const wh = await call("paystack-webhook", { method: "POST", headers: { "x-paystack-signature": "0".repeat(128) }, body: JSON.stringify({ event: "charge.success", data: { reference: "GIRS-PAY-00000000", amount: 1, id: 1 } }) });
check("paystack-webhook: an unsigned event is refused", wh.status === 401 || wh.status === 503, String(wh.status));
check("notify-dispatch: no secret, no dispatch", (await call("notify-dispatch", { method: "POST", body: "{}" })).status === 401);
const errBody = await (await call("verify-document", { method: "POST", headers: { origin: ORIGIN }, body: "{not json" })).text();
check("errors do not leak stack traces or SQL", !/at\s+\w+\s*\(|stack|syntax error|relation "/i.test(errBody), errBody.slice(0, 120));

// 3. Anonymous data access (PostgREST)
const db = anonClient();
for (const t of ["taxpayers", "taxpayers_masked", "returns", "assessments", "payments", "access_log", "audit_log", "consents", "dsr_requests", "documents", "notices", "user_roles", "profiles", "internal_config", "payment_events"]) {
  const r = await db.from(t).select("*").limit(1);
  check(`anon cannot read ${t}`, !!r.error || (r.data ?? []).length === 0, JSON.stringify(r.data));
}
for (const b of ["taxpayer-documents", "data-exports"]) {
  const r = await db.storage.from(b).list("", { limit: 1 });
  check(`storage bucket ${b} is not listable anonymously`, !!r.error || (r.data ?? []).length === 0);
  const pub = await fetch(`${url}/storage/v1/object/public/${b}/x`);
  check(`storage bucket ${b} is not public`, pub.status >= 400, String(pub.status));
}

// 4. Secrets never reach the browser bundle
const secrets = Object.entries(process.env).filter(([k, v]) => v && v.length >= 16 && /SERVICE_ROLE|DB_PASSWORD|PII_|DEMO_USER_PASSWORD|SECRET/.test(k)).map(([, v]) => v);
const bundleDirs = [".output/public", "dist"].filter((d) => existsSync(d));
let scanned = 0, leaked = 0;
const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(js|mjs|css|html|map)$/.test(f)) { scanned++; const c = readFileSync(p, "utf8"); if (secrets.some((s) => c.includes(s))) leaked++; } } };
bundleDirs.forEach(walk);
check(`no server secret in the client bundle (${scanned} files scanned)`, scanned > 0 && leaked === 0, bundleDirs.length ? `${leaked} files leak` : "build first: npm run build");

// 5. App server headers
try {
  const h = (await fetch(`${app}/login`)).headers;
  check("app: Content-Security-Policy with object-src 'none' and frame-ancestors", /object-src 'none'/.test(h.get("content-security-policy") ?? "") && /frame-ancestors/.test(h.get("content-security-policy") ?? ""));
  check("app: X-Content-Type-Options nosniff, Referrer-Policy and Permissions-Policy", h.get("x-content-type-options") === "nosniff" && !!h.get("referrer-policy") && !!h.get("permissions-policy"));
  check("app: no server version banner", !/\d/.test(h.get("server") ?? "") && !h.get("x-powered-by"));
} catch {
  check(`app server reachable at ${app}`, false, "start it with npm run dev");
}
finish();
