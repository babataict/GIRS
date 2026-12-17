// Signing and masking for receipts and certificates [FR-PAY-04, FR-TCC-03, FR-TCC-04]. Pure; WebCrypto only.
import { hmacSha256Hex, safeEqual } from "./paystack.ts";

const RECEIPT = /^RCT-\d{2}-\d{6}$/;
const TCC = /^TCC-\d{2}-\d{4,}$/;
export const isReceiptNo = (v: unknown): v is string => typeof v === "string" && RECEIPT.test(v);
export const isTccNo = (v: unknown): v is string => typeof v === "string" && TCC.test(v);
export const isDocCode = (v: unknown): v is string => isReceiptNo(v) || isTccNo(v);

/** 16 hex characters of HMAC-SHA256(code). The code alone is guessable, so verification needs the signature too. */
export async function signCode(code: string, key: string): Promise<string> {
  return (await hmacSha256Hex(key, code)).slice(0, 16);
}
export async function checkSignature(code: string, sig: unknown, key: string): Promise<boolean> {
  return typeof sig === "string" && /^[0-9a-f]{16}$/.test(sig) && safeEqual(await signCode(code, key), sig);
}

/** Reads what someone typed from a printed document: spaces, dashes and letter case are forgiven. Null if it cannot be a real pair. */
export function parseTypedDocument(code: string, sig: string): { code: string; sig: string } | null {
  const c = code.replace(/\s+/g, "").replace(/[\u2010-\u2015]/g, "-").toUpperCase();
  const s = sig.replace(/\s+/g, "").toLowerCase();
  return isDocCode(c) && /^[0-9a-f]{16}$/.test(s) ? { code: c, sig: s } : null;
}

export const verifyUrl = (appUrl: string, code: string, sig: string) => `${appUrl.replace(/\/+$/, "")}/verify/${code}?s=${sig}`;

/** GM-2024-0083-4471 -> GM-****-****-4471 (only the last group is shown). */
export function maskTin(tin: string): string {
  const parts = tin.split("-");
  if (parts.length < 3) return "****";
  return parts.map((p, i) => (i === 0 || i === parts.length - 1 ? p : "*".repeat(p.length))).join("-");
}

/** Integer kobo -> "NGN 12,345.67" (PDF standard fonts have no naira sign). */
export function ngn(kobo: number): string {
  const whole = Math.trunc(kobo / 100).toLocaleString("en-US");
  const frac = String(Math.abs(kobo % 100)).padStart(2, "0");
  return `NGN ${whole}.${frac}`;
}

/** The PDF standard fonts only encode Latin-1: anything else becomes '?'. */
export const latin1 = (s: string) => s.replace(/[^\x20-\x7e\xa0-\xff]/g, "?");

export type PublicDocument =
  | { kind: "tcc"; valid: boolean; status: "valid" | "expired" | "not_issued"; certificateNo: string; name: string; tin: string; validUntil: string | null }
  | { kind: "receipt"; valid: boolean; receiptNo: string; amountKobo: number; paidOn: string; taxType: string; tin: string };
