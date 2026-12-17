import { describe, expect, it } from "vitest";
import {
  customerEmail, hmacSha512Hex, isPaymentReference, keyProblem, mapPayError, newReference, parseWebhook, safeEqual, verifyWebhookSignature,
} from "../../supabase/functions/_shared/paystack.ts";
import { checkSignature, isDocCode, isReceiptNo, isTccNo, latin1, maskTin, ngn, parseTypedDocument, signCode, verifyUrl } from "../../supabase/functions/_shared/docsign.ts";

import { issuerLabel, mapRevenueError, validateInvoice } from "../../supabase/functions/_shared/revenue.ts";

const SECRET = "sk_test_abc123";
const body = (over: Record<string, unknown> = {}, event = "charge.success") =>
  JSON.stringify({ event, data: { id: 4099260516, reference: "GIRS-PAY-12345678", amount: 4500000, currency: "NGN", channel: "card", ...over } });

describe("webhook signature [FR-PAY-03]", () => {
  it("accepts the HMAC-SHA512 of the raw body and nothing else", async () => {
    const raw = body();
    const sig = await hmacSha512Hex(SECRET, raw);
    expect(await verifyWebhookSignature(raw, sig, SECRET)).toBe(true);
    expect(await verifyWebhookSignature(raw, sig.toUpperCase(), SECRET)).toBe(true);
    expect(await verifyWebhookSignature(raw + " ", sig, SECRET)).toBe(false); // body changed
    expect(await verifyWebhookSignature(raw, sig, "sk_test_other")).toBe(false); // wrong key
    expect(await verifyWebhookSignature(raw, null, SECRET)).toBe(false);
    expect(await verifyWebhookSignature(raw, "", SECRET)).toBe(false);
    expect(await verifyWebhookSignature(raw, "a".repeat(128), SECRET)).toBe(false);
  });

  it("compares in constant time on equal lengths and rejects unequal lengths", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "ab")).toBe(false);
  });
});

describe("webhook parsing", () => {
  it("reads the fields we need and builds a per-event idempotency key", () => {
    const ev = parseWebhook(body());
    expect(ev).toMatchObject({ event: "charge.success", reference: "GIRS-PAY-12345678", amountKobo: 4500000, currency: "NGN", channel: "card", eventKey: "paystack:charge.success:4099260516" });
  });

  it("treats other events as ignorable and refuses malformed bodies", () => {
    expect(parseWebhook(body({}, "transfer.success"))?.event).toBe("other");
    expect(parseWebhook("not json")).toBeNull();
    expect(parseWebhook(body({ reference: "someone-elses-ref" }))).toBeNull();
    expect(parseWebhook(body({ amount: 45000.5 }))).toBeNull();
    expect(parseWebhook(body({ amount: "4500000" }))).toBeNull();
    expect(parseWebhook(body({ id: undefined }))).toBeNull();
    expect(parseWebhook(JSON.stringify({ event: "charge.success" }))).toBeNull();
  });
});

describe("references and keys", () => {
  it("makes references that match the accepted format and are not sequential", () => {
    const refs = new Set(Array.from({ length: 50 }, () => newReference()));
    expect(refs.size).toBeGreaterThan(45);
    for (const r of refs) expect(isPaymentReference(r)).toBe(true);
    expect(newReference(() => new Uint32Array([42]))).toBe("GIRS-PAY-00000042");
    expect(isPaymentReference("GIRS-PAY-1234567")).toBe(false);
    expect(isPaymentReference("GIRS-PAY-12345678; drop")).toBe(false);
  });

  it("refuses placeholder keys, malformed keys and live keys in test mode", () => {
    expect(keyProblem(undefined, "test")).toBe("not_configured");
    expect(keyProblem("sk_test_REPLACE_ME", "test")).toBe("not_configured");
    expect(keyProblem("pk_test_abc", "test")).toBe("invalid_key");
    expect(keyProblem("sk_live_abc123", "test")).toBe("live_key_in_test_mode");
    expect(keyProblem("sk_live_abc123", undefined)).toBe("live_key_in_test_mode");
    expect(keyProblem("sk_live_abc123", "live")).toBeNull();
    expect(keyProblem("sk_test_abc123", "test")).toBeNull();
    expect(keyProblem("sk_test_abc123", "live")).toBe("invalid_key");
  });

  it("sends Paystack a pseudonymous email, never the taxpayer's address", () => {
    expect(customerEmail("3f2b8c1e", "pay.girs.example")).toBe("3f2b8c1e@pay.girs.example");
  });

  it("maps payment and clearance database errors to stable codes", () => {
    expect(mapPayError({ message: "already_paid" })).toEqual(["already_paid", 409]);
    expect(mapPayError({ message: "not_eligible" })).toEqual(["not_eligible", 422]);
    expect(mapPayError({ message: "boom: relation x" })).toEqual(["server_error", 500]);
  });
});

describe("receipt and certificate signing [FR-PAY-04, FR-TCC-04]", () => {
  it("signs a code and verifies only the exact code and signature", async () => {
    const sig = await signCode("TCC-26-1001", "key-1");
    expect(sig).toMatch(/^[0-9a-f]{16}$/);
    expect(await checkSignature("TCC-26-1001", sig, "key-1")).toBe(true);
    expect(await checkSignature("TCC-26-1002", sig, "key-1")).toBe(false);
    expect(await checkSignature("TCC-26-1001", sig, "key-2")).toBe(false);
    expect(await checkSignature("TCC-26-1001", undefined, "key-1")).toBe(false);
    expect(await checkSignature("TCC-26-1001", "XYZ", "key-1")).toBe(false);
  });

  it("recognises only well-formed codes", () => {
    expect(isReceiptNo("RCT-26-100001")).toBe(true);
    expect(isTccNo("TCC-26-1001")).toBe(true);
    expect(isDocCode("TCC-26-1001'; --")).toBe(false);
    expect(isDocCode("../etc/passwd")).toBe(false);
  });

  it("reads a typed number and signature, and needs both [FR-PAY-04]", () => {
    const sig = "0123456789abcdef";
    expect(parseTypedDocument(" rct-26-100001 ", "0123 4567 89AB CDEF")).toEqual({ code: "RCT-26-100001", sig });
    expect(parseTypedDocument("TCC\u201326\u20131001", sig)).toEqual({ code: "TCC-26-1001", sig });
    expect(parseTypedDocument("RCT-26-100001", "")).toBeNull();
    expect(parseTypedDocument("RCT-26-100001", "0123456789abcdeg")).toBeNull();
    expect(parseTypedDocument("../admin", sig)).toBeNull();
  });

  it("builds a verification link and masks the TIN down to its last group", () => {
    expect(verifyUrl("https://x.example/", "RCT-26-100001", "abcd")).toBe("https://x.example/verify/RCT-26-100001?s=abcd");
    expect(maskTin("GM-2024-0083-4471")).toBe("GM-****-****-4471");
    expect(maskTin("odd")).toBe("****");
  });

  it("formats kobo for PDFs and strips characters the standard fonts cannot encode", () => {
    expect(ngn(4500000)).toBe("NGN 45,000.00");
    expect(ngn(150)).toBe("NGN 1.50");
    expect(ngn(0)).toBe("NGN 0.00");
    expect(latin1("Ɗanjuma Ƙwarya ₦5")).toBe("?anjuma ?warya ?5");
    expect(latin1("Aisha Bello")).toBe("Aisha Bello");
  });
});

describe("invoice issuer on receipts [FR-PAY-04]", () => {
  it("prints the saved name, then the current profile name, then the office", () => {
    expect(issuerLabel({ source: "admin", savedName: "Musa Demo", lookup: "Renamed" })).toBe("Musa Demo");
    expect(issuerLabel({ source: "taxpayer", savedName: "Demo Foods Ltd" })).toBe("Demo Foods Ltd");
    expect(issuerLabel({ source: "admin", savedName: null, lookup: "Musa Demo" })).toBe("Musa Demo");
    expect(issuerLabel({ source: "admin", savedName: null, lookup: "Deleted user" })).toBe("Gombe State Internal Revenue Service");
    expect(issuerLabel({ source: "admin", savedName: null })).toBe("Gombe State Internal Revenue Service");
  });
  it("never names a person for a public self-service payment", () => {
    expect(issuerLabel({ source: "self", savedName: null })).toBe("Self-service (online)");
  });
});

describe("taxpayer invoices [FR-PAY-01, UC-05]", () => {
  const id = "3f2b8c1e-0000-4000-8000-000000000001";
  it("validates the item, amount and due date", () => {
    const now = new Date("2026-12-17T10:00:00Z");
    expect(validateInvoice({ taxpayerId: id, subheadId: id, amountKobo: 5000 }, now)).toMatchObject({ ok: true, value: { amountKobo: 5000, dueDate: null } });
    expect(validateInvoice({ taxpayerId: id, subheadId: "x", amountKobo: 10.5, dueDate: "2026-12-01" }, now)).toMatchObject({ ok: false, fields: { subheadId: expect.any(String), amountKobo: expect.any(String), dueDate: expect.any(String) } });
  });
  it("maps refusals to stable codes without leaking internals", () => {
    expect(mapRevenueError({ message: "amount_out_of_range" })).toEqual(["amount_out_of_range", 422]);
    expect(mapRevenueError({ message: "boom: relation x" })).toEqual(["server_error", 500]);
  });
});
