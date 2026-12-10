// Field-level PII protection [SR-02, SR-03, Rule 3].
//  - AES-256-GCM with a random 96-bit IV per value, bound to its column by AAD
//  - HMAC-SHA256 blind indexes for exact-match search and duplicate detection
//  - key versioning, so a new key can be introduced and old values re-encrypted lazily
// Pure WebCrypto: runs unchanged in Deno (Edge Functions), Node and Vitest.

export type PiiField = "nin" | "bvn" | "phone" | "email" | "rc" | "address" | "dob";

export type KeyRing = {
  /** Version used for new ciphertext. */
  currentVersion: number;
  /** Raw 32-byte AES keys by version; old versions stay here until all rows are re-encrypted. */
  aesKeys: Record<number, Uint8Array>;
  /** Raw 32-byte HMAC key for blind indexes. Rotating it requires rebuilding the indexes. */
  hmacKey: Uint8Array;
};

const te = new TextEncoder();
const td = new TextDecoder();

const toB64Url = (bytes: Uint8Array): string => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const fromB64 = (s: string): Uint8Array => {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, "="));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

const toHex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

/** Reads the key ring from environment-style lookups. Keys are 32 bytes, base64 encoded. */
export function loadKeyRing(get: (name: string) => string | undefined): KeyRing {
  const key = (name: string): Uint8Array => {
    const raw = get(name);
    if (!raw) throw new Error(`${name} is not set`);
    const bytes = fromB64(raw.trim());
    if (bytes.length !== 32) throw new Error(`${name} must be 32 bytes, base64 encoded`);
    return bytes;
  };
  const currentVersion = Number(get("PII_KEY_VERSION") ?? "1");
  if (!Number.isInteger(currentVersion) || currentVersion < 1) throw new Error("PII_KEY_VERSION must be a positive integer");

  const aesKeys: Record<number, Uint8Array> = { [currentVersion]: key("PII_ENCRYPTION_KEY") };
  // Retired keys: PII_ENCRYPTION_KEY_V1, _V2, ... keep old ciphertext readable during rotation.
  for (let v = 1; v < currentVersion; v++) {
    if (get(`PII_ENCRYPTION_KEY_V${v}`)) aesKeys[v] = key(`PII_ENCRYPTION_KEY_V${v}`);
  }
  return { currentVersion, aesKeys, hmacKey: key("PII_HMAC_KEY") };
}

/** Canonical form used before hashing, so "0803 124 5612" and "+2348031245612" match. */
export function normalize(field: PiiField, value: string): string {
  const v = value.trim();
  switch (field) {
    case "nin":
    case "bvn":
      return v.replace(/\D/g, "");
    case "phone": {
      const digits = v.replace(/\D/g, "");
      return digits.startsWith("234") && digits.length === 13 ? `0${digits.slice(3)}` : digits;
    }
    case "email":
      return v.toLowerCase();
    case "rc":
      return v.toUpperCase().replace(/[^A-Z0-9]/g, "");
    default:
      return v;
  }
}

/** Masked display value stored beside the ciphertext, so masking never needs decryption. */
export function hintFor(field: PiiField, value: string): string {
  const v = normalize(field, value);
  const tail = (n: number) => v.slice(-n);
  switch (field) {
    case "nin":
      return `****-***-${tail(4)}`;
    case "bvn":
      return `*******${tail(4)}`;
    case "phone":
      return v.length >= 7 ? `${v.slice(0, 3)}****${tail(4)}` : "****";
    case "email": {
      const [local = "", domain = ""] = v.split("@");
      return domain ? `${local.slice(0, 1)}***@${domain}` : "***";
    }
    case "rc":
      return `RC-*****${tail(2)}`;
    case "dob":
      return `**/**/${value.trim().match(/(\d{4})\s*$/)?.[1] ?? "****"}`;
    case "address":
      return "On file";
  }
}

export type PiiCrypto = {
  encrypt(field: PiiField, plaintext: string): Promise<string>;
  decrypt(field: PiiField, token: string): Promise<string>;
  blindIndex(field: PiiField, value: string): Promise<string>;
  /** Re-encrypts under the current key. Returns null when the value is already current. */
  rotate(field: PiiField, token: string): Promise<string | null>;
  currentVersion: number;
};

export function createPiiCrypto(ring: KeyRing): PiiCrypto {
  const subtle = globalThis.crypto.subtle;
  const aesCache = new Map<number, Promise<CryptoKey>>();
  const aesKey = (version: number): Promise<CryptoKey> => {
    let k = aesCache.get(version);
    if (!k) {
      const raw = ring.aesKeys[version];
      if (!raw) return Promise.reject(new Error(`No encryption key for version ${version}`));
      k = subtle.importKey("raw", raw as BufferSource, "AES-GCM", false, ["encrypt", "decrypt"]);
      aesCache.set(version, k);
    }
    return k;
  };
  const hmac = subtle.importKey("raw", ring.hmacKey as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  // The column name is bound as AAD, so a ciphertext copied into another column fails to decrypt.
  const aad = (field: PiiField) => te.encode(`taxpayers.${field}`) as BufferSource;

  async function encrypt(field: PiiField, plaintext: string) {
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(
      await subtle.encrypt(
        { name: "AES-GCM", iv: iv as BufferSource, additionalData: aad(field) },
        await aesKey(ring.currentVersion),
        te.encode(plaintext) as BufferSource,
      ),
    );
    return `v${ring.currentVersion}.${toB64Url(iv)}.${toB64Url(ct)}`;
  }

  function parse(token: string) {
    const [v, iv, ct, extra] = token.split(".");
    const version = Number(v?.slice(1));
    if (!v?.startsWith("v") || !Number.isInteger(version) || !iv || !ct || extra !== undefined) {
      throw new Error("Malformed ciphertext");
    }
    return { version, iv: fromB64(iv), ct: fromB64(ct) };
  }

  async function decrypt(field: PiiField, token: string) {
    const { version, iv, ct } = parse(token);
    const pt = await subtle.decrypt(
      { name: "AES-GCM", iv: iv as BufferSource, additionalData: aad(field) },
      await aesKey(version),
      ct as BufferSource,
    );
    return td.decode(pt);
  }

  return {
    currentVersion: ring.currentVersion,
    encrypt,
    decrypt,
    async blindIndex(field, value) {
      const mac = await subtle.sign("HMAC", await hmac, te.encode(`${field}:${normalize(field, value)}`) as BufferSource);
      return toHex(new Uint8Array(mac));
    },
    async rotate(field, token) {
      if (parse(token).version === ring.currentVersion) return null;
      return encrypt(field, await decrypt(field, token));
    },
  };
}
