# Supabase setup (Phase 1)

## 1. Create the project and fill `.env.local`
1. Create a project at supabase.com and note the **project ref**.
2. Project Settings > API: copy the URL and the **anon** key, plus the **service_role** key.
3. Edit `.env.local` (git-ignored; created from `.env.example`):
   - `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`: browser-safe.
   - `SUPABASE_SERVICE_ROLE_KEY`: used only by the local seed script. Never put it in a `VITE_` variable.
   - `DEMO_USER_PASSWORD`: 10+ chars with upper, lower and a digit.
   - `SUPABASE_DB_PASSWORD`: the database password, for `npm run db:push`.
4. Copy `supabase/functions/.env.example` to `supabase/functions/.env` and set `AUTH_LOCKOUT_SECRET` (long random string) and `ALLOWED_ORIGINS` (add your deployed URL later).

## 2. Apply the schema
```bash
supabase login
supabase link --project-ref <ref>
npm run db:push        # applies supabase/migrations
npm run types:gen      # regenerates src/types/database.ts
```

## 2b. Deploy the Edge Functions
```bash
npm run secrets:push        # uploads supabase/functions/.env
npm run functions:deploy    # deploys every function (uses the API, no Docker needed)
```

## 3. Dashboard settings (Authentication)
- **Hooks > Custom Access Token**: enable, Postgres function `public.custom_access_token_hook`.
- **MFA**: enable TOTP (enrol and verify).
- **Sign In / Providers > Email**: enabled; set minimum password length 10 and require lower, upper and digits.
- **URL Configuration**: Site URL `http://localhost:8080`; add redirect URL `http://localhost:8080/reset-password` (and your deployed URL later).
- Phone OTP needs an SMS provider (e.g. Twilio) configured under Providers > Phone. Email OTP works out of the box (the built-in mailer is heavily rate-limited; configure custom SMTP for real use).

Alternatively `supabase config push` applies `supabase/config.toml`, but it overwrites remote auth settings, so review the diff first.

## 4. Demo users and run
```bash
npm run seed:demo      # one synthetic user per role (emails are @demo.girs.example)
npm run dev            # http://localhost:8080
```
Demo emails: `taxpayer@`, `agent@`, `officer@`, `supervisor@`, `dpo@`, `admin@` + `demo.girs.example`; all share `DEMO_USER_PASSWORD`. Staff accounts enrol an authenticator app on first sign-in.

## 4b. Live verification
```bash
npm run verify:phase1   # 20 checks: claims, RLS, MFA, lockout, suspended accounts
npm run verify:phase2   # 42 checks: ciphertext at rest, RLS per role, money rules, audit chain and tamper detection
```

## 4c. Registration (mocked identity and SMS)
```bash
npm run verify:phase3   # registration, OTP, TIN, consent, duplicates and failure paths
```
In the browser, `/register` shows the mock SMS code on the verify step. Test identity failures with a NIN ending `0000` (not found) or `9999` (mismatch).

## 4d. Filing, documents and tax rules
```bash
npm run verify:phase4   # tax rules and estimates, filing, documents, PAYE schedules, self-reveal, admin edits
npm run verify:phase5   # officer scope, logged reveals, assessments and approval, objections, threshold, analytics
npm run verify:phase6   # payment confirmation, settlement, TCC rules, public verification (no gateway needed)
npm run verify:phase7   # consents and history, rights requests behind a code, DPO completion of each right, export
npm run verify:phase8   # breach countdown and drafts, DSR extension, registers, retention flag/approve/run, alerts, report
npm run verify:phase9   # staff lifecycle, second-approver role changes, suspension, settings, audit viewer, no PII for admins
npm run verify:phase10  # in-app notices, email preferences, outbox, dispatcher and the pg_cron/pg_net path
```
Sign in as `admin@demo.girs.example` (MFA enrolment on first sign-in) and open **Tax rules** to replace the template rates. Taxpayers file at `/portal/returns`.

## 5. Database tests (needs Docker)
```bash
supabase start && npm run test:db
```

## Manual test checklist
1. Taxpayer signs in, lands on `/portal`; opening `/staff` redirects back to `/portal`.
2. Officer signs in, is sent to `/mfa`, enrols TOTP, lands on `/staff`; signing out and in again asks for a code only.
3. Officer opening `/staff/dpo` or `/staff/users` is bounced to `/staff`; DPO lands on `/staff/dpo`.
4. Five wrong passwords lock the account for 15 minutes (correct password still refused).
5. Forgot password email arrives; the link opens `/reset-password`; weak passwords are rejected.
6. Idle for 15 min (staff) / 30 min (taxpayer) signs you out.
7. In the browser console, `localStorage` holds a session but no service-role key anywhere in the network tab.


## Paystack (Phase 6)

1. In `supabase/functions/.env` replace `PAYSTACK_SECRET_KEY=sk_test_REPLACE_ME` with your **test** secret key (Paystack Dashboard > Settings > API Keys & Webhooks). `DOC_SIGNING_KEY` is already generated; `PUBLIC_APP_URL` must be the address the browser uses (`http://localhost:8080` in development).
2. `npm run secrets:push`.
3. In the Paystack dashboard set the **Test Webhook URL** to `https://<project-ref>.supabase.co/functions/v1/paystack-webhook` (the project ref is in `supabase/.temp/project-ref`).
4. Sign in as a taxpayer with an issued assessment, open **Payments**, choose a method and pay with a Paystack test card. The assessment becomes Settled and a receipt PDF appears. Open the QR link on the PDF to check the public verification page.
5. Clearance: a taxpayer with nothing outstanding for the last three years requests a TCC; the demo officer approves it under **Review returns > Clearance requests**; the taxpayer downloads the PDF.

A live key (`sk_live_...`) is refused unless `PAYSTACK_MODE=live`. Without a valid key the payment buttons report that payment is not available and everything else works.

## Email notifications (Phase 10)

Email runs in mock mode until a provider is configured: queued emails are marked "mocked" and nothing is sent.
1. In `supabase/functions/.env` set `EMAIL_MODE=resend`, `RESEND_API_KEY=re_...` and `EMAIL_FROM="GIRS e-Tax <noreply@your-domain>"` (a domain verified in Resend).
2. `npm run secrets:push`.
3. If you change `DISPATCH_SECRET`, run `node --env-file=.env.local scripts/configure-dispatch.mjs` so the database job uses the new value.
SMS is intentionally not implemented for the MVP.

## Testing and evaluation (Phase 11)

```
npm test                    # unit tests
npm run test:coverage       # coverage with a 70% threshold on privacy and business logic
npm run test:db:remote      # pgTAP: every RLS policy, grants and functions (rolled back, nothing persists)
npm run test:e2e            # Playwright: use cases, accessibility, headers, page load (starts or reuses npm run dev)
node --env-file=.env.local scripts/security-probe.mjs   # methods, CORS, auth, anon access, storage, bundle secrets, headers
node --env-file=.env.local scripts/perf-check.mjs       # API latency p50/p95
```
First E2E run: `npx playwright install chromium`. The E2E suite removes the TOTP factors of the demo staff accounts when it finishes.

OWASP ZAP (needs Docker), against the deployed site:
```
docker run --rm -t ghcr.io/zaproxy/zaproxy:stable zap-baseline.py -t https://<your-deployed-url> -r zap-report.html
```

## Deploying the web app to Vercel

The web host only serves the app; every secret stays in Supabase (Edge Function secrets). Vercel needs public values only.

1. Import the GitHub repo in Vercel. Framework preset: **Other**. Build command `npm run build` (Nitro writes `.vercel/output`, which Vercel picks up). Node 22.
2. Environment variables (Production and Preview):
   - `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`: the same public values as in `.env.local`. They are baked in at build time; a production build without them refuses to run in demo mode.
   - `NITRO_PRESET=vercel` (Vercel is also auto-detected; this makes it explicit).
   - Never add `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_PASSWORD`, `DEMO_USER_PASSWORD`, `PII_*`, `PAYSTACK_SECRET_KEY` or anything else from `supabase/functions/.env`.
3. After the first deploy, tell Supabase about the new address (`https://<your-app>.vercel.app`):
   - `supabase/functions/.env`: add it to `ALLOWED_ORIGINS` (comma-separated, keep `http://localhost:8080`) and set `PUBLIC_APP_URL` to it (Paystack return URL, QR verification links, password-reset and email links). Then `npm run secrets:push`.
   - Supabase dashboard > Authentication > URL Configuration: Site URL = the Vercel URL; add `https://<your-app>.vercel.app/reset-password` to Redirect URLs (keep the localhost one for development).
4. The Paystack webhook URL does not change (it points at Supabase).
