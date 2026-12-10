// Common setup for browser-called functions: config check, CORS/origin handling, POST-only JSON,
// and a catch-all that never leaks internals. Request bodies are never logged.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { createPiiCrypto, loadKeyRing, type PiiCrypto } from "./crypto.ts";
import { httpContext } from "./http.ts";

export const env = (n: string) => Deno.env.get(n);

export function createRuntime({ pii = false }: { pii?: boolean } = {}) {
  const url = env("SUPABASE_URL");
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  let crypto: PiiCrypto | null = null;
  if (pii) {
    try { crypto = createPiiCrypto(loadKeyRing(env)); } catch { crypto = null; }
  }
  const configured = Boolean(url && key && env("ALLOWED_ORIGINS") && (!pii || crypto));
  const admin = configured ? createClient(url!, key!, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
  return { admin, pii: crypto, configured };
}

export type Ctx = {
  req: Request;
  body: unknown;
  admin: SupabaseClient;
  pii: PiiCrypto | null;
  reply: (data: unknown, status?: number, extra?: Record<string, string>) => Response;
};

export async function handlePost(req: Request, rt: ReturnType<typeof createRuntime>, fn: (c: Ctx) => Promise<Response>) {
  const { reply, cors, originRejected } = httpContext(req, env("ALLOWED_ORIGINS"));
  if (!rt.configured) return reply({ error: "not_configured" }, 503);
  if (originRejected) return reply({ error: "forbidden" }, 403);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return reply({ error: "method_not_allowed" }, 405);
  const body = await req.json().catch(() => null);
  try {
    return await fn({ req, body, admin: rt.admin!, pii: rt.pii, reply });
  } catch {
    return reply({ error: "server_error" }, 500);
  }
}

/** The taxpayer record the signed-in user owns (a business agent's account owns the business record). */
export async function taxpayerForUser(admin: SupabaseClient, userId: string) {
  const { data } = await admin
    .from("taxpayers")
    .select("id, status, taxpayer_type")
    .eq("user_id", userId)
    .maybeSingle();
  return data;
}

export const TAXPAYER_ROLES = ["taxpayer", "business_agent"];
