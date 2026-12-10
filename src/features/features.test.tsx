import type { ReactNode } from "react";
import { renderHook } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import { createQueryClient } from "@/lib/query-client";
import { formatKobo, formatNaira } from "@/lib/format";
import { useAssessments } from "@/features/assessments";
import { useBreaches } from "@/features/dpo";
import { useConsents } from "@/features/privacy";
import { getTaxpayerProfile, listTaxpayers, revealOwnField, taxpayerSeed } from "@/features/taxpayer/service";
import { listAssessments, assessmentsSeed } from "@/features/assessments/service";
import { listAuditLogs, auditLogsSeed } from "@/features/admin/service";

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={createQueryClient()}>{children}</QueryClientProvider>
);

describe("feature services (mock-backed)", () => {
  it("resolve the same shapes the pages used to import directly", async () => {
    expect(await listAssessments()).toEqual(assessmentsSeed);
    expect(await listAuditLogs()).toEqual(auditLogsSeed);
    expect(await getTaxpayerProfile()).toEqual(taxpayerSeed);
  });

  it("query hooks return data on the first render, so pages do not flash a loading state", () => {
    const { result: assessments } = renderHook(() => useAssessments(), { wrapper });
    const { result: breaches } = renderHook(() => useBreaches(), { wrapper });
    const { result: consents } = renderHook(() => useConsents(), { wrapper });

    expect(assessments.current.data.length).toBeGreaterThan(0);
    expect(breaches.current.data.length).toBeGreaterThan(0);
    expect(consents.current.data.length).toBeGreaterThan(0);
  });
});

describe("privacy: masked staff listings", () => {
  it("never expose a full NIN or phone number in the taxpayer search list", async () => {
    const fullNin = /\d{4}-\d{3}-\d{4}/;
    const fullPhone = /\b0\d{10}\b/;
    for (const t of await listTaxpayers()) {
      expect(t.nin).not.toMatch(fullNin);
      expect(t.phone).not.toMatch(fullPhone);
    }
  });

  it("keeps full values out of the profile object; they come only from a reveal call", async () => {
    const p = await getTaxpayerProfile();
    expect(Object.keys(p).some((k) => k.endsWith("Full"))).toBe(false);
    for (const field of ["nin", "phone", "email"] as const) expect(await revealOwnField(field)).not.toBe(p[field]);
  });
});

describe("formatKobo (Rule 7)", () => {
  it("shows integer kobo as naira", () => {
    expect(formatKobo(54_000_000)).toBe("₦540,000");
    expect(formatKobo(150_050)).toBe("₦1,500.50");
    expect(formatKobo(0)).toBe("₦0");
  });
});

describe("formatNaira", () => {
  it("formats whole naira with the ₦ sign", () => {
    expect(formatNaira(540000)).toBe("₦540,000");
    expect(formatNaira(0)).toBe("₦0");
  });
});
