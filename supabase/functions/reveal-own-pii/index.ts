// POST /functions/v1/reveal-own-pii [FR-PROF-02, SR-12]
// Body: { fields: ("nin"|"bvn"|"phone"|"email"|"dob"|"address")[] }
// Lets a taxpayer see their own full values. Every reveal is written to the append-only access_log
// (field names only, never values) and is rate-limited.
import { authenticate } from "../_shared/auth.ts";
import type { PiiField } from "../_shared/crypto.ts";
import { createRuntime, handlePost, TAXPAYER_ROLES, taxpayerForUser } from "../_shared/runtime.ts";

const rt = createRuntime({ pii: true });
const FIELDS = ["nin", "bvn", "phone", "email", "dob", "address"] as const;
const MAX_REVEALS_PER_HOUR = 30;

Deno.serve((req) =>
  handlePost(req, rt, async ({ admin, body, pii, reply }) => {
    const caller = await authenticate(req, admin);
    if (!caller) return reply({ error: "unauthorized" }, 401);
    if (!TAXPAYER_ROLES.includes(caller.role ?? "")) return reply({ error: "forbidden" }, 403);

    const asked = (body as { fields?: unknown } | null)?.fields;
    if (!Array.isArray(asked) || asked.length === 0 || asked.length > FIELDS.length || asked.some((f) => !(FIELDS as readonly string[]).includes(f))) {
      return reply({ error: "invalid_request" }, 400);
    }
    const fields = [...new Set(asked as (typeof FIELDS)[number][])];

    const tp = await taxpayerForUser(admin, caller.userId);
    if (!tp) return reply({ error: "forbidden" }, 403);

    const since = new Date(Date.now() - 3600_000).toISOString();
    const { count } = await admin.from("access_log").select("id", { count: "exact", head: true }).eq("actor_id", caller.userId).gte("created_at", since);
    if ((count ?? 0) >= MAX_REVEALS_PER_HOUR) return reply({ error: "too_many_requests" }, 429);

    const { data: row } = await admin
      .from("taxpayers")
      .select("nin_enc, bvn_enc, phone_enc, email_enc, dob_enc, address_enc")
      .eq("id", tp.id)
      .single();
    if (!row) return reply({ error: "server_error" }, 500);

    // Log first: a reveal that is not recorded must not happen.
    const logged = await admin.from("access_log").insert({
      taxpayer_id: tp.id, actor_id: caller.userId, actor_role: caller.role!, purpose: "Self-service view", fields,
    });
    if (logged.error) return reply({ error: "server_error" }, 500);

    const values: Record<string, string | null> = {};
    for (const f of fields) {
      const token = (row as Record<string, string | null>)[`${f}_enc`];
      values[f] = token ? await pii!.decrypt(f as PiiField, token) : null;
    }
    return reply({ ok: true, values });
  }),
);
