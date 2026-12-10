// Identity verification (NIN / BVN / CAC). Mocked for now behind a real interface, so wiring NIMC
// or a licensed aggregator later only means adding another provider [FR-REG].
export type IdentityResult = { verified: true } | { verified: false; reason: "not_found" | "mismatch" };

export type IdentityProvider = {
  verifyIndividual(i: { nin: string; bvn?: string; dob: string; firstName: string; lastName: string }): Promise<IdentityResult>;
  verifyBusiness(i: { cac: string; officerNin: string; businessName: string }): Promise<IdentityResult>;
};

/**
 * Mock rules, so the failure path of UC-01 can be exercised:
 *  - a NIN, BVN or CAC number ending in 0000 is "not found"
 *  - a NIN ending in 9999 "does not match" the supplied details
 * Anything else with the right shape verifies.
 */
export const mockIdentityProvider: IdentityProvider = {
  async verifyIndividual({ nin, bvn }) {
    if (nin.endsWith("0000") || bvn?.endsWith("0000")) return { verified: false, reason: "not_found" };
    if (nin.endsWith("9999")) return { verified: false, reason: "mismatch" };
    return { verified: true };
  },
  async verifyBusiness({ cac, officerNin }) {
    if (cac.replace(/\D/g, "").endsWith("0000") || officerNin.endsWith("0000")) return { verified: false, reason: "not_found" };
    if (officerNin.endsWith("9999")) return { verified: false, reason: "mismatch" };
    return { verified: true };
  },
};

/** IDENTITY_MODE=mock selects the mock. Anything else fails closed until a real provider exists. */
export function identityProviderFromEnv(get: (name: string) => string | undefined): IdentityProvider | null {
  return get("IDENTITY_MODE") === "mock" ? mockIdentityProvider : null;
}
