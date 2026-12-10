import { describe, expect, it } from "vitest";

import { createPiiCrypto, hintFor, loadKeyRing, normalize } from "../../supabase/functions/_shared/crypto.ts";

const b64 = (fill: number) => btoa(String.fromCharCode(...new Uint8Array(32).fill(fill)));
const env = (extra: Record<string, string> = {}) => (name: string) =>
  ({ PII_ENCRYPTION_KEY: b64(1), PII_HMAC_KEY: b64(9), ...extra })[name];

describe("field encryption [SR-02, Rule 3]", () => {
  const pii = createPiiCrypto(loadKeyRing(env()));

  it("round-trips and never stores the plaintext", async () => {
    const token = await pii.encrypt("nin", "23819044821");
    expect(token).not.toContain("23819044821");
    expect(token).toMatch(/^v1\.[\w-]+\.[\w-]+$/);
    expect(await pii.decrypt("nin", token)).toBe("23819044821");
  });

  it("uses a fresh IV, so equal values encrypt differently", async () => {
    expect(await pii.encrypt("phone", "08031245612")).not.toBe(await pii.encrypt("phone", "08031245612"));
  });

  it("detects tampering with the ciphertext", async () => {
    const [v, iv, ct] = (await pii.encrypt("email", "a@b.co")).split(".");
    const flipped = `${v}.${iv}.${ct!.slice(0, -2)}${ct!.endsWith("AA") ? "BB" : "AA"}`;
    await expect(pii.decrypt("email", flipped)).rejects.toThrow();
  });

  it("refuses a ciphertext moved to another column (AAD binding)", async () => {
    const token = await pii.encrypt("nin", "23819044821");
    await expect(pii.decrypt("bvn", token)).rejects.toThrow();
  });

  it("rejects malformed tokens and wrong keys", async () => {
    await expect(pii.decrypt("nin", "garbage")).rejects.toThrow("Malformed");
    const other = createPiiCrypto(loadKeyRing((n) => ({ PII_ENCRYPTION_KEY: b64(2), PII_HMAC_KEY: b64(9) })[n]));
    await expect(other.decrypt("nin", await pii.encrypt("nin", "1"))).rejects.toThrow();
  });
});

describe("key rotation [SR-03]", () => {
  it("reads old ciphertext after the current key changes and re-encrypts it under the new key", async () => {
    const v1 = createPiiCrypto(loadKeyRing(env()));
    const old = await v1.encrypt("bvn", "22145673390");

    const v2 = createPiiCrypto(
      loadKeyRing(env({ PII_KEY_VERSION: "2", PII_ENCRYPTION_KEY: b64(5), PII_ENCRYPTION_KEY_V1: b64(1) })),
    );
    expect(await v2.decrypt("bvn", old)).toBe("22145673390");

    const rotated = await v2.rotate("bvn", old);
    expect(rotated).toMatch(/^v2\./);
    expect(await v2.decrypt("bvn", rotated!)).toBe("22145673390");
    expect(await v2.rotate("bvn", rotated!)).toBeNull();
  });

  it("fails clearly when a retired key is missing", async () => {
    const v1 = createPiiCrypto(loadKeyRing(env()));
    const old = await v1.encrypt("nin", "1");
    const v2 = createPiiCrypto(loadKeyRing(env({ PII_KEY_VERSION: "2", PII_ENCRYPTION_KEY: b64(5) })));
    await expect(v2.decrypt("nin", old)).rejects.toThrow("No encryption key for version 1");
  });

  it("validates key material", () => {
    expect(() => loadKeyRing((n) => ({ PII_ENCRYPTION_KEY: "c2hvcnQ=", PII_HMAC_KEY: b64(9) })[n])).toThrow("32 bytes");
    expect(() => loadKeyRing(() => undefined)).toThrow("not set");
  });
});

describe("blind index [SR-02]", () => {
  const pii = createPiiCrypto(loadKeyRing(env()));

  it("matches the same identifier however it was typed", async () => {
    const a = await pii.blindIndex("phone", "0803 124 5612");
    expect(await pii.blindIndex("phone", "+234 803 124 5612")).toBe(a);
    expect(await pii.blindIndex("email", " Aisha.Bello@Gmail.com ")).toBe(await pii.blindIndex("email", "aisha.bello@gmail.com"));
  });

  it("separates fields and values, and depends on the key", async () => {
    expect(await pii.blindIndex("nin", "123")).not.toBe(await pii.blindIndex("bvn", "123"));
    expect(await pii.blindIndex("nin", "123")).not.toBe(await pii.blindIndex("nin", "124"));
    const other = createPiiCrypto(loadKeyRing((n) => ({ PII_ENCRYPTION_KEY: b64(1), PII_HMAC_KEY: b64(8) })[n]));
    expect(await other.blindIndex("nin", "123")).not.toBe(await pii.blindIndex("nin", "123"));
  });
});

describe("masked hints [Rule 3]", () => {
  it("reveal only the agreed trailing characters", () => {
    expect(hintFor("nin", "2381-904-4821")).toBe("****-***-4821");
    expect(hintFor("bvn", "22145673390")).toBe("*******3390");
    expect(hintFor("phone", "08031245612")).toBe("080****5612");
    expect(hintFor("email", "Aisha.Bello@gmail.com")).toBe("a***@gmail.com");
    expect(hintFor("dob", "14/03/1988")).toBe("**/**/1988");
    expect(hintFor("rc", "RC-1234521")).toBe("RC-*****21");
    expect(hintFor("address", "No. 14 Bauchi Road")).toBe("On file");
  });

  it("normalises Nigerian phone formats", () => {
    expect(normalize("phone", "+234 803 124 5612")).toBe("08031245612");
  });
});
