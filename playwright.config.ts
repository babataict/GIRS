import { defineConfig, devices } from "@playwright/test";

// End-to-end tests against the dev server in real mode (needs .env.local with the Supabase keys) [Phase 11].
// Synthetic data only; each spec cleans up after itself. Run with `npm run test:e2e`.
try {
  process.loadEnvFile(".env.local");
} catch {
  /* CI provides the variables directly */
}

export default defineConfig({
  testDir: "./e2e",
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1, // the specs share the demo staff accounts
  retries: 0,
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: {
    baseURL: process.env["E2E_BASE_URL"] ?? "http://localhost:8080",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: { command: "npm run dev", url: "http://localhost:8080", reuseExistingServer: true, timeout: 120_000 },
});
