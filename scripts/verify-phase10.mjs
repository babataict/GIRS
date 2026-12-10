// Live verification of Phase 10 (notifications; SMS is out of scope): in-app notices and read state, email
// preferences, the email outbox, the dispatcher (mock mode) and the scheduled pg_cron -> pg_net path.
// Usage: npm run verify:phase10   (reads .env.local and supabase/functions/.env)
import { readFileSync } from "node:fs";
import { admin, check, connectPg, finish, makeTaxpayer, sweepFilers, url } from "./lib/live.mjs";

const fnEnv = Object.fromEntries(readFileSync("supabase/functions/.env", "utf8").split("\n").filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.split("=")[0], l.slice(l.indexOf("=") + 1)]));
const dispatch = (secret) => fetch(`${url}/functions/v1/notify-dispatch`, { method: "POST", headers: { "content-type": "application/json", ...(secret ? { "x-dispatch-secret": secret } : {}) }, body: "{}" });
const notice = async (t, kind, title = "Test notice", body = "Something happened. Open the portal.") =>
  (await admin.from("notices").insert({ taxpayer_id: t.taxpayerId, kind, title, body }).select("id").single()).data.id;
const outbox = async (noticeId) => (await admin.from("notification_outbox").select("*").eq("notice_id", noticeId).maybeSingle()).data;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

await sweepFilers();
let A, B;
try {
  A = await makeTaxpayer("a");
  B = await makeTaxpayer("b");

  // 1. In-app [FR-NOT-01]
  const n1 = await notice(A, "assessment", "A notice of assessment was issued");
  const mine = (await A.client.from("notices").select("id, read_at")).data ?? [];
  check("the taxpayer sees their notice, unread", mine.some((n) => n.id === n1 && n.read_at === null));
  check("another taxpayer neither sees nor can mark it", ((await B.client.from("notices").select("id").eq("id", n1)).data ?? []).length === 0 && (await B.client.rpc("mark_notices_read", { p_ids: [n1] })).data === 0);
  check("the owner marks it read", (await A.client.rpc("mark_notices_read", { p_ids: [n1] })).data === 1 && !!(await admin.from("notices").select("read_at").eq("id", n1).single()).data.read_at);
  await notice(A, "tcc"); await notice(A, "dsr");
  check("mark all read clears the unread count", (await A.client.rpc("mark_notices_read", {})).data >= 2 && ((await A.client.from("notices").select("id").is("read_at", null)).data ?? []).length === 0);
  check("clients cannot write notices directly", !!(await A.client.from("notices").insert({ taxpayer_id: A.taxpayerId, kind: "x", title: "x", body: "x" })).error);

  // 2. Outbox and preferences [FR-NOT-02, FR-NOT-03]
  const o1 = await outbox(n1);
  check("each new notice is queued once for email when the taxpayer has an email", o1?.status === "pending" && o1.channel === "email" && !("email" in o1) && !("to" in o1));
  check("unknown kinds are refused", !!(await A.client.rpc("set_notification_preferences", { p_email_enabled: true, p_muted: ["sms"] })).error);
  check("the taxpayer mutes payment emails", !(await A.client.rpc("set_notification_preferences", { p_email_enabled: true, p_muted: ["payment"] })).error);
  check("a muted kind is not emailed but still shown in-app", (await outbox(await notice(A, "payment"))) === null && (await outbox(await notice(A, "assessment"))) !== null);
  await A.client.rpc("set_notification_preferences", { p_email_enabled: false, p_muted: [] });
  check("turning email off stops all emails", (await outbox(await notice(A, "assessment"))) === null);
  check("another taxpayer cannot read these preferences", ((await B.client.from("notification_preferences").select("taxpayer_id")).data ?? []).length === 0 && (await A.client.from("notification_preferences").select("email_enabled").single()).data.email_enabled === false);
  await A.client.rpc("set_notification_preferences", { p_email_enabled: true, p_muted: [] });

  // 3. Dispatcher [FR-NOT-02]
  check("the dispatcher refuses calls without the shared secret (401)", (await dispatch(null)).status === 401 && (await dispatch("x".repeat(64))).status === 401);
  const nB = await notice(B, "assessment", "Assessment for 0803 124 5612", "Call us on 08031245612");
  const run = await dispatch(fnEnv.DISPATCH_SECRET);
  const body = await run.json();
  const oB = await outbox(nB);
  check("with the secret it sends queued emails (mock mode records them)", run.status === 200 && body.ok && oB.status === "mocked" && !!oB.sent_at && oB.attempts === 1, JSON.stringify({ body, oB }));
  check("the outbox stores status only, never the address or text", Object.keys(oB).sort().join() === "attempts,channel,created_at,id,last_error,notice_id,sent_at,status,taxpayer_id");

  // 4. Scheduled path: pg_cron -> pg_net -> notify-dispatch
  const pg = await connectPg();
  if (pg) {
    const jobs = await pg.query("select jobname, schedule from cron.job where jobname in ('girs-notify-dispatch', 'girs-retention-flag') order by jobname");
    check("pg_cron runs the dispatcher every 5 minutes", jobs.rows.some((j) => j.jobname === "girs-notify-dispatch" && j.schedule === "*/5 * * * *"));
    const nA = await notice(A, "tcc", "Your tax clearance certificate was issued");
    await pg.query("select public.dispatch_notifications()");
    let st = "pending";
    for (let i = 0; i < 10 && st === "pending"; i++) { await wait(2000); st = (await outbox(nA))?.status; }
    check("the database job reaches the dispatcher through pg_net", st === "mocked", st);
    await pg.end();
  }
  check("there is no SMS channel (out of scope for the MVP)", !!(await admin.from("notification_outbox").insert({ notice_id: n1, taxpayer_id: A.taxpayerId, channel: "sms" })).error);
} finally {
  await sweepFilers();
}
check("test data is cleaned up", (await admin.from("taxpayers").select("id").like("display_name", "Test Filer%")).data?.length === 0);
finish();
