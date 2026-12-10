// All mock data lives here so it can be swapped for real APIs later.

export const GOMBE_LGAS = [
  "Akko", "Balanga", "Billiri", "Dukku", "Funakaye", "Gombe",
  "Kaltungo", "Kwami", "Nafada", "Shongom", "Yamaltu/Deba",
] as const;

export const TAX_TYPES = [
  { id: "paye", name: "PAYE", desc: "Pay-As-You-Earn deducted from employee salaries." },
  { id: "da", name: "Direct Assessment", desc: "For self-employed individuals and professionals." },
  { id: "wht", name: "Withholding Tax", desc: "Advance tax deducted on contract payments." },
  { id: "dl", name: "Development Levy", desc: "Annual levy on taxable adults in Gombe State." },
  { id: "bpl", name: "Business Premises Levy", desc: "Registration & renewal of business premises." },
];

export const taxpayer = {
  name: "Aisha Bello Abubakar",
  tin: "GM-2024-0083-4471",
  type: "Individual",
  nin: "****-***-4821",
  ninFull: "2381-904-4821",
  bvn: "*******3390",
  bvnFull: "22145673390",
  phone: "080****5612",
  phoneFull: "08031245612",
  email: "a***@gmail.com",
  emailFull: "aisha.bello@gmail.com",
  dob: "**/**/1988",
  dobFull: "14/03/1988",
  address: "No. 14 Bauchi Road, Gombe",
  lga: "Gombe",
  occupation: "Pharmacist",
  registered: "12 Feb 2024",
};

export const monthlyPayments = [
  { month: "Jan", amount: 45000 }, { month: "Feb", amount: 45000 },
  { month: "Mar", amount: 62000 }, { month: "Apr", amount: 45000 },
  { month: "May", amount: 45000 }, { month: "Jun", amount: 98000 },
  { month: "Jul", amount: 45000 }, { month: "Aug", amount: 45000 },
  { month: "Sep", amount: 51000 }, { month: "Oct", amount: 45000 },
  { month: "Nov", amount: 0 }, { month: "Dec", amount: 0 },
];

export type Status =
  | "Pending" | "Assessed" | "Disputed" | "Settled" | "Paid" | "Failed"
  | "Approved" | "Rejected" | "In Review" | "Issued" | "Open" | "Closed"
  | "Overdue" | "Completed" | "Active" | "Withdrawn" | "Success" | "Notified"
  | "Contained" | "Investigating" | "Draft";

export const assessments = [
  { id: "ASM-24-10293", type: "Direct Assessment", period: "2025", amount: 540000, due: "31 Mar 2026", status: "Assessed" as Status },
  { id: "ASM-24-10155", type: "Development Levy", period: "2026", amount: 2000, due: "30 Jun 2026", status: "Pending" as Status },
  { id: "ASM-24-09871", type: "Business Premises Levy", period: "2026", amount: 25000, due: "31 Jan 2026", status: "Disputed" as Status },
  { id: "ASM-23-08812", type: "Direct Assessment", period: "2024", amount: 480000, due: "31 Mar 2025", status: "Settled" as Status },
  { id: "ASM-23-07704", type: "Development Levy", period: "2025", amount: 2000, due: "30 Jun 2025", status: "Settled" as Status },
];

export const payments = [
  { ref: "GIRS-PAY-883021", date: "02 Oct 2026", type: "PAYE", method: "Card", amount: 45000, status: "Paid" as Status },
  { ref: "GIRS-PAY-871145", date: "04 Sep 2026", type: "Direct Assessment", method: "Bank Transfer", amount: 51000, status: "Paid" as Status },
  { ref: "GIRS-PAY-860310", date: "03 Aug 2026", type: "PAYE", method: "USSD", amount: 45000, status: "Paid" as Status },
  { ref: "GIRS-PAY-851902", date: "01 Jul 2026", type: "PAYE", method: "Card", amount: 45000, status: "Failed" as Status },
  { ref: "GIRS-PAY-842277", date: "12 Jun 2026", type: "Business Premises Levy", method: "Bank Transfer", amount: 98000, status: "Paid" as Status },
];

export const deadlines = [
  { title: "PAYE monthly remittance", date: "10 Nov 2026", days: 13 },
  { title: "Development Levy 2026", date: "30 Nov 2026", days: 33 },
  { title: "Annual returns (Form A)", date: "31 Mar 2027", days: 154 },
];

export type Consent = { id: string; label: string; required: boolean; granted: boolean; given: string | null; withdrawn: string | null };
export const consents: Consent[] = [
  { id: "c1", label: "Processing of identity data (NIN/BVN) for TIN generation", required: true, granted: true, given: "12 Feb 2024", withdrawn: null as string | null },
  { id: "c2", label: "SMS & email reminders for tax deadlines", required: false, granted: true, given: "12 Feb 2024", withdrawn: null },
  { id: "c3", label: "Sharing data with FIRS for Joint Tax Board reconciliation", required: false, granted: false, given: "12 Feb 2024", withdrawn: "03 Jun 2026" },
  { id: "c4", label: "Use of anonymised data for revenue research & statistics", required: false, granted: true, given: "20 Mar 2025", withdrawn: null },
  { id: "c5", label: "Marketing of new GIRS e-services", required: false, granted: false, given: null as string | null, withdrawn: null },
];

export const rightsRequests = [
  { id: "DSR-2026-0142", type: "Access my data", submitted: "15 Oct 2026", deadline: "14 Nov 2026", status: "In Review" as Status },
  { id: "DSR-2026-0098", type: "Rectify data", submitted: "02 Aug 2026", deadline: "01 Sep 2026", status: "Completed" as Status },
];

export const accessLog = [
  { role: "Tax Officer", officer: "Officer #T-0217", purpose: "Assessment review", ts: "26 Oct 2026, 10:42" },
  { role: "Supervisor", officer: "Officer #S-0031", purpose: "Approval of assessment ASM-24-10293", ts: "26 Oct 2026, 14:05" },
  { role: "Tax Officer", officer: "Officer #T-0144", purpose: "Taxpayer support ticket #4471", ts: "18 Sep 2026, 09:13" },
  { role: "System (automated)", officer: "Billing engine", purpose: "Monthly PAYE reconciliation", ts: "01 Sep 2026, 00:00" },
];

export const notifications = [
  { id: 1, title: "Payment received", body: "₦45,000 PAYE payment for October confirmed.", time: "2 days ago", read: false },
  { id: 2, title: "Assessment issued", body: "Direct Assessment ASM-24-10293 is ready for review.", time: "4 days ago", read: false },
  { id: 3, title: "Your data was accessed", body: "A Supervisor viewed your profile for assessment approval.", time: "4 days ago", read: true },
  { id: 4, title: "Privacy notice updated", body: "We updated our retention schedule. Review the changes.", time: "3 weeks ago", read: true },
];

export const taxpayers = [
  { tin: "GM-2024-0083-4471", name: "Aisha Bello Abubakar", nin: "****-***-4821", phone: "080****5612", lga: "Gombe", type: "Individual" },
  { tin: "GM-2023-0012-1190", name: "Ibrahim Musa Dukku", nin: "****-***-7702", phone: "070****3381", lga: "Dukku", type: "Individual" },
  { tin: "GM-2022-0440-0091", name: "Tangale Agro Ventures Ltd", nin: "RC-*****21", phone: "081****0045", lga: "Billiri", type: "Business" },
  { tin: "GM-2025-0201-5523", name: "Fatima Yakubu Kwami", nin: "****-***-1156", phone: "090****8812", lga: "Kwami", type: "Individual" },
  { tin: "GM-2021-0901-3302", name: "Kaltungo Builders Nig. Ltd", nin: "RC-*****87", phone: "080****2290", lga: "Kaltungo", type: "Business" },
];

export const returnsQueue = [
  { id: "RTN-88120", taxpayer: "Ibrahim Musa Dukku", type: "Direct Assessment", year: "2025", declared: 3_600_000, submitted: "24 Oct 2026", status: "Pending" as Status },
  { id: "RTN-88104", taxpayer: "Tangale Agro Ventures Ltd", type: "Withholding Tax", year: "2026 Q3", declared: 12_400_000, submitted: "22 Oct 2026", status: "In Review" as Status },
  { id: "RTN-88077", taxpayer: "Fatima Yakubu Kwami", type: "Development Levy", year: "2026", declared: 0, submitted: "20 Oct 2026", status: "Pending" as Status },
  { id: "RTN-88041", taxpayer: "Kaltungo Builders Nig. Ltd", type: "PAYE", year: "Sep 2026", declared: 8_900_000, submitted: "15 Oct 2026", status: "Approved" as Status },
];

export const approvals = [
  { id: "APR-3301", item: "Assessment ASM-24-10293", officer: "Hauwa Ali (T-0217)", amount: 540000, raised: "26 Oct 2026", status: "Pending" as Status },
  { id: "APR-3298", item: "Refund request — Tangale Agro", officer: "Usman Garba (T-0144)", amount: 215000, raised: "25 Oct 2026", status: "Pending" as Status },
  { id: "APR-3290", item: "TCC — Kaltungo Builders", officer: "Hauwa Ali (T-0217)", amount: 0, raised: "23 Oct 2026", status: "Pending" as Status },
  { id: "APR-3277", item: "Penalty waiver — F. Yakubu", officer: "Zainab Idris (T-0092)", amount: 18000, raised: "19 Oct 2026", status: "Approved" as Status },
];

export const revenueByType = [
  { name: "PAYE", value: 4_820_000_000 },
  { name: "Direct Assessment", value: 1_240_000_000 },
  { name: "Withholding Tax", value: 960_000_000 },
  { name: "Development Levy", value: 180_000_000 },
  { name: "Business Premises", value: 310_000_000 },
];

export const revenueByLga = GOMBE_LGAS.map((lga, i) => ({
  lga,
  value: [210, 95, 180, 120, 88, 1450, 160, 102, 70, 84, 140][i]! * 1_000_000,
}));

export const monthlyRevenue = [
  ["Jan", 590, 540], ["Feb", 610, 560], ["Mar", 880, 700], ["Apr", 640, 600],
  ["May", 655, 610], ["Jun", 720, 650], ["Jul", 690, 660], ["Aug", 705, 670],
  ["Sep", 740, 690], ["Oct", 780, 700],
].map(([month, actual, target]) => ({ month: month as string, actual: (actual as number) * 1e6, target: (target as number) * 1e6 }));

export const dsrAdmin = [
  { id: "DSR-2026-0142", subject: "A. B. Abubakar", type: "Access", submitted: "15 Oct 2026", daysLeft: 17, status: "In Review" as Status },
  { id: "DSR-2026-0139", subject: "I. M. Dukku", type: "Erasure", submitted: "05 Oct 2026", daysLeft: 7, status: "In Review" as Status },
  { id: "DSR-2026-0131", subject: "F. Y. Kwami", type: "Rectification", submitted: "22 Sep 2026", daysLeft: -6, status: "Overdue" as Status },
  { id: "DSR-2026-0127", subject: "S. Danjuma", type: "Portability", submitted: "19 Sep 2026", daysLeft: 2, status: "Pending" as Status },
  { id: "DSR-2026-0120", subject: "M. Lawan", type: "Objection", submitted: "10 Sep 2026", daysLeft: 0, status: "Completed" as Status },
];

export const breaches = [
  { id: "BR-2026-004", title: "Misdirected email with assessment PDF", detected: new Date(Date.now() - 20 * 3600e3).toISOString(), severity: "Medium", records: 1, status: "Investigating" as Status },
  { id: "BR-2026-003", title: "Lost officer laptop (encrypted)", detected: new Date(Date.now() - 60 * 3600e3).toISOString(), severity: "High", records: 340, status: "Contained" as Status },
  { id: "BR-2026-002", title: "Phishing attempt on staff accounts", detected: "2026-06-11T09:00:00Z", severity: "Low", records: 0, status: "Closed" as Status },
  { id: "BR-2026-001", title: "Unauthorised API scraping attempt", detected: "2026-02-02T14:00:00Z", severity: "Critical", records: 1200, status: "Notified" as Status },
];

export const dpias = [
  { id: "DPIA-07", project: "BVN-based identity verification", owner: "ICT Dept", risk: "High", date: "Aug 2026", status: "Approved" as Status },
  { id: "DPIA-06", project: "Mobile USSD payment channel", owner: "Revenue Ops", risk: "Medium", date: "May 2026", status: "Approved" as Status },
  { id: "DPIA-05", project: "AI-assisted audit risk scoring", owner: "Audit Unit", risk: "High", date: "Oct 2026", status: "In Review" as Status },
  { id: "DPIA-04", project: "CCTV at revenue offices", owner: "Admin", risk: "Low", date: "Jan 2026", status: "Draft" as Status },
];

export const retention = [
  { category: "Taxpayer identity records", period: "6 years after last activity", basis: "Tax law obligation", next: "01 Jan 2027", records: 182_440 },
  { category: "Payment transactions", period: "6 years", basis: "Legal obligation", next: "01 Jan 2027", records: 1_204_330 },
  { category: "Support tickets", period: "2 years", basis: "Legitimate interest", next: "30 Nov 2026", records: 8_812 },
  { category: "Access & audit logs", period: "3 years", basis: "Security / accountability", next: "15 Dec 2026", records: 4_550_210 },
  { category: "Cookie / analytics data", period: "13 months", basis: "Consent", next: "01 Nov 2026", records: 61_220 },
  { category: "Rejected registrations", period: "90 days", basis: "Data minimisation", next: "05 Nov 2026", records: 412 },
];

export const ropa = [
  { activity: "Taxpayer registration & TIN issuance", purpose: "Identify taxpayers", basis: "Legal obligation", data: "Name, NIN, BVN, address", recipients: "JTB, NIMC", transfer: "None" },
  { activity: "Tax assessment", purpose: "Determine liability", basis: "Public task", data: "Income, returns", recipients: "Internal", transfer: "None" },
  { activity: "e-Payment processing", purpose: "Collect revenue", basis: "Contract / legal", data: "Payment ref, amount", recipients: "Payment gateway, banks", transfer: "None" },
  { activity: "Deadline reminders", purpose: "Taxpayer engagement", basis: "Consent", data: "Phone, email", recipients: "SMS provider", transfer: "None" },
  { activity: "Cloud backup", purpose: "Business continuity", basis: "Legitimate interest", data: "Encrypted DB snapshots", recipients: "Hosting provider", transfer: "Adequacy-assessed (SCCs)" },
];

export const staffUsers = [
  { name: "Hauwa Ali", email: "h.ali@girs.gm.gov.ng", role: "Tax Officer", mfa: true, last: "Today, 09:12", active: true },
  { name: "Usman Garba", email: "u.garba@girs.gm.gov.ng", role: "Tax Officer", mfa: true, last: "Yesterday", active: true },
  { name: "Aminu Shehu", email: "a.shehu@girs.gm.gov.ng", role: "Supervisor", mfa: true, last: "Today, 08:40", active: true },
  { name: "Dr. Rakiya Mohammed", email: "dpo@girs.gm.gov.ng", role: "Data Protection Officer", mfa: true, last: "Today, 10:01", active: true },
  { name: "Samuel Bitrus", email: "s.bitrus@girs.gm.gov.ng", role: "System Admin", mfa: true, last: "Today, 07:55", active: true },
  { name: "Zainab Idris", email: "z.idris@girs.gm.gov.ng", role: "Tax Officer", mfa: false, last: "12 days ago", active: false },
];

export const PERMISSIONS = ["View taxpayers", "Reveal PII", "Issue assessments", "Approve", "Analytics", "Privacy admin", "User admin", "Audit logs"];
export const ROLE_MATRIX: Record<string, boolean[]> = {
  "Tax Officer": [true, true, true, false, false, false, false, false],
  "Data Protection Officer": [true, false, false, false, true, true, false, true],
  // Approves large assessments and objection amounts and sees analytics, but never taxpayer identities.
  "System Admin": [false, false, false, true, true, false, true, true],
};

export const auditLogs = [
  { user: "h.ali", action: "REVEAL_PII", resource: "Taxpayer GM-2024-0083-4471", ip: "10.12.4.21", ts: "28 Oct 2026 10:42:11", status: "Success" as Status },
  { user: "a.shehu", action: "APPROVE", resource: "Assessment ASM-24-10293", ip: "10.12.4.33", ts: "28 Oct 2026 10:05:52", status: "Success" as Status },
  { user: "z.idris", action: "LOGIN", resource: "Staff portal", ip: "102.89.33.10", ts: "28 Oct 2026 09:58:03", status: "Failed" as Status },
  { user: "s.bitrus", action: "UPDATE_ROLE", resource: "User u.garba", ip: "10.12.4.2", ts: "27 Oct 2026 16:20:41", status: "Success" as Status },
  { user: "dpo", action: "EXPORT_REPORT", resource: "NDPA compliance Q3", ip: "10.12.4.18", ts: "27 Oct 2026 12:11:09", status: "Success" as Status },
  { user: "u.garba", action: "VIEW", resource: "Return RTN-88104", ip: "10.12.4.40", ts: "27 Oct 2026 11:03:27", status: "Success" as Status },
  { user: "unknown", action: "LOGIN", resource: "Staff portal", ip: "185.220.101.4", ts: "26 Oct 2026 02:14:55", status: "Failed" as Status },
];

export const faqs = [
  { q: "How do I get a Gombe State TIN?", a: "Register online as an individual or business. After identity verification with your NIN or CAC number, your TIN is generated instantly." },
  { q: "Is my NIN and BVN safe?", a: "Yes. Identity numbers are encrypted at rest and in transit, masked on every screen, and only revealed to authorised officers who record a lawful purpose." },
  { q: "Which payment methods are supported?", a: "Debit cards, bank transfer and USSD from all major Nigerian banks. You receive an e-receipt immediately." },
  { q: "Can I withdraw my consent?", a: "Yes. Optional consents can be withdrawn anytime from the Privacy Center. Processing required by tax law continues on its lawful basis." },
  { q: "How do I get a Tax Clearance Certificate?", a: "Once your last three years are settled, request a TCC from your portal. Most requests are processed within 48 hours." },
];
