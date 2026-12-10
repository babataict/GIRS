import { getSupabase } from "@/lib/supabase";

export type FnResult<T> = ({ ok: true } & T) | { ok: false; error: string; status: number; [k: string]: unknown };

/** Calls an Edge Function as the signed-in user. Errors come back as data, never thrown. */
export async function callFunction<T extends object>(name: string, body: unknown): Promise<FnResult<T>> {
  try {
    const { data } = await getSupabase().auth.getSession();
    const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/${name}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        apikey: import.meta.env.VITE_SUPABASE_ANON_KEY ?? "",
        ...(data.session ? { authorization: `Bearer ${data.session.access_token}` } : {}),
      },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.ok && json["ok"] === true) return json as FnResult<T>;
    return { ...json, ok: false, error: String(json["error"] ?? "server_error"), status: res.status };
  } catch {
    return { ok: false, error: "network", status: 0 };
  }
}
