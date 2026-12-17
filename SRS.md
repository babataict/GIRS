# GIRS e-Tax

**Privacy-Preserving Electronic Tax Administration System for Gombe State Internal Revenue Service (GIRS), compliant with the Nigeria Data Protection Act (NDPA) 2023.**

GIRS e-Tax lets individuals and businesses in Gombe State register, get a Taxpayer Identification Number (TIN), file returns, pay taxes and obtain Tax Clearance Certificates (TCC) online. GIRS staff process returns under strict, purpose-bound access to personal data. A Data Protection Officer (DPO) console manages consent, data subject rights, breaches, DPIAs and retention.

Built as an MSc IT (Cybersecurity) capstone project. Privacy by design is the core of the system, not an add-on.

---

## Source of truth

| Document | Path | Purpose |
| --- | --- | --- |
| Software Requirements Specification | `SRS.md` | Every requirement, with an ID (FR-, PR-, SR-, NFR-). Code, commits and tests reference these IDs. |
| This README | `README.md` | Setup, architecture rules and the phase-by-phase build plan. |

If this README and the SRS disagree, the SRS wins. Update both when a decision changes.

---

## Current status

- [x] UI prototype generated with Lovable (React + Tailwind + shadcn/ui), using mock data in `src/data/mock.ts`
- [ ] Backend (Supabase): not started. Follow the phases below.

---

## Tech stack (MVP)

| Layer | Choice |
| --- | --- |
| Front end | React, TypeScript, Vite, TanStack Start + TanStack Router, Tailwind, shadcn/ui, Recharts, TanStack Query, Zod, React Hook Form, supabase-js |
| Database | Supabase PostgreSQL, Row Level Security (RLS) on every table, masked views, `pg_cron` |
| Auth | Supabase Auth: email/phone + password, OTP, TOTP MFA, custom access token hook for roles |
| Files | Supabase Storage, private buckets, RLS and signed URLs |
| Server logic | Supabase Edge Functions (TypeScript / Deno) in `supabase/functions/`, deployed with `supabase functions deploy --use-api`. No separate API server. |
| Encryption | AES-256-GCM field encryption in Edge Functions, HMAC-SHA256 blind indexes, keys in Edge Function secrets |
| Audit | Postgres triggers writing to an append-only, hash-chained `audit_log` table |
| Testing | Vitest, Playwright, pgTAP (RLS tests), OWASP ZAP |
| Deployment | Front end on Vercel, Netlify or Lovable hosting; backend (database, Auth, Storage, Edge Functions) on Supabase Cloud via the Supabase CLI |

Backend logic lives in Postgres (RLS, views, functions, triggers) and Edge Functions. The browser never holds privileged credentials; privileged operations (login lockout, PII reveal, encryption, payments, exports) run in Edge Functions. The web host holds no server secrets.

---

## Getting started

### Prerequisites

- Node.js 20+
- [Supabase CLI](https://supabase.com/docs/guides/cli)
- Docker (for the local Supabase stack)

### Setup

```bash
npm install
supabase start              # local Postgres, Auth, Storage, Studio
supabase db reset           # applies migrations and seed data
cp .env.example .env.local  # then fill in values
npm run dev
```

### Environment variables

Front end (`.env.local`, safe for the browser):

```
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
```

Edge Function secrets (`supabase/functions/.env` locally, pushed with `npm run secrets:push`). Supabase injects `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` into functions itself. **Never** put these in the front end or commit them:

```
SUPABASE_SERVICE_ROLE_KEY=
PII_ENCRYPTION_KEY=        # 32-byte base64, AES-256-GCM
PII_HMAC_KEY=              # 32-byte base64, blind indexes
PAYMENT_SECRET_KEY=        # gateway test key
PAYMENT_WEBHOOK_SECRET=
IDENTITY_API_KEY=          # NIN/BVN/CAC provider (mocked in dev)
SMS_API_KEY=
EMAIL_API_KEY=
```

---

## Target project structure

```
├── SRS.md
├── src/
│   ├── components/          # shared UI (from Lovable)
│   ├── layouts/             # PublicLayout, PortalShell
│   ├── routes/              # file-based routes (portal.*, staff.*)
│   ├── features/            # per-domain services + query hooks (src/features/<domain>/)
│   ├── lib/
│   │   ├── supabase.ts      # supabase-js client (anon key only)
│   │   ├── auth.tsx         # session, role, MFA context
│   │   └── format.ts        # naira/kobo, dates (WAT), masking helpers
│   ├── types/database.ts    # generated: supabase gen types typescript
│   └── data/mock.ts         # removed module by module as real data lands
├── supabase/
│   ├── migrations/          # all schema changes, never edit applied ones
│   ├── functions/           # Edge Functions, one folder each
│   │   └── _shared/         # crypto, cors, auth, audit helpers
│   ├── tests/               # pgTAP tests for RLS and functions
│   └── seed.sql             # synthetic demo data only
└── tests/e2e/               # Playwright
```

---

## Roles

`taxpayer`, `business_agent`, `tax_officer`, `supervisor`, `dpo`, `system_admin`. Permissions are in SRS Appendix A. Roles are stored in a `user_roles` table and added to the JWT by the custom access token hook. Never trust a role sent from the client.

---

## Non-negotiable rules

These apply to every change, by any contributor or AI assistant. A phase is not done if it breaks one.

1. **RLS on every table, deny by default.** No table is created without RLS enabled and explicit policies in the same migration.
2. **The service-role key never reaches the browser.** It is used only inside Edge Functions (and the local seed script).
3. **PII is encrypted at field level.** NIN, BVN, phone, email (in taxpayer records), address, date of birth and bank details are stored as AES-256-GCM ciphertext. Searchable identifiers also get an HMAC blind index. Store a display-safe hint (e.g. last 4 digits) beside the ciphertext so masking needs no decryption.
4. **Staff read PII only through masked views.** Full values come only from the `reveal-pii` Edge Function, which checks role, scope (LGA or case) and a stated purpose, then writes to `access_log`.
5. **Everything sensitive is audited.** Triggers write to `audit_log` (hash-chained, append-only). No client role may update or delete audit or access logs.
6. **No PII in logs, URLs, analytics, error messages or SMS.** Use IDs and masked values.
7. **Money is integer kobo** in the database and converted to naira only for display.
8. **Legal-effect decisions need a human** (assessments, TCC approval or refusal). Record who confirmed them.
9. **Schema changes only through migrations** in `supabase/migrations`. Regenerate `src/types/database.ts` after each one.
10. **Synthetic data only** outside production. Never use real NIN, BVN or taxpayer data in dev or seed files.
11. **Reference requirement IDs** in commit messages and test names, e.g. `feat(priv): consent withdrawal [FR-PRIV-02, PR-11]`.

---

## Implementation phases

Build one phase at a time. Each phase ends with working, tested code wired into the existing UI, and its checklist ticked here.

### Phase 0 — Foundations
SRS: C-05, C-07, NFR-09, NFR-10

- [x] Audit the Lovable codebase: list pages, components and every use of `mock.ts`
- [ ] Initialise `supabase/` (`supabase init`), link the cloud project, add `.env.example` *(deferred: Supabase is not started yet)*
- [ ] Add `src/lib/supabase.ts` and the type generation script *(deferred with Supabase)*
- [x] TanStack Query provider and shared query-client defaults (`src/lib/query-client.ts`; provider already existed in `__root.tsx`)
- [x] Create a data-service layer per feature so pages stop importing `mock.ts` directly (mock-backed at first, same shapes): `src/features/<domain>/`, enforced by an ESLint rule
- [x] Add lint, typecheck, Vitest, and a CI workflow (lint, typecheck, test, secret scan): `.github/workflows/ci.yml`
- [x] Lint does not enforce Prettier formatting (a repo-wide reformat is skipped); `npm run format` stays available

**Done when:** app runs unchanged against the service layer; CI is green. (`supabase start` and `db reset` move to the phase that starts Supabase.)

### Phase 1 — Authentication and roles
SRS: FR-AUTH-01 to 06, SR-05, SR-06, SR-10, SR-11

Implemented and verified live against the Supabase cloud project on 2026-10-29: `npm run verify:phase1` (20 checks) plus Vitest. The browser UI flow (QR enrolment screen, redirects) still needs a manual pass using the checklist in `supabase/SETUP.md`.

- [x] Migration: `profiles`, `user_roles`, `staff_assignments` (LGA scope), plus `auth_attempts` for lockout, all with RLS
- [x] Custom access token hook adding `app_role` and `lga_ids` claims (the reserved `role` claim must stay `authenticated`)
- [x] Wire login, logout, password reset, email/phone OTP to Supabase Auth (password sign-in goes through the `auth-login` Edge Function; phone OTP needs an SMS provider)
- [x] TOTP MFA enrolment and challenge; enforced for all staff roles (`/mfa`, guard requires `aal2`)
- [x] Route guards per role; the demo role switcher and demo navigator exist only in non-production builds without Supabase keys
- [x] Idle timeout (15 min staff, 30 min taxpayer); lockout after 5 failed attempts for 15 minutes
- [x] Seed one demo user per role (`npm run seed:demo`)

**Done when:** each demo user lands on the right portal, staff cannot skip MFA, and a taxpayer cannot read another user's profile. *(Proven live by `verify:phase1` and by guard unit tests; the pgTAP file in `supabase/tests/` is written but only runs with Docker, `npm run test:db`.)*

**Known limits:** lockout is enforced by the `auth-login` Edge Function, so it does not stop an attacker who calls Supabase Auth directly with the public anon key (Supabase's own rate limits still apply; the Pro-plan password-verification hook would close this). Pages still show mock data for signed-in users until Phases 4 to 5.

### Phase 2 — Core schema, encryption and audit
SRS: Section 8, SR-02, SR-03, SR-04, SR-07, SR-08, PR-19

Implemented and verified live on 2026-10-29: `npm run verify:phase2` (42 checks) plus Vitest. Column designs were derived from this README and the mock data shapes because SRS Section 8 text was not available; review them against the SRS.

- [x] Migrations (`20261029100000`, `...100100`, `...100200`): `lgas` (11 Gombe LGAs), `taxpayers`, `business_agents`, `tax_types`, `tax_rules`, `returns`, `documents`, `assessments`, `payments`, `tccs`, `notices`, `consents`, `dsr_requests`, `access_log`, `audit_log`, `breaches`, `dpias`, `processing_activities`, `retention_rules`; RLS on all, deny by default
- [x] `supabase/functions/_shared/crypto.ts`: AES-256-GCM (column-bound AAD), HMAC-SHA256 blind index, key versioning and `rotate()`
- [x] Masked views for staff: `taxpayers_masked`; ciphertext and blind-index columns are not selectable by any client role
- [x] Audit triggers with a hash chain; `verify_audit_chain()`; audit and access logs are append-only (even for the table owner)
- [x] Data-field purpose, basis and retention tags as column comments, exposed through the `data_catalog` view

**Done when:** a database dump shows PII only as ciphertext, tampering with an `audit_log` row is detected by `verify_audit_chain()`, and RLS tests pass for every table. *(Dump and tamper checks pass live. RLS is verified live for the tables with client access paths: taxpayers, assessments, access_log, audit_log, reference and privacy tables. A pgTAP policy-by-policy suite for every table is Phase 11.)*

**Known limits:** deleting the newest audit rows is not detectable by the chain alone (an external anchor of the latest hash would close this; planned with the Phase 9 "verify chain" button). `tax_rules` is empty: rates must come from the SRS or GIRS, not guesses. Pages still use mock data until Phases 4 to 5. The hosting row in the ROPA records the Supabase region transfer (PR-17).

### Phase 3 — Registration, identity, TIN and consent
SRS: FR-REG-01 to 08, PR-03, PR-04, PR-08, UC-01

Implemented and verified live on 2026-10-29: `npm run verify:phase3` plus Vitest. **Identity checks and OTP delivery are mocked** (`IDENTITY_MODE=mock`, `OTP_MODE=mock`); the functions refuse to run in any other mode until real providers exist. Requirement text for FR-REG-01 to 08 was not available, so behaviour follows this checklist and the prototype's 5-step form.

- [x] `register-taxpayer` Edge Function: validates, verifies identity (mock provider), checks duplicates via blind index, encrypts PII, generates the TIN (`GM-YYYY-NNNN-NNNN`, random digits), records consents; the database write is one atomic function (`register_taxpayer`)
- [x] `verify-registration-otp` Edge Function: HMAC-hashed 6-digit code, 10 minute expiry, 5 attempts, resend after 60 s, no account enumeration; the account is usable only after the code is verified
- [x] Privacy notice versions table (`privacy_notice_versions`); the current version is stored with every consent, and a stale version is rejected
- [x] Wire the 5-step registration UI (password added in step 1); "why we need this" tooltips come from the data catalog
- [x] Under-18 self-registration blocked (client and server)

**Done when:** UC-01 passes end to end, including duplicate and failed-verification paths. *(Covered live: success, wrong/expired/locked OTP, duplicate email/NIN/phone/CAC, failed and mismatching identity, under-18, missing consent, weak password, stale notice.)*

**Mock test values:** a NIN, BVN or CAC number ending in `0000` fails verification ("not found"); a NIN ending in `9999` fails ("mismatch"). With `OTP_MODE=mock` the API echoes the code as `devCode` and the form shows it; production must use a real sender and never mock mode.

**Notes:** a business is de-duplicated on its CAC number; its principal officer's NIN is stored encrypted without a blind index, so an officer who also holds an individual TIN is not blocked. Registration is an anonymous endpoint: add per-IP rate limiting (for example via a WAF) before going live, because duplicate responses can be used to probe for registered details.

### Phase 4 — Taxpayer portal: profile and filing
SRS: FR-PROF-01 to 03, FR-FILE-01 to 05, SR-12, FR-ADM-05

Implemented; verified live with `npm run verify:phase4`. Requirement text was not available, so behaviour follows this checklist. Dashboard figures, assessments and payments still show mock data until Phases 5 and 6; the dashboard's TIN card and the profile are real.

- [x] Profile on real data (masked hints); self-reveal of own PII through `reveal-own-pii`, logged in `access_log` (field names only), rate-limited to 30 per hour
- [x] Configurable tax rules: `tax_rules` seeded with **template placeholder rates** (not official), editable by a system administrator with MFA through the `admin-tax-rules` function and the new **Tax rules** screen; changes are audited with the acting admin; one rule per tax type at any date (exclusion constraint). Model: tax = max(0, amount − threshold) × rate + flat
- [x] Liability estimate computed in the database (`estimate_liability`), labelled as a placeholder while the rule is still a template
- [x] Returns: draft, edit, submit, acknowledgement number `ACK-YYYY-NNNNNN`; one filing per tax type and period; submitted returns are immutable (`file-return`, `save_return`)
- [x] Documents in a private bucket (`taxpayer-documents`): 5MB limit, PDF/JPG/PNG/CSV, random object names, real type sniffed from the bytes, scan hook (mock: EICAR), SHA-256 recorded, 60-second signed download URLs; clients have no direct storage access
- [x] PAYE schedule CSV upload (`employee_ref,gross_naira`; references, never names or NINs); totals and employee count come from the file; formula-injection characters are rejected

**Done when:** UC-03 passes and a taxpayer cannot read another taxpayer's documents. *(Covered live: filing flow, document isolation, direct storage access denied, PAYE schedule, self-reveal logging, admin rule changes.)*

**Notes:**
- **Template rates are placeholders.** PAYE 10%; Direct Assessment 15% above ₦800,000; Withholding Tax 10%; Development Levy ₦2,000 flat; Business Premises Levy ₦25,000 flat. An administrator must replace them with official rates. The single-rate model cannot express progressive bands (e.g. graduated PAYE); add bands before relying on it for those taxes.
- Tax-rate changes are not yet second-approver gated (planned with Phase 9 role approvals).
- `access_log` is append-only and references taxpayers, so a taxpayer with log entries cannot be hard-deleted. The Phase 7 erasure design must anonymise rather than delete.
- Free-text `details` and notes are excluded from the audit payload (Rule 6).
- The scan hook is a stub: connect a real engine (e.g. ClamAV) before accepting real documents.

### Phase 5 — Staff processing and assessments
SRS: FR-STAFF-01 to 05, FR-ASMT-01 to 05, PR-13, SR-07, UC-04, UC-09

Implemented; verified live with `npm run verify:phase5`. Requirement text was not available, so behaviour follows this checklist. Staff screens use real data when Supabase keys are present and the original mock data in demo mode. Payments and the revenue charts stay mock until Phase 6.

- [x] Officer queue scoped by LGA **or case assignment**: RLS and `staff_in_scope` allow a taxpayer in the staff member's LGAs, or one with a return assigned to them. Officers take a return (`claim`); a supervisor can assign one to an officer, even outside the officer's LGAs
- [x] Taxpayer search over `taxpayers_masked` only (name, TIN, LGA; hints, never ciphertext); the search term is reduced to safe characters
- [x] `reveal-pii` Edge Function: officer or supervisor with MFA, in scope, purpose from the fixed list, case reference (3 to 40 chars; a return, assessment or objection reference must belong to that taxpayer). The `access_log` row is written first (actor, role, purpose, case reference, field names), then values are decrypted; 40 reveals per hour per staff member. Taxpayers see each reveal by role and purpose only
- [x] Assessments (`assessments` function, SQL functions `staff_issue_assessment`, `staff_decide_assessment`): at or above the threshold an assessment waits for a supervisor who neither created nor last proposed it (function check plus table constraints); a rejected one returns to the officer and is never visible to the taxpayer; below the threshold it is issued at once. Who confirmed is recorded (`approved_by`, `approved_at`)
- [x] **Approval threshold is admin-configurable** (`app_settings`, edited on the Tax rules screen through `admin-tax-rules`, audited). Template default ₦500,000
- [x] Objections: the taxpayer objects within 30 days of issue; the assessment becomes Disputed and the objection goes to officer review. An officer can maintain (not on an assessment they raised) or escalate; only a supervisor can revise the amount (not on one they raised). Before and after amounts and the decider are kept
- [x] Supervisor analytics (`analytics_assessments_by_lga`, `analytics_assessments_by_tax_type`): groups of 1 to 4 show no count or amount; empty groups show zero. Supervisor, DPO and admin with MFA only
- [x] Return query: an officer can send a return back with a note the taxpayer can read; the period can then be filed again

**Done when:** an officer cannot reveal PII outside scope or without a purpose, and every reveal appears in the taxpayer's access history.  *(Covered live: out-of-scope, no-MFA, missing purpose and missing case reference all refused; every reveal appears in the taxpayer's history.)*

**Notes:**
- **Template threshold.** ₦500,000 is a placeholder. Set the official value on the Tax rules screen.
- Suppression covers each table on its own. Do not add a total row beside suppressed rows (it would let a reader subtract the hidden value). The revenue charts on the analytics page are still mock until Phase 6.
- The supervisor assignment UI is not built: the `assign` action exists in the `assessments` function and is tested, but the screens only offer Take, Review, Issue and Query.
- Search is by name, TIN or LGA. Exact search by NIN or phone through the blind indexes needs a function and is deferred.
- Staff user ids (`created_by`, `approved_by`) are readable by taxpayers on their own assessments (pseudonymous ids, no names). Hide them behind a view before go-live.
- The 30-day objection window and the "an author cannot decide their own objection" rule are assumptions; confirm against the SRS.
- Free text (remarks, reasons, notes) is kept out of the audit payload (Rule 6).

### Phase 6 — Payments and tax clearance
SRS: FR-PAY-01 to 05, FR-TCC-01 to 04, UC-05, UC-06

Implemented with **Paystack** (hosted checkout, test mode). Verified live without the gateway by `npm run verify:phase6` (payment logic, TCC, public verification); the Paystack checkout and a signed webhook need your test key (see `supabase/SETUP.md`). Requirement text was not available, so behaviour follows this checklist. The dashboard figures and revenue charts are still mock.

- [x] Payment references (`GIRS-PAY-########`, random, not derived from taxpayer data); checkout from the `payments` Edge Function: the amount is read from the assessment, card details never reach our servers (Paystack hosted page), methods card / bank transfer / USSD map to Paystack channels. A pseudonymous customer email (`<taxpayer-id>@<domain>`) goes to Paystack instead of the real address
- [x] `paystack-webhook`: raw body checked against `x-paystack-signature` (HMAC-SHA512) before anything is read; each event id is processed once (`payment_events`); amount and currency (NGN) are checked; a payment already paid is left alone. `payments` `verify` action asks Paystack directly when the browser returns, through the same idempotent `confirm_payment`, so a delayed webhook does not leave a payment unconfirmed
- [x] Settlement: a confirmed payment marks the assessment **Settled**, issues a receipt number (`RCT-YY-######`) and a notice. A second payment for an already settled assessment is stored, flagged `needs_refund` and not applied
- [x] Receipt PDF (`payments` `receipt`) with a QR to the public verification page and an HMAC signature
- [x] TCC (`tcc` function): three-year compliance check in the database (`tcc_compliance`), request, officer approval or refusal with a reason (who decided is recorded; eligibility is re-checked at approval), signed PDF with QR, valid to 31 December of the issue year
- [x] Public verification page `/verify/<code>?s=<signature>` through `verify-document`: a certificate shows only holder name, masked TIN (last group) and validity; a receipt shows no name. A wrong signature, an unknown code and a malformed code all answer "not found", so codes cannot be enumerated
- [x] Live key safety: a placeholder or malformed key disables payments; an `sk_live_` key is refused unless `PAYSTACK_MODE=live`

**Done when:** a test payment updates the assessment to Settled and a TCC verifies publicly. *(Covered live for the database path and public verification; run one Paystack test payment yourself for the gateway leg.)*

**Notes:**
- **TCC eligibility is an assumption.** For each of the three previous calendar years: no assessment awaiting approval, assessed or disputed, and no submitted return still waiting for assessment. A year with no filings counts as clear (the system holds no filing obligations to check against). The officer's approval is the safeguard. Confirm the rule against the SRS.
- "Signed" means an HMAC over the document number, checked by the verify endpoint. It is not a PKI/PAdES signature; add one if the Joint Tax Board requires it.
- Whole-assessment payments only (no part payments or instalments).
- Refunds are not built: a `needs_refund` payment is for staff to handle (Phase 9 or later).
- Paystack is a data processor: add it to the processor list and ROPA in Phase 8.
- The public verify endpoint is limited to 60 checks per caller address (hashed) every 10 minutes since 2026-12-17.
- PDFs use standard fonts, so characters outside Latin-1 (some Hausa letters) print as `?`; amounts print as `NGN`.

### Phase 7 — Privacy Center and data subject rights
SRS: FR-PRIV-01 to 07, PR-10 to PR-14, Section 4.1, 4.2, UC-07, UC-08

Implemented; verified live with `npm run verify:phase7`. Requirement text was not available, so behaviour follows this checklist. The Privacy Center uses real data when Supabase keys are present; demo mode is unchanged.

- [x] Consent list with history: every grant and withdrawal is written by a trigger to the append-only `consent_events` (existing consents were back-filled). Optional consents are changed through the `privacy` function (`set_consent`); required ones cannot be withdrawn. Withdrawal is effective in the same transaction: `consent_granted` gates optional processing, and `queue_reminder` (the only path for deadline reminders) creates nothing without the `reminders` consent
- [x] DSR submission for all six rights, behind a one-time code (`reauth_otps`: HMAC only, 10 minutes, one use, 5 attempts, 60 s resend), with a reference `DSR-YYYY-NNNN` and a 30-day due date; one open request per type
- [x] DPO handling (`dsr-handle`, DPO with MFA): review, reject with a reason, complete. Completion applies the right: **erasure becomes restriction with an explanation** (tax records kept 6 years; account restricted; BVN removed; optional consents withdrawn); restriction restricts the account; objection withdraws optional consents; rectification applies DPO-entered corrections (encrypted, blind-indexed and re-hinted in the function; a value already used by another taxpayer is refused); access and portability complete when an export is delivered
- [x] "Who accessed my data" from `access_log`: role, purpose and date only (column grants hide staff identity, case reference and field names)
- [x] `export-my-data`: JSON or PDF of everything held about the taxpayer (decrypted personal data, returns, issued assessments, payments, certificates, objections, consents and history, requests, notices, access history), behind a one-time code, stored under a random name in the private `data-exports` bucket, returned as a 10-minute signed URL; only the latest export is kept

**Done when:** each DSR type completes end to end in a test, and withdrawing consent stops the related processing. *(Covered live: all six types, the export, consent withdrawal stopping reminders.)*

**Notes:**
- OTP delivery is still mocked (`OTP_MODE=mock` echoes the code). Production needs a real sender; until then the functions refuse to run in any other mode.
- A restricted account cannot file new returns. Lifting a restriction is not built (DPO console or admin, later).
- Rectification of name, NIN or BVN is not offered here (needs identity evidence); only phone, email, address and date of birth.
- Free-text request details are stored for the DPO but kept out of the audit payload (Rule 6).

### Phase 8 — DPO console
SRS: FR-DPO-01 to 08, PR-05, PR-06, PR-16, PR-17, PR-18, UC-10, UC-11

Implemented; verified live with `npm run verify:phase8`. Requirement text was not available, so behaviour follows this checklist. All DPO screens use real data when Supabase keys are present; demo mode is unchanged. Every DPO write goes through the `dpo` Edge Function (DPO role with MFA) and is audited to the acting DPO.

- [x] Compliance dashboard on real counts (`compliance_metrics`): open and overdue requests, consents by purpose, breaches, DPIAs, ROPA, processors, retention backlog, open alerts, staff MFA. The score is the share of eight controls currently met (`complianceChecks`)
- [x] DSR management with SLA countdown (against the due date or the extension) and **one documented extension** of 30 days with a reason the data subject can read (`dsr_extend`); review, reject and complete through `dsr-handle` (rectification corrections entered in the dialog)
- [x] Breach register with a live 72-hour NDPC countdown; logging generates an NDPC notification draft and, for high or critical severity, a data-subject notice draft (no personal data in it). Status moves investigating -> contained -> notified (time recorded) -> closed; nothing is sent automatically
- [x] DPIA register (approval needs a residual risk and dates the assessment), ROPA (with the Supabase eu-north-1 cross-border transfer record), processor list (Supabase, Paystack) with data-processing-agreement status
- [x] Retention: rules editable by the DPO; a daily `pg_cron` job (`girs-retention-flag`, 02:15) **flags** expired records: unverified registrations past their period (purge) and closed accounts inactive past theirs (anonymise; the tax record stays). Nothing changes until the DPO approves the items and runs them; each item is re-checked at run time and attributed to the DPO. Expired one-time codes are removed as housekeeping
- [x] Anomaly alert: more than 50 reveals of full PII by one user within an hour raises one alert per hour (`access_log` trigger); the DPO acknowledges it
- [x] Compliance report export as CSV (formula-injection safe) or PDF; aggregates only

**Done when:** a simulated breach shows the countdown and a draft, and the purge job handles seeded expired data correctly. *(Covered live.)*

**Notes:**
- Retention covers the categories that exist in the system. Support tickets and analytics cookies do not exist yet; audit and access logs are "archive" only (they are append-only and hash-chained, so they are never purged by the job).
- `reveal-pii` already caps staff at 40 reveals per hour, so the alert is a detective control for anything that bypasses or reconfigures that limit.
- The compliance score is a simple share of controls, not an official NDPC metric.
- Processor agreements are seeded as "not signed" until the DPO records them.

### Phase 9 — Administration
SRS: FR-ADM-01 to 06, SR-07, SR-16

Implemented; verified live with `npm run verify:phase9`. Requirement text was not available, so behaviour follows this checklist. Admin screens use real data when Supabase keys are present; demo mode is unchanged. Admin writes go through the `admin-users` Edge Function (system admin with MFA and an active profile) and are audited to the acting admin.

- [x] Staff user lifecycle: create (active at once, with a one-time temporary password), suspend and deactivate (immediate: the account is banned in Supabase Auth, so sign-in and token refresh stop at once), restore (immediate). Admins cannot act on their own account, and taxpayer accounts cannot be managed here at all. The admin overview shows live platform figures (`admin_platform_stats`: counts and totals only)
- [x] Role and LGA changes, new staff and restoring access are applied by a single system admin and audited to that admin. *Changed 2026-11-03 by the project owner:* the second-approver rule was dropped for simplicity (`20261103000000_admin_single_approver.sql`); each change is still written to `role_change_requests` as an applied entry and to the audit log. New staff receive a one-time temporary password shown once to the admin (Supabase's built-in email only reaches the project team, so emailed invitations are unreliable without a custom SMTP provider); admins can issue a new one with **Reset password**
- [x] Security settings: staff and taxpayer idle timeouts are editable within bounds (`security_settings`; the browser idle timer reads them); MFA coverage per staff role; lockout and password policy shown as enforced (lockout in `auth-login`, password rules in Supabase Auth)
- [x] Audit log viewer with filters (table, action, actor role, date range, record id), paging and a **Verify chain** button (`verify_audit_chain`)
- [x] Admins provably cannot read taxpayer PII: no policy on any taxpayer table, the reveal/export functions refuse them, storage is closed, the staff list excludes taxpayer accounts, and the audit log is reached only through `audit_search`, which redacts names, TINs and free text for admins. New audit entries no longer store names or TINs at all

**Notes:**
- Password policy is enforced by Supabase Auth and changed in the project settings (Management API not wired in); the screen documents it rather than editing it.
- A role change reaches the user's token at the next refresh (at most one hour). Suspension and deactivation are immediate (ban).
- Older audit rows written before this phase may still hold names or TINs; the chain cannot be rewritten, so the viewer redacts them for admins and the DPO keeps full access.
- Tax-rate changes (Phase 4) are still single-admin; extend the same request/approve pattern to them if the SRS requires it.

**Owner's decisions, 2026-11-03:** MFA is mandatory only for system admins; it is optional for other staff, and required at sign-in once they have enrolled an authenticator (`public.has_aal2()` and `Caller.mfaOk`). Admins can delete staff accounts: role and LGAs are removed, the name cleared, and the Auth user soft-deleted so records they made keep their reference. Taxpayer accounts cannot be deleted here (erasure runs through the rights-request flow).

**Support tickets (2026-11-04):** replaces the mock Support page. A taxpayer opens a ticket (`support_tickets`, `support_messages`) with a category; privacy tickets are visible to the DPO, all others to the officers and supervisors whose LGA covers the taxpayer (RLS plus `support_staff_can`). Staff reply, resolve or reopen from **Support tickets** in the staff menu; the taxpayer is notified in-app (and by email if enabled) and replies in the same thread. Staff identities are not selectable by taxpayers (only the author's role). Ticket text is excluded from the audit payload; at most 10 tickets per taxpayer per day.

**Roles reduced (2026-11-04):** the Supervisor role is removed. Roles are taxpayer (individual or business), tax officer, DPO and system admin. The supervisor's duties moved to the system admin: approving assessments at or above the threshold, changing the amount on an objection, assigning cases, and analytics. The admin decides from queues that carry references, tax type, period and amounts but no taxpayer identity (`admin_approval_queue`, `admin_objection_queue`), so SR-16 still holds. Officers can maintain or escalate an objection (not on an assessment they raised). The enum value stays in the database but a check constraint forbids assigning it.

**Admin revenue console (2026-11-09, project owner's request):** the system admin gets a Taxpayers list and detail (name, TIN, type, LGA, status, **masked** contact hints and money summaries only, returned by `admin_taxpayer_list` / `admin_taxpayer_detail`; every detail view is written to `access_log` with the purpose "Administration review", so the taxpayer sees it in their access history), an Invoices page (assessments plus MDA catalogue invoices through `invoice_rows()`: search, paid/unpaid filter, view, pay through Paystack, receipt), a Payments log, MDA / revenue head / sub-head management (`mdas`, `revenue_heads`, `revenue_subheads`; fixed or variable amounts with an optional range; items are disabled, never deleted) and daily, monthly and yearly revenue analytics (`admin_revenue_series`, Africa/Lagos calendar). This relaxes the earlier "admins see no taxpayer data" position (SR-16) to "admins see no taxpayer *identifiers*": full NIN, BVN, phone, email, address and date of birth still need a tax officer's logged reveal. Raising and paying catalogue invoices uses the same idempotent `confirm_payment`. Taxpayer-side viewing and payment of catalogue invoices was added on 2026-12-17 (below).

**Taxpayer invoices, receipt issuer and receipt verification (2026-12-17, project owner's request):** taxpayers, individual and corporate, get an Invoices page (`/portal/invoices`) to raise a catalogue invoice for their own account, pay it and download the receipt (`payments` actions `invoice-create` and `invoice-pay`; ownership, active status and the amount range are checked in the database). Receipts show **Issued by**: the staff member or taxpayer who raised the invoice, the officer who raised the assessment, or "Self-service (online)" for the public page. The name is saved on the invoice or assessment by a database trigger, kept out of the audit log, and not shown on the public verification page. `/verify` lets anyone check a receipt or certificate by typing its number **and** signature; the number alone is refused because numbers are sequential.

### Phase 10 — Notifications
SRS: FR-NOT-01 to 03

Implemented; verified live with `npm run verify:phase10`. **SMS is out of scope for the capstone MVP** (decision of the project owner), so FR-NOT-02 is met for email only.

- [x] In-app notifications from `notices` (written by the system in earlier phases): portal list with read state, "mark as read" / "mark all read" (`mark_notices_read`, own notices only), and an unread badge on the bell for taxpayers
- [x] Email via Edge Functions: each new notice is queued once in `notification_outbox` (status only; never the address or text); `notify-dispatch` sends the queue, decrypting the address in memory only. A pg_cron job (`girs-notify-dispatch`, every 5 minutes) calls it through pg_net with a shared secret held in `internal_config` (no client access). `EMAIL_MODE=mock` records emails as "mocked"; `EMAIL_MODE=resend` sends through Resend. Outgoing text is scrubbed of anything that looks like an email address, phone or ID number, or a naira amount; emails carry no name or TIN and link to the portal. Failed sends retry up to 5 times
- [ ] ~~SMS~~ — skipped for the MVP (no SMS channel exists; the outbox only accepts `email`)
- [x] User notification preferences: email on/off and per kind (`notification_preferences`); in-app notices are always kept. Deadline reminders also need the `reminders` consent (Phase 7)

**Notes:**
- To send real email: set `EMAIL_MODE=resend`, `RESEND_API_KEY` and `EMAIL_FROM` in `supabase/functions/.env`, then `npm run secrets:push`. After changing `DISPATCH_SECRET`, run `node --env-file=.env.local scripts/configure-dispatch.mjs`.
- Staff have no notices of their own yet; their queues (review, approvals, DSRs, alerts) are the work lists.

### Phase 11 — Hardening, testing and evaluation
SRS: Sections 5, 6 and 10

Done in this repository except where marked. The SRS text of Sections 5, 6 and 10 (including NFR-01 and the acceptance checklist 10.2) was not available, so the targets below are stated assumptions.

- [x] **pgTAP for every RLS policy** (`supabase/tests/rls_policies.test.sql`, 71 checks, plus the Phase 1 suite, 12): RLS on every table; only the five service-only tables have no policy; clients hold no insert/delete grants; anonymous users read only reference data; no client can execute a security-definer function except the ones that check the caller; every one of the 50 policies is exercised with a user it admits and one it refuses (taxpayer, business agent, officers in and out of LGA scope, with and without MFA, case assignment, DPO, admin, anonymous). Runs without Docker against the linked project inside a rolled-back transaction (`npm run test:db:remote`). It found two hardening gaps, fixed in `20261030000000_hardening.sql` (write grants left on two views; EXECUTE on trigger functions) and default privileges now grant nothing to clients
- [x] **Vitest >= 70% on privacy and business logic**: enforced threshold in `vitest.config.ts`; currently about 92% statements, 85% branches over the shared rule modules (crypto, registration, filing, casework, payments, signing, privacy, DPO, admin, notifications) and the role/format helpers
- [x] **Playwright E2E** for UC-01 (register with OTP), UC-03 (file a return), UC-04 (officer assessment), UC-05 (payment settled, receipt PDF, TCC request, officer approval, public verification), UC-08 (rights request with a one-time code, data export), UC-09 (objection back to officer review), UC-10 (DPO breach with countdown and drafts), through the real UI with real MFA (`npm run test:e2e`). The gateway leg of UC-05 uses the same confirmation function as the signed webhook; a Paystack test key makes the checkout itself live
- [x] **Security headers and CSP** on every server response (`src/lib/security-headers.ts`, applied in `src/server.ts`, so they travel with the app on any host): CSP with `default-src 'self'`, the Supabase project as the only API origin, `object-src 'none'`, `frame-src 'none'`, `base-uri`/`form-action 'self'`, framing limited to Lovable's editor; HSTS on HTTPS, nosniff, Referrer-Policy, Permissions-Policy, COOP
- [ ] **OWASP ZAP scan**: not run (no Docker on the build machine). In its place `scripts/security-probe.mjs` (88 checks) covers methods, CORS, authentication of every Edge Function, forged tokens, unsigned webhooks, error leakage, anonymous table and storage access, secrets in the client bundle and headers. Run the ZAP baseline against the deployed URL before go-live (command in `supabase/SETUP.md`)
- [x] **WCAG 2.1 AA** (axe-core, serious and critical rules) on the public pages: fixed the logo link name and gold-on-white contrast (a darker `--gold-text` in light mode only); all pass. **Performance** against assumed NFR-01 targets (API p95 <= 2 s, page usable <= 3 s): PostgREST p95 about 0.3 s, Edge Functions p95 0.4–0.8 s, pages about 0.3 s on the dev server (`scripts/perf-check.mjs`, `e2e/perf.spec.ts`)
- [ ] **SRS acceptance checklist (Section 10.2)**: cannot be walked through without its text. Substitute: each phase's "Done when" above is covered by a live verification script (`npm run verify:phase1` … `verify:phase10`), and the use cases by the E2E suite. Provide Section 10.2 to map it item by item
- [x] **Final seed data and demo script**: `npm run seed:demo` (now with a second admin for the four-eyes rule) and `npm run seed:demo-data` (a demo taxpayer with three years of history, a rights request, a breach and a DPIA, all synthetic); walkthrough in `DEMO.md`

**Notes and residual risks:**
- `script-src` keeps `'unsafe-inline'` because TanStack Start streams inline hydration scripts per request; wiring a per-request nonce would remove it.
- Accessibility was automated on public pages; signed-in screens were exercised by the E2E flows but not axe-scanned page by page, and no manual screen-reader pass was done.
- Mocked providers remain (identity, OTP/SMS, email until a Resend key is set) and Paystack runs in test mode. Production also needs a decision on hosting in Nigeria (NDPA cross-border transfer, recorded in the ROPA).

---

## Working with Claude Code

Run one phase per session. Start each session with a prompt like:

```
Read README.md and SRS.md. We are implementing Phase <N> — <name>.
1. Inspect the current code relevant to this phase and summarise what exists.
2. Propose a short plan (migrations, Edge Functions, front-end changes, tests) mapped to the SRS IDs listed for this phase. Wait for my approval.
3. Implement it, following the Non-negotiable rules.
4. Run lint, typecheck and tests, and fix failures.
5. Tick the completed items in this README and list anything deferred.
```

Commit after each phase. Do not start the next phase until the current one's "Done when" checks pass.

---

## Compliance note on hosting

Supabase Cloud has no Nigerian or African region, so MVP data is stored abroad. Under NDPA this is a cross-border transfer (SRS PR-17). It is recorded in the ROPA and DPIA, and the basis is approved by the DPO. Production can move to self-hosted Supabase in a Nigerian data centre without code changes.

---

## Licence

Academic capstone project. All rights reserved by the author unless agreed otherwise with GIRS.
