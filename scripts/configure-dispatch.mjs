// Stores the notification dispatcher's URL and shared secret in public.internal_config (no client can read it),
// so the pg_cron job can call the notify-dispatch Edge Function. Run after `npm run secrets:push`.
// Usage: node --env-file=.env.local scripts/configure-dispatch.mjs
import { readFileSync } from "node:fs";
import { connectPg, url } from "./lib/live.mjs";

const fnEnv = Object.fromEntries(readFileSync("supabase/functions/.env", "utf8").split("\n").filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.split("=")[0], l.slice(l.indexOf("=") + 1)]));
const secret = fnEnv.DISPATCH_SECRET;
if (!secret || secret.length < 32) { console.error("Set DISPATCH_SECRET (32+ chars) in supabase/functions/.env first"); process.exit(1); }
const pg = await connectPg();
if (!pg) { console.error("Set SUPABASE_DB_PASSWORD in .env.local"); process.exit(1); }
await pg.query("insert into public.internal_config (key, value) values ('dispatch_url', $1), ('dispatch_secret', $2) on conflict (key) do update set value = excluded.value, updated_at = now()", [`${url}/functions/v1/notify-dispatch`, secret]);
await pg.end();
console.log("Dispatcher configured (URL and secret stored; secret not printed).");
