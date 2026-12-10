import { describe, expect, it } from "vitest";
import {
  defaultDueDate, isCaseRef, mapDbError, REVEAL_PURPOSES, validateCaseAction, validateReveal,
} from "../../supabase/functions/_shared/cases.ts";
import { cleanTerm } from "@/features/casework";

const ID = "3f2b8c1e-5d4a-4c7b-9e11-0a1b2c3d4e5f";
const ID2 = "4f2b8c1e-5d4a-4c7b-9e11-0a1b2c3d4e5f";
const TODAY = new Date("2026-10-30T10:00:00Z");

describe("reveal request validation [FR-STAFF-03, PR-13]", () => {
  const ok = { taxpayerId: ID, fields: ["nin", "nin", "phone"], purpose: REVEAL_PURPOSES[0], caseRef: "ACK-2026-100001" };

  it("accepts a purpose from the list with a case reference and de-duplicates fields", () => {
    const r = validateReveal(ok);
    expect(r.ok && r.value.fields).toEqual(["nin", "phone"]);
  });

  it("refuses a missing or unknown purpose", () => {
    expect(validateReveal({ ...ok, purpose: undefined }).ok).toBe(false);
    expect(validateReveal({ ...ok, purpose: "Curiosity" }).ok).toBe(false);
  });

  it("refuses a missing case reference or free prose in its place", () => {
    for (const caseRef of [undefined, "", "ab", "a case with spaces", "x".repeat(41), "<script>"]) {
      expect(validateReveal({ ...ok, caseRef }).ok, String(caseRef)).toBe(false);
    }
    expect(isCaseRef("ASM-26-10001")).toBe(true);
  });

  it("refuses unknown or empty field lists and bad taxpayer ids", () => {
    expect(validateReveal({ ...ok, fields: ["password"] }).ok).toBe(false);
    expect(validateReveal({ ...ok, fields: [] }).ok).toBe(false);
    expect(validateReveal({ ...ok, taxpayerId: "1; drop table" }).ok).toBe(false);
  });
});

describe("case action validation [FR-ASMT-01..05]", () => {
  it("requires integer kobo for an assessment and defaults the due date to 30 days", () => {
    expect(validateCaseAction({ action: "issue", returnId: ID, amountKobo: 1.5 }, TODAY).ok).toBe(false);
    expect(validateCaseAction({ action: "issue", returnId: ID, amountKobo: -1 }, TODAY).ok).toBe(false);
    const r = validateCaseAction({ action: "issue", returnId: ID, amountKobo: 10_000_000, remarks: "  fine  " }, TODAY);
    expect(r.ok && r.value).toMatchObject({ amountKobo: 10_000_000, remarks: "fine", dueDate: "2026-11-29" });
    expect(defaultDueDate(TODAY)).toBe("2026-11-29");
  });

  it("refuses a due date in the past", () => {
    expect(validateCaseAction({ action: "issue", returnId: ID, amountKobo: 1, dueDate: "2026-01-01" }, TODAY).ok).toBe(false);
  });

  it("needs a reason to reject, to query, to object and to decide an objection", () => {
    expect(validateCaseAction({ action: "decide", assessmentId: ID, approve: false, note: "" }).ok).toBe(false);
    expect(validateCaseAction({ action: "decide", assessmentId: ID, approve: true }).ok).toBe(true);
    expect(validateCaseAction({ action: "query", returnId: ID, note: "no" }).ok).toBe(false);
    expect(validateCaseAction({ action: "object", assessmentId: ID, reason: "short" }).ok).toBe(false);
    expect(validateCaseAction({ action: "resolve", objectionId: ID, outcome: "maintain", note: "" }).ok).toBe(false);
  });

  it("requires a revised amount only when revising", () => {
    expect(validateCaseAction({ action: "resolve", objectionId: ID, outcome: "revise", note: "Relief applied" }).ok).toBe(false);
    const r = validateCaseAction({ action: "resolve", objectionId: ID, outcome: "revise", newAmountKobo: 500, note: "Relief applied" });
    expect(r.ok && r.value).toMatchObject({ newAmountKobo: 500 });
    const m = validateCaseAction({ action: "resolve", objectionId: ID, outcome: "maintain", newAmountKobo: 500, note: "Stands" });
    expect(m.ok && m.value).toMatchObject({ newAmountKobo: null });
  });

  it("rejects unknown actions and malformed ids", () => {
    expect(validateCaseAction({ action: "delete", returnId: ID }).ok).toBe(false);
    expect(validateCaseAction({ action: "assign", returnId: ID, assigneeId: "nope" }).ok).toBe(false);
    expect(validateCaseAction({ action: "assign", returnId: ID, assigneeId: ID2 }).ok).toBe(true);
    expect(validateCaseAction(null).ok).toBe(false);
  });
});

describe("database error mapping", () => {
  it("turns case-function exceptions into stable codes and statuses", () => {
    expect(mapDbError({ message: "self_approval" })).toEqual(["self_approval", 403]);
    expect(mapDbError({ message: "not_in_scope" })).toEqual(["forbidden", 403]);
    expect(mapDbError({ message: "invalid_state" })).toEqual(["invalid_state", 409]);
    expect(mapDbError({ code: "23505", message: "duplicate key" })).toEqual(["already_exists", 409]);
  });

  it("never passes unknown database text to the client", () => {
    expect(mapDbError({ message: "relation \"x\" leaked detail" })).toEqual(["server_error", 500]);
  });
});

describe("taxpayer search term", () => {
  it("drops characters that could change the filter, keeps names", () => {
    expect(cleanTerm("Aisha, Bello)")).toBe("Aisha Bello");
    expect(cleanTerm("x%,or=(id.eq.1)")).toBe("xor=id.eq.1".replace("=", ""));
    expect(cleanTerm("Yamaltu/Deba")).toBe("YamaltuDeba");
    expect(cleanTerm("  O'Neil-Musa  ")).toBe("O'Neil-Musa");
  });
});
