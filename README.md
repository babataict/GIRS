# Gombe Tax Compass


"GIRS e-Tax — Privacy-Preserving Electronic Tax Administration System"
for Gombe State Internal Revenue Service (GIRS), Nigeria, designed for compliance with the Nigeria Data Protection Act (NDPA) 2023.

TECH: React + TypeScript + Tailwind + shadcn/ui + lucide-react icons + Recharts. React Router for pages. Put all mock data in /src/data/mock.ts so it can be replaced with real APIs later. Keep components reusable and well organized (/components, /pages, /layouts).

DESIGN STYLE:
- Professional, trustworthy government fintech look. Clean, modern, lots of white space.
- Primary: deep green (#0B6E4F), secondary: navy (#0F2A44), accent: gold (#D4A017). Neutral grays. Support light and dark mode.
- Font: Inter. Rounded-xl cards, soft shadows, clear tables, status badges.
- Use a simple placeholder shield/emblem icon for the logo (no official logos).
- Fully responsive (mobile, tablet, desktop). Currency in Naira (₦).
- Show privacy cues throughout: lock icons, "Data encrypted" badges, masked personal data (e.g. NIN: ****-***-4821, phone: 080****5612) with a "reveal" eye icon.

PUBLIC PAGES:
1. Landing page: hero ("Pay your Gombe State taxes securely — your data protected under NDPA 2023"), features (online filing, e-payment, TIN generation, privacy-by-design), tax types offered, how it works (3 steps), privacy commitment section, FAQ, footer with links to Privacy Notice and Data Protection Officer contact.
2. Privacy Notice page: structured sections — data we collect, lawful basis for processing, purpose, retention period, your rights under NDPA 2023, data sharing, cross-border transfer, contact DPO, how to complain to the Nigeria Data Protection Commission (NDPC).
3. Login page and multi-step Registration page (Individual or Business): step 1 basic info, step 2 identity (NIN/BVN or CAC number), step 3 address/LGA (dropdown of the 11 Gombe LGAs), step 4 explicit granular consent checkboxes (unticked by default) with links to privacy notice, step 5 OTP verification screen (UI only). Show a "Why we need this" tooltip next to each sensitive field (data minimization).
4. Cookie consent banner with Accept necessary only / Customize / Accept all.

TAXPAYER PORTAL (sidebar layout):
- Dashboard: TIN card, tax liability summary, outstanding balance, recent payments, upcoming deadlines, compliance status, chart of payments over the year.
- My Profile: masked personal data, edit request button.
- File Returns: form for tax types (PAYE, Direct Assessment, Withholding Tax, Development Levy, Business Premises Levy), with file upload area.
- Assessments: list with status badges (Pending, Assessed, Disputed, Settled).
- Payments: make payment page (select assessment, choose method: card, bank transfer, USSD — UI only), payment history table, downloadable receipt preview.
- Tax Clearance Certificate: request and view status, certificate preview card.
- Privacy Center (important): 
  • Consent management — toggle each consent on/off with date given/withdrawn history.
  • Data subject rights requests — buttons to request: Access my data, Rectify data, Erase data, Data portability (download), Object to processing, Restrict processing. Each opens a form; show a requests table with status and response deadline.
  • "Who accessed my data" log — table of staff role, purpose, timestamp.
  • Download my data (JSON/PDF button, UI only).
- Notifications and Support (ticket form).

STAFF / ADMIN PORTAL (separate sidebar layout, role switcher in header for demo: Tax Officer, Supervisor, Data Protection Officer, System Admin):
- Tax Officer: taxpayer search (results show masked data; full view requires selecting a "purpose of access" dropdown before revealing), review returns, issue assessments.
- Supervisor: approvals queue, revenue analytics dashboard (revenue by tax type, by LGA, monthly trend charts, KPI cards).
- Data Protection Officer (DPO) Dashboard:
  • Compliance score gauge and KPI cards (open rights requests, overdue requests, active consents, breaches this year).
  • Data subject requests management table with SLA countdown.
  • Consent records overview.
  • Data Breach Management: log a breach form, list of incidents with a 72-hour NDPC notification countdown timer, severity badges, affected records count.
  • DPIA (Data Protection Impact Assessment) register: list and create form.
  • Data retention schedule: table of data categories, retention period, next purge date.
  • Processing activities register (ROPA).
  • Compliance report page with "Export report" button.
- System Admin: user and role management (RBAC table with permissions matrix), audit logs (filterable table: user, action, resource, IP, timestamp, status), security settings page (MFA enforcement, session timeout, password policy toggles), system health cards.

GENERAL:
- Add a demo landing toggle so I can easily open: Public site, Taxpayer portal, Staff portal (no real login needed — login buttons just navigate).
- Use realistic Nigerian mock names, Gombe LGAs, and ₦ amounts.
- Empty states, loading skeletons, and toast notifications for actions.
- Accessible: proper labels, contrast, keyboard navigation.
- Do not implement any real authentication, database, or payment integration — UI and mock data only.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
