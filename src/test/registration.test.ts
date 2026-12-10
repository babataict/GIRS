import { describe, expect, it } from "vitest";

import { identityProviderFromEnv, mockIdentityProvider } from "../../supabase/functions/_shared/identity.ts";
import { generateCode, hashCode, timingSafeEqual } from "../../supabase/functions/_shared/otp.ts";
import { ageOn, passwordProblem, validateRegistration } from "../../supabase/functions/_shared/registration.ts";
import { TIN_PATTERN, generateTin } from "../../supabase/functions/_shared/tin.ts";

const TODAY = new Date("2026-10-29T12:00:00Z");
const valid = {
  kind: "individual", firstName: "Aisha", lastName: "Abubakar", phone: "0803 124 5612", email: "Aisha@Example.com",
  password: "Gombe2026Tax", nin: "2381-904-4821", dob: "1988-03-14", address: "No. 14 Bauchi Road", lga: "Gombe",
  consents: { identity_processing: true, privacy_notice_ack: true }, noticeVersion: "1.0",
};

describe("registration validation [FR-REG, PR-03]", () => {
  it("accepts a complete individual registration and normalises identifiers", () => {
    const r = validateRegistration(valid, TODAY);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toMatchObject({ phone: "08031245612", email: "aisha@example.com", nin: "23819044821" });
  });

  it("blocks under-18 self-registration on the 18th-birthday boundary [FR-REG]", () => {
    expect(validateRegistration({ ...valid, dob: "2008-10-30" }, TODAY)).toMatchObject({ ok: false, fields: { dob: expect.stringContaining("18") } });
    expect(validateRegistration({ ...valid, dob: "2008-10-29" }, TODAY).ok).toBe(true);
    expect(ageOn("2008-10-30", TODAY)).toBe(17);
  });

  it("rejects future and impossible dates of birth", () => {
    expect(validateRegistration({ ...valid, dob: "2030-01-01" }, TODAY).ok).toBe(false);
    expect(validateRegistration({ ...valid, dob: "1850-01-01" }, TODAY).ok).toBe(false);
    expect(validateRegistration({ ...valid, dob: "not-a-date" }, TODAY).ok).toBe(false);
  });

  it("checks identifiers, LGA and address", () => {
    const r = validateRegistration({ ...valid, nin: "123", phone: "12345", email: "nope", lga: "Atlantis", address: "x" }, TODAY);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.fields).sort()).toEqual(["address", "email", "lga", "nin", "phone"]);
  });

  it("requires a CAC number for businesses and no personal fields", () => {
    const biz = { ...valid, kind: "business", businessName: "Tangale Agro Ventures Ltd", cac: "RC-1234567" };
    expect(validateRegistration(biz, TODAY).ok).toBe(true);
    expect(validateRegistration({ ...biz, cac: "1234" }, TODAY).ok).toBe(false);
  });

  it("applies the same password policy as Supabase Auth [FR-AUTH-03]", () => {
    expect(passwordProblem("Gombe2026Tax")).toBeNull();
    expect(passwordProblem("short1A")).not.toBeNull();
    expect(passwordProblem("nouppercase123")).not.toBeNull();
    expect(passwordProblem("NODIGITSHEREatall")).not.toBeNull();
  });

  it("treats non-object input as invalid", () => {
    expect(validateRegistration(null, TODAY).ok).toBe(false);
    expect(validateRegistration("x", TODAY).ok).toBe(false);
  });
});

describe("TIN generation [FR-REG]", () => {
  it("uses the GM-YYYY-NNNN-NNNN format with unpredictable digits", () => {
    const a = generateTin(2026), b = generateTin(2026);
    expect(a).toMatch(TIN_PATTERN);
    expect(a.startsWith("GM-2026-")).toBe(true);
    expect(a).not.toBe(b);
  });
});

describe("mock identity provider [UC-01 failure path]", () => {
  const person = { dob: "1988-03-14", firstName: "A", lastName: "B" };
  it("verifies ordinary numbers and fails the documented test patterns", async () => {
    expect((await mockIdentityProvider.verifyIndividual({ nin: "23819044821", ...person })).verified).toBe(true);
    expect(await mockIdentityProvider.verifyIndividual({ nin: "23819040000", ...person })).toEqual({ verified: false, reason: "not_found" });
    expect(await mockIdentityProvider.verifyIndividual({ nin: "23819049999", ...person })).toEqual({ verified: false, reason: "mismatch" });
    expect(await mockIdentityProvider.verifyBusiness({ cac: "RC-1230000", officerNin: "23819044821", businessName: "X" })).toEqual({ verified: false, reason: "not_found" });
  });

  it("fails closed unless IDENTITY_MODE=mock", () => {
    expect(identityProviderFromEnv(() => undefined)).toBeNull();
    expect(identityProviderFromEnv((n) => (n === "IDENTITY_MODE" ? "nimc" : undefined))).toBeNull();
    expect(identityProviderFromEnv((n) => (n === "IDENTITY_MODE" ? "mock" : undefined))).not.toBeNull();
  });
});

describe("registration OTP [FR-REG]", () => {
  it("generates 6-digit codes", () => {
    for (let i = 0; i < 50; i++) expect(generateCode()).toMatch(/^\d{6}$/);
  });

  it("hashes with the user id and secret, so the same code never hashes the same twice", async () => {
    const h = await hashCode("secret", "user-1", "123456");
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).not.toContain("123456");
    expect(await hashCode("secret", "user-2", "123456")).not.toBe(h);
    expect(await hashCode("other", "user-1", "123456")).not.toBe(h);
    expect(timingSafeEqual(h, await hashCode("secret", "user-1", "123456"))).toBe(true);
    expect(timingSafeEqual(h, await hashCode("secret", "user-1", "123457"))).toBe(false);
  });
});
