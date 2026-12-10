import { describe, expect, it } from "vitest";
import {
  complianceChecks, complianceScore, hoursLeft, mapDpoError, ndpcDraft, reportCsv, subjectNoticeDraft, validateBreach, validateDpia,
  validateProcessor, validateRetentionRule, validateRopa, type Metrics,
} from "../../supabase/functions/_shared/dpo.ts";

const NOW = new Date("2026-10-30T12:00:00Z");
const breach = { title: "Misdirected email", severity: "high", recordsAffected: 12, detectedAt: "2026-10-30T10:00:00Z", dataCategories: "names", measures: "Recalled the email" };

describe("breach register [FR-DPO-03]", () => {
  it("validates a breach and defaults detection to now", () => {
    expect(validateBreach({ ...breach, detectedAt: undefined }, NOW)).toMatchObject({ ok: true, value: { detectedAt: NOW.toISOString() } });
    expect(validateBreach({ ...breach, title: "x" }, NOW).ok).toBe(false);
    expect(validateBreach({ ...breach, severity: "apocalyptic" }, NOW).ok).toBe(false);
    expect(validateBreach({ ...breach, recordsAffected: -1 }, NOW).ok).toBe(false);
    expect(validateBreach({ ...breach, detectedAt: "2026-11-30T00:00:00Z" }, NOW).ok).toBe(false);
  });

  it("counts down 72 hours from detection", () => {
    expect(hoursLeft("2026-10-30T10:00:00Z", NOW.getTime())).toBe(70);
    expect(hoursLeft("2026-10-26T10:00:00Z", NOW.getTime())).toBeLessThan(0);
  });

  it("drafts an NDPC notification with the deadline, and a subject notice only for high risk", () => {
    const v = validateBreach(breach, NOW);
    if (!v.ok) throw new Error("invalid");
    const draft = ndpcDraft({ ...v.value, reference: "BR-2026-001" });
    expect(draft).toContain("BR-2026-001");
    expect(draft).toContain("notification due by 2026-11-02 10:00 UTC");
    expect(draft).toContain("Approximate number of data subjects / records: 12");
    expect(draft).toContain("Likely consequences: [to be completed]");
    expect(subjectNoticeDraft({ ...v.value, reference: "BR-2026-001" })).toContain("BR-2026-001");
    expect(subjectNoticeDraft({ ...v.value, severity: "low", reference: "BR-2026-002" })).toBeNull();
  });
});

describe("registers [FR-DPO-04, FR-DPO-05]", () => {
  it("needs a residual risk before a DPIA is approved", () => {
    const base = { project: "BVN check", owner: "ICT", risk: "high" };
    expect(validateDpia(base).ok).toBe(true);
    expect(validateDpia({ ...base, status: "approved" }).ok).toBe(false);
    const ok = validateDpia({ ...base, status: "approved", residualRisk: "medium" });
    expect(ok.ok && ok.value.assessed_on).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("requires every ROPA and processor field", () => {
    expect(validateRopa({ activity: "A" }).ok).toBe(false);
    expect(validateRopa({ activity: "Act", purpose: "Pur", lawfulBasis: "Law", dataCategories: "Data", recipients: "Rec" }).ok).toBe(true);
    expect(validateProcessor({ name: "Paystack", service: "Payments", dataCategories: "Refs", location: "NG" }).ok).toBe(false); // agreement flag missing
    expect(validateProcessor({ name: "Paystack", service: "Payments", dataCategories: "Refs", location: "NG", dpaSigned: true }).ok).toBe(true);
  });

  it("bounds retention rules", () => {
    expect(validateRetentionRule({ months: 0, ruleAction: "purge" }).ok).toBe(false);
    expect(validateRetentionRule({ months: 72, ruleAction: "delete-all" }).ok).toBe(false);
    expect(validateRetentionRule({ months: 72, ruleAction: "anonymise" }).ok).toBe(true);
  });

  it("maps database errors", () => {
    expect(mapDpoError({ message: "already_extended" })).toEqual(["already_extended", 409]);
    expect(mapDpoError({ message: "not_dpo" })).toEqual(["forbidden", 403]);
    expect(mapDpoError({ message: "weird" })).toEqual(["server_error", 500]);
  });
});

const metrics: Metrics = {
  generatedAt: "2026-10-30T12:00:00Z", taxpayers: 10,
  dsr: { open: 1, overdue: 0, closed: 4, closedOnTime: 4, byType: { access: 3, erasure: 2 } },
  breaches: { thisYear: 1, open: 0, overdueNotification: 0, notifiedLate: 0 },
  consents: [{ purpose: "reminders", label: "=cmd|' /C calc'!A0", required: false, granted: 4 }],
  dpias: { total: 2, highRiskUnapproved: 0 }, ropaEntries: 5, processors: 2, processorsWithoutDpa: 0, retentionPending: 0, alertsOpen: 0,
  staff: { total: 4, withMfa: 4 },
};

describe("compliance report [FR-DPO-08]", () => {
  it("scores the share of controls met", () => {
    expect(complianceScore(metrics)).toBe(100);
    const worse = { ...metrics, dsr: { ...metrics.dsr, overdue: 1 }, staff: { total: 4, withMfa: 3 } };
    expect(complianceChecks(worse).filter((c) => !c.ok)).toHaveLength(2);
    expect(complianceScore(worse)).toBe(75);
  });

  it("exports CSV with escaping and no formula injection", () => {
    const csv = reportCsv(metrics);
    expect(csv.split("\n")[0]).toBe("Metric,Value");
    expect(csv).toContain("Compliance score,100%");
    expect(csv).toContain("Rights requests: access,3");
    expect(csv).toContain("Consent given: =cmd|' /C calc'!A0,4"); // label is prefixed, so no cell starts with "="
    expect(csv).not.toMatch(/\n=/);
  });
});
