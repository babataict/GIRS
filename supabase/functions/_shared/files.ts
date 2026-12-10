// Upload rules for taxpayer documents [SR-12]. The declared type is never trusted: the bytes are sniffed.
export const BUCKET = "taxpayer-documents";
export const MAX_BYTES = 5 * 1024 * 1024;
export const ALLOWED_MIME = ["application/pdf", "image/jpeg", "image/png", "text/csv"] as const;
export type AllowedMime = (typeof ALLOWED_MIME)[number];
export const DOC_TYPES = ["supporting", "paye_schedule"] as const;
export type DocType = (typeof DOC_TYPES)[number];

const startsWith = (b: Uint8Array, sig: number[]) => sig.every((v, i) => b[i] === v);

/** Detects the real type from magic bytes. CSV must be UTF-8 text without NUL bytes. */
export function sniffMime(bytes: Uint8Array): AllowedMime | null {
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf"; // %PDF-
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  try {
    if (bytes.length > 0 && !bytes.includes(0)) {
      new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      return "text/csv";
    }
  } catch {
    /* not text */
  }
  return null;
}

/** Display name only. Storage paths are random and never contain the file name. */
export function sanitizeFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "file";
  const cleaned = Array.from(base).filter((c) => c.charCodeAt(0) >= 32).join("").replace(/[<>:"|?*]/g, "_").trim();
  return (cleaned || "file").slice(0, 100);
}

const EICAR = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";

/**
 * Scan hook. The mock only recognises the EICAR test string; replace with a real engine
 * (e.g. a ClamAV service) behind this same signature.
 */
export function scanBytes(bytes: Uint8Array): "clean" | "infected" {
  return new TextDecoder("latin1").decode(bytes).includes(EICAR) ? "infected" : "clean";
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const d = await globalThis.crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}
