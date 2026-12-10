// Paystack helpers [FR-PAY-01..03]. Pure and dependency-free (WebCrypto only) so Vitest can test it.
export const PAYSTACK_API = "https://api.paystack.co";

export const METHODS = ["card", "bank_transfer", "ussd"] as const;
export type Method = (typeof METHODS)[number];
export const isMethod = (v: unknown): v is Method => typeof v === "string" && (METHODS as readonly string[]).includes(v);

/** Hosted-checkout channels offered for each method the UI shows. */
export const CHANNELS: Record<Method, string[]> = { card: ["card"], bank_transfer: ["bank_transfer"], ussd: ["ussd"] };

const REFERENCE = /^GIRS-PAY-\d{8}$/;
export const isPaymentReference = (v: unknown): v is string => typeof v === "string" && REFERENCE.test(v);

/** `GIRS-PAY-` plus eight random digits. Never derived from taxpayer data. */
export function newReference(random: (a: Uint32Array) => Uint32Array = (a) => crypto.getRandomValues(a)): string {
  const n = random(new Uint32Array(1))[0]! % 100_000_000;
  return `GIRS-PAY-${String(n).padStart(8, "0")}`;
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

async function hmac(hash: "SHA-256" | "SHA-512", key: string, message: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(message)));
}
export const hmacSha512Hex = (key: string, message: string) => hmac("SHA-512", key, message);
export const hmacSha256Hex = (key: string, message: string) => hmac("SHA-256", key, message);

/** Constant-time string comparison (length is not secret here). */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Paystack signs the raw request body with HMAC-SHA512 using the secret key (x-paystack-signature). */
export async function verifyWebhookSignature(rawBody: string, signature: string | null | undefined, secret: string): Promise<boolean> {
  if (!signature || !secret) return false;
  return safeEqual(await hmacSha512Hex(secret, rawBody), signature.toLowerCase());
}

export const isPlaceholder = (v: string | undefined | null) => !v || /replace|changeme|xxxx/i.test(v);

/** Test keys unless PAYSTACK_MODE=live says otherwise, so a live key cannot be dropped in by accident. */
export function keyProblem(secret: string | undefined, mode: string | undefined): "not_configured" | "invalid_key" | "live_key_in_test_mode" | null {
  if (isPlaceholder(secret)) return "not_configured";
  if (!/^sk_(test|live)_[A-Za-z0-9]+$/.test(secret!)) return "invalid_key";
  if (secret!.startsWith("sk_live_") && mode !== "live") return "live_key_in_test_mode";
  if (secret!.startsWith("sk_test_") && mode === "live") return "invalid_key";
  return null;
}

export type ChargeEvent = {
  event: "charge.success" | "charge.failed" | "other";
  eventKey: string;
  reference: string;
  amountKobo: number;
  currency: string;
  channel: string | null;
  gatewayId: string;
};

/** Reads only the fields we need from a Paystack webhook body. Returns null if it is not a usable event. */
export function parseWebhook(raw: string): ChargeEvent | null {
  let j: unknown;
  try { j = JSON.parse(raw); } catch { return null; }
  const o = j as { event?: unknown; data?: Record<string, unknown> };
  const d = o?.data;
  if (typeof o?.event !== "string" || !d || typeof d !== "object") return null;
  const reference = d["reference"];
  const amount = d["amount"];
  const id = d["id"];
  if (!isPaymentReference(reference) || typeof amount !== "number" || !Number.isSafeInteger(amount) || amount < 0) return null;
  if (typeof id !== "number" && typeof id !== "string") return null;
  const event = o.event === "charge.success" || o.event === "charge.failed" ? o.event : "other";
  return {
    event, eventKey: `paystack:${o.event}:${String(id)}`, reference, amountKobo: amount,
    currency: typeof d["currency"] === "string" ? (d["currency"] as string) : "",
    channel: typeof d["channel"] === "string" ? (d["channel"] as string) : null, gatewayId: String(id),
  };
}

/** Pseudonymous customer email sent to Paystack instead of the taxpayer's real address (data minimisation). */
export const customerEmail = (taxpayerId: string, domain: string) => `${taxpayerId}@${domain}`;

/** Error codes raised by the payment and clearance database functions -> [code, HTTP status]. */
const DB_ERRORS: Record<string, [string, number]> = {
  not_found: ["not_found", 404],
  invalid_state: ["invalid_state", 409],
  already_paid: ["already_paid", 409],
  nothing_to_pay: ["nothing_to_pay", 409],
  not_eligible: ["not_eligible", 422],
  account_not_active: ["account_not_active", 403],
  not_in_scope: ["forbidden", 403],
};
export function mapPayError(error: { code?: string; message?: string }): [string, number] {
  const msg = error.message ?? "";
  for (const [k, v] of Object.entries(DB_ERRORS)) if (msg.includes(k)) return v;
  if (error.code === "23505") return ["already_exists", 409];
  return ["server_error", 500];
}
