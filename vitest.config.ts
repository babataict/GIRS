import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    // Unit tests always run in demo mode, whatever is in .env.local.
    env: { VITE_SUPABASE_URL: "", VITE_SUPABASE_ANON_KEY: "" },
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    // Phase 11: >= 70% on privacy and business logic (the pure rules shared by Edge Functions and the UI).
    // Deno-only glue (HTTP runtime, PDF rendering, database calls) is covered by the live verify scripts instead.
    coverage: {
      provider: "v8",
      include: ["supabase/functions/_shared/**/*.ts", "src/lib/{roles,format,password,jwt,safe-redirect}.ts"],
      exclude: ["supabase/functions/_shared/{runtime,auth,http,pdf,reauth,login}.ts"],
      reporter: ["text-summary", "text"],
      thresholds: { statements: 70, branches: 70, functions: 70, lines: 70 },
    },
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
