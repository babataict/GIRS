import { isAppRole, type AppRole } from "@/lib/roles";

export type TokenClaims = {
  /** undefined = the access-token hook did not run (claim absent); null = account has no role. */
  appRole: AppRole | null | undefined;
  lgaIds: string[];
  aal: string | null;
};

/**
 * Reads the claims of an access token for UI decisions only. The signature is NOT verified
 * here: RLS and the API verify the token, so this can never grant access by itself.
 */
export function readClaims(accessToken: string): TokenClaims {
  const empty: TokenClaims = { appRole: undefined, lgaIds: [], aal: null };
  try {
    const part = accessToken.split(".")[1];
    if (!part) return empty;
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, "="))) as Record<string, unknown>;
    const role = payload["app_role"];
    return {
      appRole: isAppRole(role) ? role : role === null ? null : undefined,
      lgaIds: Array.isArray(payload["lga_ids"]) ? payload["lga_ids"].filter((x): x is string => typeof x === "string") : [],
      aal: typeof payload["aal"] === "string" ? payload["aal"] : null,
    };
  } catch {
    return empty;
  }
}
