// POST /functions/v1/notify-dispatch [FR-NOT-02]
// Called every 5 minutes by pg_cron (pg_net) with the shared x-dispatch-secret header; never by browsers.
// Sends queued notice emails. EMAIL_MODE=mock records them as "mocked" without sending (development);
// EMAIL_MODE=resend sends through Resend. The address is decrypted only in memory and never stored or logged.
import { createClient } from "npm:@supabase/supabase-js@2";
import { createPiiCrypto, loadKeyRing } from "../_shared/crypto.ts";
import { afterAttempt, emailFor, MAX_ATTEMPTS } from "../_shared/notify.ts";
import { safeEqual } from "../_shared/paystack.ts";

const env = (n: string) => Deno.env.get(n);
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
const BATCH = 50;

async function send(to: string, mail: { subject: string; text: string; html: string }): Promise<"sent" | "mocked" | { error: string }> {
  const mode = env("EMAIL_MODE");
  if (mode === "mock") return "mocked";
  if (mode !== "resend" || !env("RESEND_API_KEY") || !env("EMAIL_FROM")) return { error: "email_not_configured" };
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${env("RESEND_API_KEY")}`, "content-type": "application/json" },
      body: JSON.stringify({ from: env("EMAIL_FROM"), to: [to], subject: mail.subject, text: mail.text, html: mail.html }),
      signal: AbortSignal.timeout(15_000),
    });
    return res.ok ? "sent" : { error: `provider_${res.status}` };
  } catch {
    return { error: "provider_unreachable" };
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const secret = env("DISPATCH_SECRET");
  const url = env("SUPABASE_URL"), key = env("SUPABASE_SERVICE_ROLE_KEY");
  if (!secret || secret.length < 32 || !url || !key) return json({ error: "not_configured" }, 503);
  if (!safeEqual(req.headers.get("x-dispatch-secret") ?? "", secret)) return json({ error: "unauthorized" }, 401);

  let pii;
  try { pii = createPiiCrypto(loadKeyRing(env)); } catch { return json({ error: "not_configured" }, 503); }
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const appUrl = env("PUBLIC_APP_URL") ?? (env("ALLOWED_ORIGINS") ?? "").split(",")[0] ?? "";

  const { data: rows, error } = await admin
    .from("notification_outbox")
    .select("id, attempts, notices(title, body), taxpayers(email_enc, status)")
    .eq("status", "pending").lt("attempts", MAX_ATTEMPTS).order("created_at").limit(BATCH);
  if (error) return json({ error: "server_error" }, 500);

  const counts: Record<string, number> = {};
  for (const r of rows ?? []) {
    let next;
    const token = r.taxpayers?.email_enc;
    if (!token || !r.notices) next = { status: "skipped", attempts: r.attempts, last_error: "no_email" };
    else {
      let to: string | null = null;
      try { to = await pii.decrypt("email", token); } catch { to = null; }
      next = to ? afterAttempt(r.attempts, await send(to, emailFor(r.notices, appUrl))) : afterAttempt(r.attempts, { error: "decrypt_failed" });
    }
    await admin.from("notification_outbox").update({ ...next, sent_at: next.status === "sent" || next.status === "mocked" ? new Date().toISOString() : null }).eq("id", r.id).eq("status", "pending");
    counts[next.status] = (counts[next.status] ?? 0) + 1;
  }
  return json({ ok: true, processed: rows?.length ?? 0, ...counts });
});
