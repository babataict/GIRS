import { describe, expect, it } from "vitest";

import { liabilityBaseKobo, nairaToKobo, validateReturn } from "../../supabase/functions/_shared/filing.ts";
import { ALLOWED_MIME, sanitizeFilename, scanBytes, sniffMime } from "../../supabase/functions/_shared/files.ts";
import { parsePayeSchedule } from "../../supabase/functions/_shared/paye-csv.ts";

const bytes = (...n: number[]) => new Uint8Array(n);
const text = (s: string) => new TextEncoder().encode(s);

describe("money parsing (Rule 7)", () => {
  it("converts naira strings to exact integer kobo without float error", () => {
    expect(nairaToKobo("540000")).toBe(54_000_000);
    expect(nairaToKobo("1,500,000.50")).toBe(150_000_050);
    expect(nairaToKobo("₦0.1")).toBe(10);
    expect(nairaToKobo("19.99")).toBe(1999);
    expect(nairaToKobo("")).toBe(0);
  });

  it("rejects malformed or absurd amounts", () => {
    for (const bad of ["-5", "1.234", "abc", "1e9", "99999999999999999"]) expect(nairaToKobo(bad)).toBeNull();
  });

  it("computes the base each tax type is assessed on", () => {
    expect(liabilityBaseKobo("da", 100, 30)).toBe(70);
    expect(liabilityBaseKobo("da", 100, 500)).toBe(0);
    expect(liabilityBaseKobo("paye", 100)).toBe(100);
    expect(liabilityBaseKobo("dl", 100)).toBe(0);
  });
});

describe("return validation [FR-FILE-01]", () => {
  const ok = { taxType: "da", period: "2026", declaredKobo: 100_000_000, details: { reliefs_kobo: 5_000_000, notes: "hi" } };

  it("accepts a valid return and keeps only whitelisted details for that tax type", () => {
    const r = validateReturn({ ...ok, details: { ...ok.details, beneficiary_tin: "X1", employee_count: 4, evil: "x" } });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.details).toEqual({ reliefs_kobo: 5_000_000, notes: "hi" });
  });

  it("rejects floats, negatives, unknown tax types and bad periods", () => {
    expect(validateReturn({ ...ok, declaredKobo: 10.5 }).ok).toBe(false);
    expect(validateReturn({ ...ok, declaredKobo: -1 }).ok).toBe(false);
    expect(validateReturn({ ...ok, taxType: "income" }).ok).toBe(false);
    expect(validateReturn({ ...ok, period: "<script>" }).ok).toBe(false);
    expect(validateReturn({ ...ok, returnId: "nope" }).ok).toBe(false);
    expect(validateReturn(null).ok).toBe(false);
  });
});

describe("PAYE schedule CSV [FR-FILE-05]", () => {
  it("totals employees and gross pay in kobo", () => {
    expect(parsePayeSchedule("employee_ref,gross_naira\nE001,150000.50\nE002,200000\n")).toEqual({ ok: true, employeeCount: 2, totalGrossKobo: 35_000_050 });
    expect(parsePayeSchedule("﻿EMPLOYEE_REF, Gross_Naira\r\nA-1,10\r\n").ok).toBe(true);
  });

  it("rejects bad headers, duplicates, negatives, quotes and formula injection", () => {
    expect(parsePayeSchedule("name,salary\nA,1").ok).toBe(false);
    expect(parsePayeSchedule("employee_ref,gross_naira\nE1,1\nE1,2")).toMatchObject({ ok: false });
    expect(parsePayeSchedule("employee_ref,gross_naira\nE1,-5")).toMatchObject({ ok: false });
    expect(parsePayeSchedule('employee_ref,gross_naira\n"E1",5')).toMatchObject({ ok: false });
    expect(parsePayeSchedule("employee_ref,gross_naira\n=cmd|' /C calc'!A0,5")).toMatchObject({ ok: false });
    expect(parsePayeSchedule("employee_ref,gross_naira\n@SUM(1),5")).toMatchObject({ ok: false });
    expect(parsePayeSchedule("employee_ref,gross_naira\n")).toMatchObject({ ok: false });
    expect(parsePayeSchedule("")).toMatchObject({ ok: false });
  });

  it("caps the number of rows", () => {
    const rows = Array.from({ length: 5001 }, (_, i) => `E${i},1`).join("\n");
    expect(parsePayeSchedule(`employee_ref,gross_naira\n${rows}`)).toMatchObject({ ok: false });
  });
});

describe("document checks [SR-12]", () => {
  it("identifies files by their bytes, not their declared type", () => {
    expect(sniffMime(text("%PDF-1.7 ..."))).toBe("application/pdf");
    expect(sniffMime(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(sniffMime(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png");
    expect(sniffMime(text("employee_ref,gross_naira\nA,1"))).toBe("text/csv");
    expect(sniffMime(bytes(0x4d, 0x5a, 0x90, 0x00))).toBeNull(); // Windows executable
    expect(sniffMime(bytes())).toBeNull();
    expect(ALLOWED_MIME).toContain("text/csv");
  });

  it("flags the EICAR test file and passes ordinary content", () => {
    expect(scanBytes(text("X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"))).toBe("infected");
    expect(scanBytes(text("%PDF-1.7 harmless"))).toBe("clean");
  });

  it("keeps display names short and free of path parts", () => {
    expect(sanitizeFilename("..\\..\\etc/passwd")).toBe("passwd");
    expect(sanitizeFilename("a".repeat(300)).length).toBe(100);
    expect(sanitizeFilename("")).toBe("file");
  });
});
