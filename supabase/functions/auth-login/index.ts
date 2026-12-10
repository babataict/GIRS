// POST /functions/v1/auth-login: password sign-in with server-side lockout [FR-AUTH-01, SR-10].
// Request and response bodies carry credentials and are never logged.
import { createHmac } from "node:crypto";
import { createClient } from "npm:@supabase/supabase-js@2";
import { allowedOrigins, corsHeaders } from "../_shared/cors.ts";
import { loginWithPassword, type LoginDeps } from "../_shared/login.ts";

// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are injected by Supabase.
// AUTH_LOCKOUT_SECRET and ALLOWED_ORIGINS are set with `npm run secrets:push`.
const url = Deno.env.get("SUPABASE_URL");
const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const lockoutSecret = Deno.env.get("AUTH_LOCKOUT_SECRET");
const origins = allowedOrigins(Deno.env.get("ALLOWED_ORIGINS"));

const noSession = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };
const configured = Boolean(url && anonKey && serviceKey && lockoutSecret && origins.length);

const admin = configured ? createClient(url!, serviceKey!, { auth: noSession }) : null;
const attempts = () => admin!.from("auth_attempts");

const deps: LoginDeps = {
  async getAttempts(key) {
    const { data, error } = await attempts()
      .select("failed_count, locked_until")
      .eq("identifier_hash", key)
      .maybeSingle();
    if (error) throw error;
    return data
      ? { failedCount: data.failed_count, lockedUntil: data.locked_until ? new Date(data.locked_until) : null }
      : { failedCount: 0, lockedUntil: null };
  },
  async putAttempts(key, state) {
    const { error } = await attempts().upsert({
      identifier_hash: key,
      failed_count: state.failedCount,
      locked_until: state.lockedUntil?.toISOString() ?? null,
      updated_at: new Date().toISOString(),
    });
    if (error) throw error;
  },
  async clearAttempts(key) {
    const { error } = await attempts().delete().eq("identifier_hash", key);
    if (error) throw error;
  },
  async passwordSignIn(email, password) {
    const client = createClient(url!, anonKey!, { auth: noSession });
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error || !data.session) return null;
    return { access_token: data.session.access_token, refresh_token: data.session.refresh_token };
  },
};

/** Hash of the normalised email: the lockout table never stores the address itself. */
const lockoutKey = (email: string) =>
  createHmac("sha256", lockoutSecret!).update(email.trim().toLowerCase()).digest("hex");

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  const cors = corsHeaders(origin, origins);
  const reply = (data: unknown, status = 200, extra: Record<string, string> = {}) =>
    Response.json(data, { status, headers: { "cache-control": "no-store", ...cors, ...extra } });

  if (!configured) return reply({ error: "not_configured" }, 503);
  if (origin && !cors["access-control-allow-origin"]) return reply({ error: "forbidden" }, 403);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return reply({ error: "method_not_allowed" }, 405);

  const body = (await req.json().catch(() => null)) as { email?: unknown; password?: unknown } | null;
  const email = typeof body?.email === "string" ? body.email.trim() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!EMAIL.test(email) || email.length > 254 || password.length < 1 || password.length > 256) {
    return reply({ error: "invalid_request" }, 400);
  }

  try {
    const result = await loginWithPassword(lockoutKey(email), email, password, deps);
    if (result.kind === "ok") return reply({ session: result.session });
    if (result.kind === "locked") {
      return reply({ error: "locked", retryAfterSeconds: result.retryAfterSeconds }, 423, {
        "retry-after": String(result.retryAfterSeconds),
      });
    }
    return reply({ error: "invalid_credentials" }, 401);
  } catch {
    return reply({ error: "server_error" }, 500);
  }
});
