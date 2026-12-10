import { describe, expect, it } from "vitest";
import { mapAdminError, validateCreateStaff, validateRoleChange, validateSecuritySetting } from "../../supabase/functions/_shared/admin.ts";
import { idleMinutesFor } from "@/lib/roles";

describe("staff accounts [FR-ADM-01, FR-ADM-02]", () => {
  it("validates a new staff account and normalises the email", () => {
    const r = validateCreateStaff({ fullName: "  Hauwa   Ali ", email: "H.Ali@GIRS.example", role: "tax_officer", lgas: ["Gombe", "Gombe"] });
    expect(r).toMatchObject({ ok: true, value: { fullName: "Hauwa Ali", email: "h.ali@girs.example", lgas: ["Gombe"] } });
  });

  it("needs LGAs for officers and supervisors, and ignores them for organisation-wide roles", () => {
    expect(validateCreateStaff({ fullName: "A Officer", email: "a@b.ng", role: "supervisor", lgas: [] }).ok).toBe(false);
    const dpo = validateCreateStaff({ fullName: "A DPO", email: "a@b.ng", role: "dpo", lgas: ["Gombe"] });
    expect(dpo.ok && dpo.value.lgas).toEqual([]);
    expect(validateCreateStaff({ fullName: "A Officer", email: "a@b.ng", role: "tax_officer", lgas: ["Atlantis"] }).ok).toBe(false);
  });

  it("never lets the console grant a taxpayer role or accept markup in names", () => {
    expect(validateCreateStaff({ fullName: "A B", email: "a@b.ng", role: "taxpayer", lgas: [] }).ok).toBe(false);
    expect(validateCreateStaff({ fullName: "<script>x</script>", email: "a@b.ng", role: "dpo" }).ok).toBe(false);
    expect(validateRoleChange({ role: "business_agent", lgas: [], reason: "Because" }).ok).toBe(false);
  });

  it("needs a reason for a role change", () => {
    expect(validateRoleChange({ role: "dpo", lgas: [], reason: "" }).ok).toBe(false);
    expect(validateRoleChange({ role: "dpo", lgas: [], reason: "New DPO appointed" }).ok).toBe(true);
  });

  it("maps database errors to stable codes", () => {
    expect(mapAdminError({ message: "self_approval" })).toEqual(["self_approval", 403]);
    expect(mapAdminError({ message: "not_staff" })).toEqual(["not_staff", 403]);
    expect(mapAdminError({ code: "23505", message: "dup" })).toEqual(["request_pending", 409]);
    expect(mapAdminError({ message: "boom" })).toEqual(["server_error", 500]);
  });
});

describe("security settings [FR-ADM-04, SR-11]", () => {
  const bounds = { staff_idle_minutes: [5, 60] as [number, number], taxpayer_idle_minutes: [5, 120] as [number, number] };
  it("only accepts known keys within bounds", () => {
    expect(validateSecuritySetting({ key: "staff_idle_minutes", value: 20 }, bounds).ok).toBe(true);
    expect(validateSecuritySetting({ key: "staff_idle_minutes", value: 600 }, bounds).ok).toBe(false);
    expect(validateSecuritySetting({ key: "staff_idle_minutes", value: 7.5 }, bounds).ok).toBe(false);
    expect(validateSecuritySetting({ key: "password_min", value: 4 }, bounds).ok).toBe(false);
  });

  it("uses administrator timeouts when set, the defaults otherwise", () => {
    expect(idleMinutesFor("tax_officer")).toBe(15);
    expect(idleMinutesFor("taxpayer")).toBe(30);
    expect(idleMinutesFor("tax_officer", { staff_idle_minutes: 20 })).toBe(20);
    expect(idleMinutesFor("business_agent", { taxpayer_idle_minutes: 45 })).toBe(45);
  });
});

describe("temporary passwords for new staff [FR-ADM-01]", () => {
  it("meet the password policy, use no look-alike characters and differ each time", async () => {
    const { tempPassword } = await import("../../supabase/functions/_shared/admin.ts");
    const seen = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const pw = tempPassword();
      expect(pw).toMatch(/^[A-Za-z0-9]{4}(-[A-Za-z0-9]{4}){3}$/);
      expect(pw).toMatch(/[A-Z]/); expect(pw).toMatch(/[a-z]/); expect(pw).toMatch(/\d/);
      expect(pw).not.toMatch(/[01OIlo]/);
      seen.add(pw);
    }
    expect(seen.size).toBe(50);
  });
});
