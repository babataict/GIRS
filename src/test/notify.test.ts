import { describe, expect, it } from "vitest";
import { afterAttempt, emailFor, MAX_ATTEMPTS, scrub, validatePreferences } from "../../supabase/functions/_shared/notify.ts";

describe("outgoing messages carry no personal data [FR-NOT-02, Rule 6]", () => {
  it("removes emails, phone-like and ID-like numbers and naira amounts", () => {
    expect(scrub("Contact a.bello@mail.ng or 0803 124 5612, NIN 12345678901")).toBe("Contact [removed] or [removed], NIN [removed]");
    expect(scrub("You paid ₦45,000.00 and NGN 1,200")).toBe("You paid [amount removed] and [amount removed]");
    expect(scrub("TIN GM-2024-0083-4471")).toBe("TIN GM-[removed]");
  });

  it("keeps the references people need", () => {
    for (const ref of ["ASM-26-10001", "RCT-26-100001", "DSR-2026-1001", "OBJ-26-1001", "TCC-26-1001", "GIRS-PAY-12345678"]) expect(scrub(`Reference ${ref}.`)).toBe(`Reference ${ref}.`);
  });

  it("drops control characters", () => {
    expect(scrub("a\u0000b\u0007c\nd")).toBe("abc\nd");
  });

  it("builds an email with a sign-in link, escaped HTML and no greeting by name", () => {
    const m = emailFor({ title: "Assessment issued", body: "An assessment <ASM-26-10001> was issued." }, "https://etax.example/");
    expect(m.subject).toBe("GIRS e-Tax: Assessment issued");
    expect(m.text).toContain("https://etax.example/portal/notifications");
    expect(m.html).toContain("&lt;ASM-26-10001&gt;");
    expect(m.html).not.toContain("<ASM");
    expect(m.text.startsWith("Hello,")).toBe(true);
  });
});

describe("preferences and retries [FR-NOT-03]", () => {
  it("accepts known kinds only", () => {
    expect(validatePreferences({ emailEnabled: true, muted: ["payment", "payment"] })).toEqual({ ok: true, value: { emailEnabled: true, muted: ["payment"] } });
    expect(validatePreferences({ emailEnabled: true, muted: ["sms"] }).ok).toBe(false);
    expect(validatePreferences({ emailEnabled: "yes", muted: [] }).ok).toBe(false);
  });

  it("retries a failed send until the limit, then gives up", () => {
    expect(afterAttempt(0, "sent")).toMatchObject({ status: "sent", attempts: 1 });
    expect(afterAttempt(0, { error: "provider_500" })).toMatchObject({ status: "pending", attempts: 1, last_error: "provider_500" });
    expect(afterAttempt(MAX_ATTEMPTS - 1, { error: "x" }).status).toBe("failed");
  });
});
