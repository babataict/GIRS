import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

/** True when the VITE_ keys are present. Only the public anon key is ever used here. */
export const isAuthConfigured = Boolean(url && anonKey);

/**
 * Demo mode keeps the original prototype behaviour (no sign-in, role switcher) so the UI can
 * be shown without a backend. It is impossible in production builds: a production build with
 * no Supabase keys fails closed instead.
 */
export const isDemoMode = !import.meta.env.PROD && !isAuthConfigured;

let client: SupabaseClient<Database> | undefined;

export function getSupabase(): SupabaseClient<Database> {
  if (!url || !anonKey) throw new Error("Supabase is not configured (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).");
  client ??= createClient<Database>(url, anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  return client;
}
