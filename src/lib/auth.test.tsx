import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readClaims } from "@/lib/jwt";
import { useIdleTimeout } from "@/lib/idle";
import { passwordSchema } from "@/lib/password";
import { decideAccess, homePathFor, idleMinutesFor, safeRedirect } from "@/lib/roles";

const token = (payload: object) => `h.${btoa(JSON.stringify(payload)).replace(/=+$/, "")}.s`;

describe("route guards [FR-AUTH-05]", () => {
  const signedIn = (role: Parameters<typeof homePathFor>[0], aal: string | null = "aal1") => ({
    signedIn: true,
    role,
    aal,
  });

  it("sends anonymous visitors to sign in", () => {
    expect(decideAccess("staff-portal", { signedIn: false, role: null, aal: null })).toEqual({ kind: "login" });
    expect(decideAccess("taxpayer-portal", { signedIn: false, role: null, aal: null })).toEqual({ kind: "login" });
  });

  it("requires TOTP (aal2) for system admins, and for other staff once they have enrolled an authenticator [SR-05]", () => {
    for (const role of ["tax_officer", "dpo", "system_admin"] as const) {
      expect(decideAccess("staff-portal", { ...signedIn(role, "aal1"), mfaEnrolled: true })).toEqual({ kind: "mfa" });
      expect(decideAccess("staff-portal", { ...signedIn(role, "aal2"), mfaEnrolled: true })).toEqual({ kind: "allow" });
    }
    expect(decideAccess("staff-portal", { ...signedIn("system_admin", "aal1"), mfaEnrolled: false })).toEqual({ kind: "mfa" });
    expect(decideAccess("staff-portal", { ...signedIn("tax_officer", "aal1"), mfaEnrolled: false })).toEqual({ kind: "allow" });
  });

  it("does not let staff skip MFA by opening the taxpayer portal [SR-05]", () => {
    expect(decideAccess("taxpayer-portal", signedIn("tax_officer", "aal1"))).toEqual({ kind: "mfa" });
  });

  it("keeps taxpayers out of the staff portal and staff out of the taxpayer portal [SR-06]", () => {
    expect(decideAccess("staff-portal", signedIn("taxpayer"))).toEqual({ kind: "redirect", to: "/portal" });
    expect(decideAccess("taxpayer-portal", signedIn("business_agent"))).toEqual({ kind: "allow" });
    expect(decideAccess("taxpayer-portal", signedIn("dpo", "aal2"))).toEqual({ kind: "redirect", to: "/staff/dpo" });
  });

  it("denies accounts that have no role", () => {
    expect(decideAccess("taxpayer-portal", signedIn(null))).toEqual({ kind: "no-role" });
  });

  it("lands each role on its own home page [FR-AUTH-05]", () => {
    expect(homePathFor("taxpayer")).toBe("/portal");
    expect(homePathFor("tax_officer")).toBe("/staff");
    expect(homePathFor("dpo")).toBe("/staff/dpo");
  });
});

describe("post-login redirect safety", () => {
  it("only accepts same-origin paths", () => {
    expect(safeRedirect("/portal/payments")).toBe("/portal/payments");
    expect(safeRedirect("https://evil.example")).toBeUndefined();
    expect(safeRedirect("//evil.example")).toBeUndefined();
    expect(safeRedirect("/\\evil.example")).toBeUndefined();
    expect(safeRedirect(undefined)).toBeUndefined();
  });
});

describe("token claims", () => {
  it("reads app_role, lga_ids and aal from the access token", () => {
    expect(readClaims(token({ app_role: "tax_officer", lga_ids: ["Gombe"], aal: "aal2" }))).toEqual({
      appRole: "tax_officer",
      lgaIds: ["Gombe"],
      aal: "aal2",
    });
  });

  it("distinguishes 'hook not run' from 'no role' and rejects unknown roles", () => {
    expect(readClaims(token({})).appRole).toBeUndefined();
    expect(readClaims(token({ app_role: null })).appRole).toBeNull();
    expect(readClaims(token({ app_role: "root" })).appRole).toBeUndefined();
    expect(readClaims("not-a-jwt").appRole).toBeUndefined();
  });
});

describe("password policy [FR-AUTH-03]", () => {
  it("requires length, case and a digit", () => {
    expect(passwordSchema.safeParse("Short1a").success).toBe(false);
    expect(passwordSchema.safeParse("alllowercase123").success).toBe(false);
    expect(passwordSchema.safeParse("ALLUPPERCASE123").success).toBe(false);
    expect(passwordSchema.safeParse("NoDigitsHereAtAll").success).toBe(false);
    expect(passwordSchema.safeParse("Gombe2026Tax").success).toBe(true);
  });
});

describe("idle timeout [SR-11]", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("uses 15 minutes for staff and 30 for taxpayers", () => {
    expect(idleMinutesFor("tax_officer")).toBe(15);
    expect(idleMinutesFor("taxpayer")).toBe(30);
  });

  it("fires after the idle period and not before", () => {
    const onIdle = vi.fn();
    renderHook(() => useIdleTimeout(true, 15, onIdle));
    vi.advanceTimersByTime(14 * 60_000);
    expect(onIdle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2 * 60_000);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it("is reset by user activity", () => {
    const onIdle = vi.fn();
    renderHook(() => useIdleTimeout(true, 15, onIdle));
    vi.advanceTimersByTime(10 * 60_000);
    window.dispatchEvent(new Event("keydown"));
    vi.advanceTimersByTime(10 * 60_000);
    expect(onIdle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(6 * 60_000);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it("does nothing while signed out", () => {
    const onIdle = vi.fn();
    renderHook(() => useIdleTimeout(false, 1, onIdle));
    vi.advanceTimersByTime(10 * 60_000);
    expect(onIdle).not.toHaveBeenCalled();
  });
});
