// DPO console rules [FR-DPO-01..08, PR-05, PR-06, PR-16..18]. Pure and dependency-free so Vitest can test it.
export const SEVERITIES = ["low", "medium", "high", "critical"] as const;
export const BREACH_STATUSES = ["investigating", "contained", "notified", "closed"] as const;
export const RISKS = ["low", "medium", "high"] as const;
export const DPIA_STATUSES = ["draft", "in_review", "approved"] as const;
export const RETENTION_ACTIONS = ["purge", "anonymise", "archive"] as const;
export const NDPC_HOURS = 72;

type Result<T> = { ok: true; value: T } | { ok: false; fields: Record<string, string> };
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === "string" && (list as readonly string[]).includes(v);

export type BreachInput = { title: string; description: string; severity: (typeof SEVERITIES)[number]; recordsAffected: number; detectedAt: string; dataCategories: string; consequences: string; measures: string };

export function validateBreach(raw: unknown, now: Date = new Date()): Result<BreachInput> {
  const r = (raw ?? {}) as Record<string, unknown>;
  const f: Record<string, string> = {};
  const title = str(r["title"], 200);
  if (title.length < 5) f["title"] = "Describe the incident in a few words";
  if (!oneOf(SEVERITIES, r["severity"])) f["severity"] = "Choose a severity";
  const records = r["recordsAffected"];
  if (typeof records !== "number" || !Number.isInteger(records) || records < 0 || records > 100_000_000) f["recordsAffected"] = "Enter a whole number";
  const detected = r["detectedAt"] == null || r["detectedAt"] === "" ? now.toISOString() : r["detectedAt"];
  const t = typeof detected === "string" ? Date.parse(detected) : NaN;
  if (Number.isNaN(t)) f["detectedAt"] = "Enter when the breach was detected";
  else if (t > now.getTime() + 60_000) f["detectedAt"] = "The detection time cannot be in the future";
  if (Object.keys(f).length) return { ok: false, fields: f };
  return {
    ok: true,
    value: {
      title, description: str(r["description"], 4000), severity: r["severity"] as BreachInput["severity"], recordsAffected: records as number,
      detectedAt: new Date(t).toISOString(), dataCategories: str(r["dataCategories"], 500), consequences: str(r["consequences"], 2000), measures: str(r["measures"], 2000),
    },
  };
}

/** Hours left before the NDPC must be notified (negative when overdue). */
export const hoursLeft = (detectedAt: string, now: number = Date.now()) => (Date.parse(detectedAt) + NDPC_HOURS * 3600_000 - now) / 3600_000;

/** Draft notification to the NDPC (NDPA 2023 s.40). The DPO edits and sends it; nothing is sent automatically. */
export function ndpcDraft(b: BreachInput & { reference: string }, controller = "Gombe State Internal Revenue Service (GIRS)"): string {
  const deadline = new Date(Date.parse(b.detectedAt) + NDPC_HOURS * 3600_000).toISOString().replace("T", " ").slice(0, 16) + " UTC";
  return [
    "To: Nigeria Data Protection Commission",
    `Subject: Personal data breach notification - ${b.reference}`,
    "",
    `Controller: ${controller}`,
    `Reference: ${b.reference}`,
    `Detected: ${b.detectedAt.replace("T", " ").slice(0, 16)} UTC (notification due by ${deadline})`,
    `Nature of the breach: ${b.title}`,
    b.description ? `Description: ${b.description}` : "Description: [to be completed]",
    `Categories of personal data: ${b.dataCategories || "[to be completed]"}`,
    `Approximate number of data subjects / records: ${b.recordsAffected}`,
    `Severity (internal assessment): ${b.severity}`,
    `Likely consequences: ${b.consequences || "[to be completed]"}`,
    `Measures taken or proposed: ${b.measures || "[to be completed]"}`,
    "Contact: Data Protection Officer, GIRS",
  ].join("\n");
}

/** Draft notice to affected taxpayers, needed when the breach is likely to result in high risk. No personal data in it. */
export function subjectNoticeDraft(b: BreachInput & { reference: string }): string | null {
  if (b.severity !== "high" && b.severity !== "critical") return null;
  return [
    "Subject: Important information about your personal data",
    "",
    `We are writing to tell you about a security incident (${b.reference}) that may affect your personal data held by GIRS.`,
    `What happened: ${b.title}.`,
    `What we are doing: ${b.measures || "[to be completed]"}`,
    "What you can do: be alert to messages asking for passwords or codes. GIRS will never ask for your password.",
    "Contact our Data Protection Officer through the Privacy Center if you have questions.",
  ].join("\n");
}

export type DpiaInput = { project: string; owner_unit: string; risk: string; status: string; necessity: string | null; mitigations: string | null; residual_risk: string | null; assessed_on: string | null };
export function validateDpia(raw: unknown): Result<DpiaInput> {
  const r = (raw ?? {}) as Record<string, unknown>;
  const f: Record<string, string> = {};
  const project = str(r["project"], 200), owner = str(r["owner"], 100);
  if (project.length < 3) f["project"] = "Name the project or processing";
  if (owner.length < 2) f["owner"] = "Name the owner";
  if (!oneOf(RISKS, r["risk"])) f["risk"] = "Choose the initial risk";
  const status = r["status"] ?? "draft";
  if (!oneOf(DPIA_STATUSES, status)) f["status"] = "Unknown status";
  if (r["residualRisk"] != null && r["residualRisk"] !== "" && !oneOf(RISKS, r["residualRisk"])) f["residualRisk"] = "Choose the residual risk";
  if (status === "approved" && !oneOf(RISKS, r["residualRisk"])) f["residualRisk"] = "Record the residual risk before approving";
  if (Object.keys(f).length) return { ok: false, fields: f };
  return {
    ok: true,
    value: {
      project, owner_unit: owner, risk: r["risk"] as string, status: status as string,
      necessity: str(r["necessity"], 4000) || null, mitigations: str(r["mitigations"], 4000) || null,
      residual_risk: oneOf(RISKS, r["residualRisk"]) ? (r["residualRisk"] as string) : null,
      assessed_on: status === "approved" ? new Date().toISOString().slice(0, 10) : null,
    },
  };
}

export function validateRopa(raw: unknown): Result<Record<string, string>> {
  const r = (raw ?? {}) as Record<string, unknown>;
  const v = {
    activity: str(r["activity"], 200), purpose: str(r["purpose"], 500), lawful_basis: str(r["lawfulBasis"], 100),
    data_categories: str(r["dataCategories"], 500), recipients: str(r["recipients"], 500), transfer_note: str(r["transferNote"], 500) || "None",
  };
  const f: Record<string, string> = {};
  for (const [k, val] of Object.entries(v)) if (val.length < 2) f[k] = "Required";
  return Object.keys(f).length ? { ok: false, fields: f } : { ok: true, value: v };
}

export function validateProcessor(raw: unknown): Result<Record<string, string | boolean>> {
  const r = (raw ?? {}) as Record<string, unknown>;
  const v = {
    name: str(r["name"], 100), service: str(r["service"], 300), data_categories: str(r["dataCategories"], 500),
    location: str(r["location"], 200), transfer_mechanism: str(r["transferMechanism"], 300) || "None",
  };
  const f: Record<string, string> = {};
  for (const [k, val] of Object.entries(v)) if (val.length < 2) f[k] = "Required";
  if (typeof r["dpaSigned"] !== "boolean") f["dpaSigned"] = "Say whether a processing agreement is signed";
  return Object.keys(f).length ? { ok: false, fields: f } : { ok: true, value: { ...v, dpa_signed: r["dpaSigned"] as boolean, notes: str(r["notes"], 1000) } };
}

export function validateRetentionRule(raw: unknown): Result<{ retention_months: number; action: string }> {
  const r = (raw ?? {}) as Record<string, unknown>;
  const m = r["months"];
  if (typeof m !== "number" || !Number.isInteger(m) || m < 1 || m > 600) return { ok: false, fields: { months: "Enter 1 to 600 months" } };
  // `ruleAction`, not `action`: the request body already uses `action` for the operation.
  if (!oneOf(RETENTION_ACTIONS, r["ruleAction"])) return { ok: false, fields: { ruleAction: "Choose an action" } };
  return { ok: true, value: { retention_months: m, action: r["ruleAction"] as string } };
}

export type Metrics = {
  generatedAt: string; taxpayers: number;
  dsr: { open: number; overdue: number; closed: number; closedOnTime: number; byType: Record<string, number> };
  breaches: { thisYear: number; open: number; overdueNotification: number; notifiedLate: number };
  consents: { purpose: string; label: string; required: boolean; granted: number }[];
  dpias: { total: number; highRiskUnapproved: number };
  ropaEntries: number; processors: number; processorsWithoutDpa: number; retentionPending: number; alertsOpen: number;
  staff: { total: number; withMfa: number };
};

/** Control checklist and a score: the share of controls currently met. */
export function complianceChecks(m: Metrics): { label: string; ok: boolean }[] {
  return [
    { label: "Record of processing activities maintained", ok: m.ropaEntries > 0 },
    { label: "Processors listed with signed agreements", ok: m.processors > 0 && m.processorsWithoutDpa === 0 },
    { label: "High-risk processing has an approved DPIA", ok: m.dpias.highRiskUnapproved === 0 },
    { label: "No rights request is overdue", ok: m.dsr.overdue === 0 },
    { label: "Every breach notified within 72 hours", ok: m.breaches.overdueNotification === 0 && m.breaches.notifiedLate === 0 },
    { label: "No unacknowledged security alerts", ok: m.alertsOpen === 0 },
    { label: "MFA enabled for all staff", ok: m.staff.total > 0 && m.staff.withMfa === m.staff.total },
    { label: "Retention reviews are up to date", ok: m.retentionPending === 0 },
  ];
}
export const complianceScore = (m: Metrics) => {
  const c = complianceChecks(m);
  return Math.round((c.filter((x) => x.ok).length / c.length) * 100);
};

const csvCell = (v: unknown) => {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // spreadsheet formula injection
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Compliance report as CSV rows (metric, value). Aggregates only: no personal data. */
export function reportCsv(m: Metrics): string {
  const rows: [string, unknown][] = [
    ["Generated at", m.generatedAt], ["Compliance score", `${complianceScore(m)}%`], ["Registered taxpayers (active or restricted)", m.taxpayers],
    ["Rights requests open", m.dsr.open], ["Rights requests overdue", m.dsr.overdue], ["Rights requests closed", m.dsr.closed],
    ["Rights requests closed on time", m.dsr.closedOnTime],
    ...Object.entries(m.dsr.byType).map(([k, v]) => [`Rights requests: ${k}`, v] as [string, unknown]),
    ["Breaches this year", m.breaches.thisYear], ["Breaches open", m.breaches.open], ["Breaches past the 72-hour deadline", m.breaches.overdueNotification],
    ["Breaches notified late", m.breaches.notifiedLate], ["DPIAs", m.dpias.total], ["High-risk DPIAs not approved", m.dpias.highRiskUnapproved],
    ["ROPA entries", m.ropaEntries], ["Processors", m.processors], ["Processors without a signed agreement", m.processorsWithoutDpa],
    ["Retention items awaiting action", m.retentionPending], ["Open security alerts", m.alertsOpen], ["Staff", m.staff.total], ["Staff with MFA", m.staff.withMfa],
    ...m.consents.map((c) => [`Consent given: ${c.label}`, c.granted] as [string, unknown]),
    ...complianceChecks(m).map((c) => [`Control: ${c.label}`, c.ok ? "Met" : "Not met"] as [string, unknown]),
  ];
  return ["Metric,Value", ...rows.map(([k, v]) => `${csvCell(k)},${csvCell(v)}`)].join("\n") + "\n";
}

const DB_ERRORS: Record<string, [string, number]> = {
  not_found: ["not_found", 404], not_dpo: ["forbidden", 403], invalid_state: ["invalid_state", 409],
  already_extended: ["already_extended", 409], reason_required: ["validation", 422], invalid_table: ["validation", 422],
};
export function mapDpoError(error: { code?: string; message?: string }): [string, number] {
  const msg = error.message ?? "";
  for (const [k, v] of Object.entries(DB_ERRORS)) if (msg.includes(k)) return v;
  if (error.code === "23505") return ["already_exists", 409];
  if (error.code === "23514") return ["validation", 422];
  return ["server_error", 500];
}
