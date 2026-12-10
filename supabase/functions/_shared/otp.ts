// One-time codes for registration. Only an HMAC of the code is stored (never the code).
// Delivery is mocked: with OTP_MODE=mock the code is returned to the caller so the flow can be
// tested without an SMS provider. Any other mode fails closed until a real sender exists.
export const OTP_TTL_MINUTES = 10;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_SECONDS = 60;

export function generateCode(randomBytes: (n: number) => Uint8Array = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n))): string {
  // Rejection sampling keeps all 10^6 codes equally likely.
  for (;;) {
    const b = randomBytes(4);
    const n = ((b[0]! << 24) | (b[1]! << 16) | (b[2]! << 8) | b[3]!) >>> 0;
    if (n < 4_294_000_000) return String(n % 1_000_000).padStart(6, "0");
  }
}

export async function hashCode(secret: string, userId: string, code: string): Promise<string> {
  const key = await globalThis.crypto.subtle.importKey("raw", new TextEncoder().encode(secret) as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await globalThis.crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${userId}:${code}`) as BufferSource);
  return Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
}

export const timingSafeEqual = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};

/** True only when delivery is mocked; the caller then echoes the code back as `devCode`. */
export const otpIsMocked = (get: (name: string) => string | undefined) => get("OTP_MODE") === "mock";
