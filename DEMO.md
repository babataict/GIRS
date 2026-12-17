# GIRS e-Tax — client guide and demo script

GIRS e-Tax is the online tax service of the Gombe State Internal Revenue Service. Taxpayers register, file returns, get assessed, pay and obtain a Tax Clearance Certificate. Staff process the work, and every use of personal data is controlled and recorded under the Nigeria Data Protection Act (NDPA) 2023.

This guide has three parts: **who can do what** (section 2), **a step-by-step walkthrough** you can follow in about 40 minutes (section 3), and **reference notes** (sections 4 and 5). All data in the system is **synthetic**: never enter real NINs, BVNs or card details.

- **Live site:** https://girs-ten.vercel.app
- **Local development:** http://localhost:8080 (`npm run dev`)

---

## 1. Getting started

### Your account (system administrator)
| | |
|---|---|
| Email | `babataicons@gmail.com` |
| Password | given to you privately by the developer (it is not written in this file) |
| Role | System admin |

1. Open the site and choose **Sign in → GIRS Staff**. Click the eye icon to check what you type.
2. Administrators must use an authenticator app. On first sign-in a QR code appears: scan it with Google Authenticator or Microsoft Authenticator, then enter the 6-digit code. From then on, every sign-in asks for a code.
3. Change your password: **Sign in → Forgot password?** and follow the email link.

### Create your own test users (do this first)
You are an administrator, so you create the staff you need. Do **not** use the accounts ending in `@demo.girs.example` that appear in your staff list: they belong to the developer's own testing, and deleting or suspending them would break his checks.

1. Go to **Users & roles → Add staff** and create these two (any email address works, because nothing is emailed; each must be unique):

   | Full name | Email (suggestion) | Role | LGA |
   |---|---|---|---|
   | Test Officer | `test.officer@example.com` | Tax Officer | Gombe |
   | Test DPO | `test.dpo@example.com` | Data Protection Officer | (none) |

   Optional: a second officer (`test.officer2@example.com`, Gombe) to see that an officer cannot judge an objection to an assessment they raised themselves.
2. After **Create account** a **temporary password** is shown once. Copy it and keep it (it is not stored). If you lose it, use **Reset password** on that row.
3. These users sign in at **Sign in → GIRS Staff** with their email and temporary password. The authenticator app is optional for them (**Skip for now**).
4. **Taxpayers are not created by you:** you register your own test taxpayers (step 2 of the walkthrough). You cannot see or manage taxpayer accounts as an administrator, by design.

### Tips that save time
- **Use a separate private window for each role** (you as admin, the Test Officer, the Test DPO, a taxpayer), so sessions do not mix.
- **Register test taxpayers in the Gombe LGA**, the same LGA you gave the Test Officer. Officers only see taxpayers in their LGAs.
- **SMS is not connected.** One-time codes appear on screen in a yellow banner.
- **Payments use Paystack's test mode.** Test card: `4084 0840 8408 4081`, any future expiry, CVV `408`, PIN `0000`, OTP `123456`. No real money moves.
- Staff other than administrators can skip the authenticator app ("Skip for now") and turn it on later from the header link. Once turned on, it is required at every sign-in.

---

## 2. Roles: who does what

| Role | Who they are | Can do | Cannot do |
|---|---|---|---|
| **Taxpayer** (individual or business) | A person or company registered for a TIN | Register; file returns with documents and PAYE schedules; see assessments; object to one; pay and download receipts; request a Tax Clearance Certificate; open support tickets; manage consents, request data rights and export their own data; see who accessed their data | See anyone else's records |
| **Tax Officer** | GIRS staff for one or more LGAs | Search taxpayers (masked); reveal full details with a stated purpose and case reference (logged); take and review returns; issue or query assessments; handle objections (maintain or escalate); decide clearance requests; answer support tickets | See other LGAs; approve large assessments; change an objection's amount; judge an objection to an assessment they raised themselves |
| **Data Protection Officer** | Compliance lead for the NDPA | Handle data-rights requests (access, rectification, erasure, restriction, objection, portability); log and track breaches with the 72-hour notification clock and draft notices; keep the DPIA register, record of processing and processor list; set retention rules and approve purges; export the compliance report; answer privacy tickets | Issue assessments; manage users |
| **System Admin** (you) | Platform owner | See live platform figures; list all taxpayers (individual and corporate) with masked contact details; see every invoice and payment; create invoices and pay or download receipts; manage MDAs, revenue heads and sub-heads with fixed or variable amounts; create, change, suspend, restore, delete staff and reset passwords; approve or reject large assessments; settle objections (including changing the amount); see daily, monthly and yearly revenue; set tax rates, the approval threshold and session timeouts; read the audit log and verify its integrity | See a taxpayer's full NIN, BVN, phone, email, address or date of birth (only masked values; a tax officer can reveal them with a purpose); every time you open a taxpayer it is added to that taxpayer's access history |

Every sensitive action is written to a tamper-evident audit log with who did it.

---

## 3. Step-by-step walkthrough

Follow the steps in order: each role hands work to the next. **UC** numbers refer to the use cases in the requirements document.

### Part A: Look around as the administrator
**1. Platform overview** (system admin, first look)
1. Sign in as yourself. You land on **Overview**.
2. Check the live figures: accounts by role, registered taxpayers, revenue collected, staff with authenticator, and the privacy counts.
   *Expected:* real numbers (a new system shows mostly zeros). No individual taxpayer appears anywhere.

### Part B: A taxpayer joins and files
**2. Register as an individual** (taxpayer, UC-01)
1. In a private window open the site and click **Register**.
2. Choose **Individual**; enter a name, phone (`080…`, 11 digits), email, and a password twice. Use the eye icon. The line under *Confirm password* is red until the two match, then green.
3. Identity: any 11 digits for the NIN, a birth date over 18. Address, **LGA: Gombe**.
4. Consent: tick the two required items; leave the optional ones off.
5. A one-time code appears on screen; type it and click **Verify & create account**.
   *Expected:* you land on the Dashboard with your own TIN (`GM-YYYY-…`).

**3. Look at your own data and privacy** (taxpayer, UC-07)
1. **My Profile:** NIN and phone are masked. Click the eye next to the NIN to see your own value.
2. **Privacy Center → Consent management:** switch *SMS & email reminders* on, then off, and click **History**.
   *Expected:* both changes are listed. Required consents cannot be switched off.

**4. File a return** (taxpayer, UC-03)
1. **File Returns:** tax type *Direct Assessment*, period `2025`, gross income `3000000`.
   *Expected:* **Estimated tax** shows `₦330,000` and updates as you type. It is labelled a placeholder rate.
2. Click **Save draft**, then **Continue** on the draft in the list below; then **Submit return**.
   *Expected:* an acknowledgement `ACK-…`. Filing the same period again is refused.
3. File two more: `2024` with income `6000000`, and `2023` with income `2000000`.

### Part C: The tax officer processes the work
**5. Search and reveal** (tax officer, UC-04)
1. Sign in as your **Test Officer** (private window, **Sign in → GIRS Staff**). Skip the authenticator.
2. **Taxpayer search:** find the taxpayer. NIN and phone are masked.
3. **Full view:** pick a purpose, type one of the `ACK-…` numbers as the **case reference**, choose the details, click **Reveal full details**. Click **Re-mask**.
   *Expected:* you cannot reveal without a purpose and a case reference.

**6. Review and assess** (tax officer, UC-04)
1. **Review returns → To review:** click **Take** then **Review** on the `2025` return. The proposed amount is the estimate; issue `₦330,000`.
   *Expected:* "Assessment issued": it is below the approval threshold, so it goes straight to the taxpayer. The row moves to **Processed** with the status **Assessed** and no Review button.
2. Review the `2024` return and issue `₦780,000`.
   *Expected:* "Sent to an administrator for approval". The row shows **Awaiting approval**.
3. On the `2023` return, write a note and click **Query return**.
   *Expected:* the taxpayer gets it back to correct and can file the period again.

### Part D: The administrator approves
**7. Approve the large assessment** (system admin)
1. As yourself open **Approvals queue**. The `₦780,000` assessment is listed with its tax, period, declared amount and the officer's remarks, but **no taxpayer name or TIN**.
2. Click the cross, then **Reject assessment** with no reason: a reason is required. Add a reason and reject. The return goes back to the officer.
3. As the officer, reissue it. Then approve it as the administrator.
   *Expected:* the taxpayer now sees it under **Assessments**.

**8. Tax rules and approval threshold** (system admin)
1. **Tax rules:** the rates are placeholders until you enter the official ones. Edit one rule and save; the "template" label clears. Overlapping dates are refused.
2. On the same page set the **Approval threshold** (₦500,000 by default). Assessments at or above it need your approval.

### Part E: The taxpayer responds, objects and pays
**9. Notifications and who looked at your data** (taxpayer, UC-07)
1. The bell shows the new notices. **Notifications → Email preferences** switches email on or off by type.
2. **Privacy Center → Who accessed my data:** the officer's reveal is listed with the **role and purpose**, never a name.

**10. Object to an assessment** (taxpayer, UC-09)
1. **Assessments → Object** on the `₦330,000` assessment, give a reason (within 30 days of issue).
   *Expected:* the status becomes **Disputed**.
2. As the officer, **Review returns → Objections**: **Maintain assessment** is refused (the officer raised it), so click **Escalate**.
3. As the administrator, **Approvals queue → Objections → Decide**: enter `300000` as the revised amount and **Revise amount**.
   *Expected:* the taxpayer sees `₦300,000` and a decision notice.

**11. Pay and get a receipt** (taxpayer, UC-05)
1. **Payments**, choose an assessment, a method, and click **Pay now**. Paystack's test page opens; use the test card above.
   *Expected:* you return to the portal with "Payment received"; the assessment is **Settled**; the Dashboard shows the payment.
2. Click the download icon for the receipt PDF. Scan its QR code (or open the link): the public page shows the receipt number, amount and a **masked TIN**, never a name. You can also open **Verify receipt** and type the receipt number and the digital signature printed on it.

**12. Tax Clearance Certificate** (taxpayer + officer, UC-06)
1. **Tax Clearance** shows each of the last three years as *Clear* or what is outstanding. If something is unpaid, pay it first.
2. Choose a purpose and **Submit request**.
3. As the officer: **Review returns → Clearance requests → Decide → Approve and issue**.
4. As the taxpayer: **Download** the certificate. Open its QR link in a private window.
   *Expected:* it shows the holder's name, a masked TIN and the validity date only. Change one character of the signature in the address: "We could not verify this document".

### Part F: Support, privacy rights and the DPO
**13. Support tickets** (taxpayer, officer, DPO)
1. As the taxpayer open **Support**, category *Payment issue*, add a subject and message, **Submit ticket**.
2. As the officer open **Support tickets**, find it under *Needs reply*, **Reply**.
3. As the taxpayer, the bell shows the reply; open the ticket and answer back. As the officer click **Mark resolved**.
4. Raise a ticket with category *Privacy concern*: only the **DPO** (sign in as your **Test DPO**) sees it, not the officer.

**14. Data rights** (taxpayer + DPO, UC-07 and UC-08)
1. **Privacy Center → Exercise your rights → Access my data**: write a note, click **Send me a code**, enter the on-screen code, **Submit request**.
2. Click **Download JSON**: confirm with a new code. The file holds everything the system holds about you; the access request completes automatically.
3. Submit **Rectify data** and **Erase data** the same way.
4. Sign in as your **Test DPO** and open **Rights requests**: each shows a 30-day countdown. **Extend** the rectification once (with a reason; a second extension is refused), then **Complete** it by entering a corrected address. For the erasure click **Complete**.
   *Expected:* the response tells the taxpayer that tax records are kept for 6 years, so the account is **restricted** and optional data is removed instead of deleted. A restricted taxpayer can no longer file new returns.

**15. A data breach** (DPO, UC-10)
1. **Breach management → Log breach**: a title, severity *High*, 12 records, a short description.
   *Expected:* a **72-hour countdown** to notify the regulator (NDPC) starts.
2. Click **Drafts**: a ready-to-edit notice to the NDPC and one for affected taxpayers.
3. Mark it **Contained**, then **Notify NDPC**, then **Close**.

**16. Compliance records** (DPO)
1. **DPIA register:** create one for a high-risk activity; approving it without a residual risk is refused.
2. **ROPA:** the record of processing already lists the Supabase cross-border transfer (hosting in Stockholm). Add a processor.
3. **Retention schedule:** edit a rule; **Check now** flags records past their period (none yet). Nothing is deleted without the DPO's approval.
4. **Compliance report:** export it as **CSV** or **PDF**.

### Part G: Run the platform as administrator
**17. Managing staff** (system admin)
1. You already used **Add staff** in section 1. Create one more person (for example a Tax Officer for another LGA) and note the **temporary password** shown once.
2. On a staff row use **Change role**, **Reset password**, **Suspend** (sign-in stops at once), **Restore**, and the bin icon to **delete** (asks for confirmation). You cannot act on your own account.
3. The **permissions matrix** at the bottom summarises the roles.

**18. Security and audit** (system admin)
1. **Security settings:** change the idle timeout for staff (5–60 minutes). Try a value outside the range: it is refused.
2. **Audit logs:** filter by table (for example `user_roles`) and open an entry; names and TINs show as `[redacted]`. Click **Verify chain**.
   *Expected:* "Audit chain intact": no record can be altered or removed unnoticed.
3. **Revenue analytics:** the tables at the bottom are live; groups of fewer than five records are hidden to protect privacy. The charts above them still show illustration data.
4. Click the sign-out icon: it asks for confirmation. Open the home page while signed in and use **Go to dashboard**.

### Part H: Revenue administration (system admin)
**19. Taxpayers** (system admin)
1. **Platform → Taxpayers:** the list of everyone registered, with type (Individual or Corporate), LGA, status, what they owe and what they have paid. Search by name or TIN and filter by type or status.
2. Click **View** on one: masked contact details, counts, totals, their latest invoices and payments.
   *Expected:* identifiers are masked. As that taxpayer, **Privacy Center → Who accessed my data** now lists "Administration review" by a *system admin*, with no name.

**20. MDAs, revenue heads and sub-heads** (system admin)
1. **Revenue → Manage MDAs:** GIRS is there already, with *Personal Income Tax* (PAYE and Direct Assessment, variable amounts) and *Levies* (Development Levy and Business Premises Levy, fixed amounts). The amounts are placeholders.
2. Click **Add MDA** (for example code `LANDS`, name "Ministry of Lands"), select it, then **Add revenue head** (`FEES`, "Land fees"), then **Add sub-head**:
   - *Fixed:* `COFO`, "Certificate of Occupancy fee", amount `50000`.
   - *Variable:* `SURVEY`, "Survey charge", minimum `10000`, maximum `500000`.
3. **Disable** a sub-head: it can no longer be invoiced. Nothing is deleted, so past invoices keep their names.

**20b. Invoices** (taxpayer, individual or corporate)
1. **Taxes → Invoices → Create invoice:** choose the MDA, revenue head and sub-head, enter the amount if it is variable, and create it.
2. The invoice opens: choose a method and **Pay now**. When you come back, open it again to **Download receipt**. "Issued by" shows who raised the invoice.

**21. Invoices** (system admin)
1. **Platform → Invoices** lists every invoice: assessments issued to taxpayers and fees from the catalogue. Use the **search bar** (invoice number, taxpayer, TIN or item) and the **All / Unpaid / Paid** tabs.
2. **Create invoice:** search a taxpayer (active ones only), choose MDA, revenue head and sub-head. A fixed item shows its amount; a variable one asks for the amount and shows the allowed range. Amounts outside the range are refused.
3. Click **View** on an unpaid invoice: all the details. Choose a method and **Pay now** (Paystack test card): you come back to the page and the invoice shows **Paid**. A cancelled invoice cannot be paid; an assessment under objection cannot be paid until the objection is decided.
4. On a paid invoice click **Download receipt**: the PDF, with its QR code, matches what the taxpayer gets.

**22. Payments and revenue** (system admin)
1. **Platform → Payments:** every payment attempt with date, payment reference, receipt number, taxpayer, what it was for, MDA, amount, method and status. Filter by status and date range, search by reference, receipt, name or TIN, and download receipts.
2. **Revenue → Revenue analytics:** switch between **Daily** (last 30 days), **Monthly** (last 12 months) and **Yearly** (last 5 years). The cards show the total, the number of payments, the average and the best period; below are the chart and a table of where the money came from (by tax or by MDA > head > sub-head).

### Part I: Pay without signing in (public page)

1. Open the site while signed out and choose **Pay tax** (header or the home page button), or go to `/pay`.
2. **Registered taxpayer** (tab "I have a TIN"): type a TIN, phone number, email, name or business name and press Find. TIN, phone and email find one account exactly; a name shows up to six matches with the name partly hidden. Select yours.
3. You see what you owe (issued assessments and unpaid MDA invoices). Press **Pay** on one, or use **Pay another fee** to pick MDA, revenue head and fee.
4. **Not registered** (tab "I am not registered"): pick the MDA, revenue head and fee (enter the amount for a variable fee), add your name or business name, phone and email, and press Proceed to pay.
5. Pay on Paystack's page with a test card. You return to a status page; press **Download receipt**. The receipt works in the same browser that paid.
6. As admin, the payment appears in **Invoices** and **Payments**; a guest shows as "Guest payer" with TIN "Not registered".

### Part J: Roles, permissions, dashboard and reports (system admin)

1. **Users & roles**: under "Roles and permissions" press **Create role**, name it (for example "Records officer"), tick the permissions it should have and save. Permissions cover viewing and editing taxpayers, invoices (view, create, pay, cancel), the payment log, MDA setup, analytics, reports, staff and roles.
2. Add a staff member or press **Change role** on one. Choose System Admin, a custom role, Tax Officer or DPO. For an administration role the permission list appears pre-ticked from the role; tick or untick to give that person more or less. Sign in as that person to see only the pages their permissions allow.
3. **Taxpayers**: open a taxpayer and press **Edit record** (needs "Edit taxpayer records") to change name, LGA, status, phone or email.
4. **Invoices**: after **Create invoice**, a "Complete payment" window opens. Press **Pay now** to go straight to the payment page, or **Cancel** to leave the invoice unpaid.
5. **Overview**: key figures (today, this month, overall, outstanding, collection rate, taxpayers) and charts: daily and monthly collections, by MDA, by payment method, paid against unpaid, top payers.
6. **Collection reports**: pick dates (or a preset), an MDA and a method; see totals, charts and the payment list, then **Download CSV** or **Print / PDF**. The **Monthly report** tab lists every month and opens a full report for it. **Taxpayer performance** ranks taxpayers by billed against paid.
7. Download any paid invoice's receipt: it is now an A5 landscape page with the GIRS logo and a verification QR code.

### Optional: a business taxpayer
1. **Register → Business** (Gombe): business name, CAC number (`RC-1234567`), the principal officer's NIN.
2. **File Returns → PAYE:** upload a CSV with the header `employee_ref,gross_naira` and rows such as `EMP001,150000`. The total and employee count come from the file. Names or ID numbers are not accepted, and a cell starting with `=` is rejected.

---

## 4. What is real and what is simulated

| Item | Status |
|---|---|
| Registration, filing, assessments, approvals, objections, payments, receipts, certificates, support, privacy rights, breaches, audit | Real, stored in the database |
| Payments | Real Paystack **test mode**. Switch to live only with a live key and `PAYSTACK_MODE=live` |
| Identity check (NIN/BVN/CAC) and SMS codes | **Simulated.** Codes appear on screen |
| Emails (notifications) | Recorded but **not sent** until an email provider key is added |
| Tax rates and approval threshold | **Placeholders** until the official values are entered under *Tax rules* |
| Some charts (Revenue analytics, top section) | Illustration data |
| Hosting | Supabase Stockholm: recorded as a cross-border transfer for the DPO to approve |

## 5. Troubleshooting and maintenance
- **Can't see a taxpayer as the officer?** Their LGA is not one the officer covers. Register in **Gombe**.
- **"Online payment is not available yet"?** The Paystack key is missing or invalid.
- **Locked out?** Five wrong passwords lock an account for 15 minutes.
- **Lost the authenticator app?** Contact the developer to clear it, then sign in and enrol a new one.
- **Starting fresh** (developer, from the project folder): `npm run reset:demo-data` removes the test records and keeps every account. `npm run seed:demo-data` adds sample history. `npm run seed:demo` resets the demo accounts' passwords.
- **Invoices raised by the admin** can be paid by the admin from the Invoices page (for example a payment at the counter) or by the taxpayer from their own Invoices page.
- **Evidence for reviewers:** `npm test`, `npm run test:db:remote` (security rules), `npm run test:e2e` (browser flows), `scripts/security-probe.mjs`.
