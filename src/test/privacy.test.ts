import { describe, expect, it } from "vitest";
import {
  exportLines, isDsrType, mapPrivacyError, validateCorrections, validateDsrDecision, validatePrivacyAction, wrapLine,
} from "../../supabase/functions/_shared/privacy.ts";
import { isUuid } from "../../supabase/functions/_shared/filing.ts";

const ID = "3f2b8c1e-5d4a-4c7b-9e11-0a1b2c3d4e5f";

describe("privacy actions [FR-PRIV-01, FR-PRIV-02]", () => {
  it("accepts all six right types and nothing else", () => {
    for (const t of ["access", "rectification", "erasure", "restriction", "objection", "portability"]) expect(isDsrType(t)).toBe(true);
    expect(isDsrType("delete-everything")).toBe(false);
  });

  it("needs a 6-digit code to submit a request", () => {
    expect(validatePrivacyAction({ action: "submit", type: "access", details: "", code: "" }).ok).toBe(false);
    expect(validatePrivacyAction({ action: "submit", type: "access", details: "", code: "12345" }).ok).toBe(false);
    expect(validatePrivacyAction({ action: "submit", type: "access", details: "x", code: "123456" }).ok).toBe(true);
    expect(validatePrivacyAction({ action: "submit", type: "nope", details: "", code: "123456" }).ok).toBe(false);
  });

  it("trims and caps free text", () => {
    const r = validatePrivacyAction({ action: "submit", type: "access", details: `  ${"a".repeat(3000)}  `, code: "123456" });
    expect(r.ok && r.value.action === "submit" && r.value.details.length).toBe(2000);
  });

  it("only accepts challenge purposes it knows, and well-formed consent keys", () => {
    expect(validatePrivacyAction({ action: "challenge", purpose: "dsr" }).ok).toBe(true);
    expect(validatePrivacyAction({ action: "challenge", purpose: "login" }).ok).toBe(false);
    expect(validatePrivacyAction({ action: "consent", purpose: "reminders", granted: false }).ok).toBe(true);
    expect(validatePrivacyAction({ action: "consent", purpose: "re minders", granted: false }).ok).toBe(false);
    expect(validatePrivacyAction({ action: "consent", purpose: "reminders", granted: "no" }).ok).toBe(false);
    expect(validatePrivacyAction({ action: "wipe" }).ok).toBe(false);
  });
});

describe("rectification corrections [FR-PRIV-03]", () => {
  it("accepts valid values for the correctable fields only", () => {
    const r = validateCorrections({ phone: "0803 124 5612", email: "a@b.ng", address: "5 Synthetic Road", dob: "1990-02-03" });
    expect(r.ok).toBe(true);
    expect(validateCorrections({ nin: "12345678901" }).ok).toBe(false);
    expect(validateCorrections({ display_name: "Someone Else" }).ok).toBe(false);
  });

  it("rejects malformed values and empty corrections", () => {
    for (const bad of [{ phone: "123" }, { email: "nope" }, { address: "x" }, { dob: "03/02/1990" }, {}, { phone: "" }]) expect(validateCorrections(bad).ok, JSON.stringify(bad)).toBe(false);
  });
});

describe("DPO decisions [FR-PRIV-03, FR-PRIV-04]", () => {
  it("needs a reason to reject but not to review or complete", () => {
    expect(validateDsrDecision({ action: "reject", requestId: ID, note: "" }, isUuid).ok).toBe(false);
    expect(validateDsrDecision({ action: "reject", requestId: ID, note: "Identity not confirmed" }, isUuid).ok).toBe(true);
    expect(validateDsrDecision({ action: "review", requestId: ID }, isUuid).ok).toBe(true);
    expect(validateDsrDecision({ action: "complete", requestId: ID }, isUuid).ok).toBe(true);
    expect(validateDsrDecision({ action: "complete", requestId: "nope" }, isUuid).ok).toBe(false);
    expect(validateDsrDecision({ action: "delete", requestId: ID }, isUuid).ok).toBe(false);
  });

  it("maps database errors to stable codes and hides unknown ones", () => {
    expect(mapPrivacyError({ message: "required_consent" })).toEqual(["required_consent", 409]);
    expect(mapPrivacyError({ message: "not_dpo" })).toEqual(["forbidden", 403]);
    expect(mapPrivacyError({ code: "23505", message: "dup" })).toEqual(["already_exists", 409]);
    expect(mapPrivacyError({ message: "relation leaked" })).toEqual(["server_error", 500]);
  });
});

describe("export report [FR-PRIV-05]", () => {
  it("flattens sections to printable lines and wraps long ones", () => {
    const lines = exportLines({ profile: { name: "A B", nested: { x: 1 } }, returns: [], payments: [{ reference: "R1" }], gap: null });
    expect(lines).toEqual(["# profile", "profile.name: A B", "profile.nested.x: 1", "# returns", "returns: none", "# payments", "payments[1].reference: R1", "# gap", "gap: -"]);
    const w = wrapLine("x".repeat(200));
    expect(w.length).toBe(3);
    expect(w.every((l) => l.length <= 96)).toBe(true);
    expect(wrapLine("short")).toEqual(["short"]);
  });
});
