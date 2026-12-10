interface ImportMetaEnv {
  /** Public. Supabase project URL. */
  readonly VITE_SUPABASE_URL?: string;
  /** Public. Supabase anon key (safe in the browser; RLS protects data). */
  readonly VITE_SUPABASE_ANON_KEY?: string;
}
