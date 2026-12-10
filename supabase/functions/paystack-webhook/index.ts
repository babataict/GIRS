// POST /functions/v1/paystack-webhook [FR-PAY-03]
// Paystack calls this when a charge succeeds or fails. The raw body is checked against x-paystack-signature
// (HMAC-SHA512 with the secret key) before anything is read. Processing is idempotent: each event id is recorded
// once, and a payment that is already paid is left alone. No taxpayer data is logged.
import { createClient } from "npm:@supabase/supabase-js@2";
import { keyProblem, parseWebhook, verifyWebhookSignature } from "../_shared/paystack.ts";

const env = (n: string) => Deno.env.get(n);
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const secret = env("PAYSTACK_SECRET_KEY");
  const url = env("SUPABASE_URL");
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  if (keyProblem(secret, env("PAYSTACK_MODE")) || !url || !key) return json({ error: "not_configured" }, 503);

  const raw = await req.text();
  if (raw.length > 100_000) return json({ error: "too_large" }, 413);
  if (!(await verifyWebhookSignature(raw, req.headers.get("x-paystack-signature"), secret!))) return json({ error: "invalid_signature" }, 401);

  const ev = parseWebhook(raw);
  if (!ev || ev.event === "other") return json({ ok: true, ignored: true }); // acknowledged so Paystack stops retrying

  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    if (ev.event === "charge.success") {
      if (ev.currency !== "NGN") return json({ ok: true, ignored: true });
      const { data, error } = await admin.rpc("confirm_payment", {
        p_reference: ev.reference, p_amount_kobo: ev.amountKobo, p_gateway_ref: ev.gatewayId, p_channel: ev.channel ?? "",
        p_event_key: ev.eventKey, p_via: "webhook",
      });
      if (error) return json({ error: "retry" }, 500); // transient: let Paystack retry
      return json({ ok: true, outcome: data });
    }
    const { error } = await admin.rpc("fail_payment", { p_reference: ev.reference, p_event_key: ev.eventKey });
    if (error) return json({ error: "retry" }, 500);
    return json({ ok: true });
  } catch {
    return json({ error: "retry" }, 500);
  }
});
