// TIN format follows the prototype: GM-<year>-<4 digits>-<4 digits>. The digits are random, so a
// TIN cannot be guessed from a neighbour's. The database unique constraint guards collisions.
export function generateTin(year: number, randomBytes: (n: number) => Uint8Array = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n))): string {
  const b = randomBytes(8);
  const digits = Array.from(b, (x) => x % 10).join("");
  return `GM-${year}-${digits.slice(0, 4)}-${digits.slice(4)}`;
}

export const TIN_PATTERN = /^GM-\d{4}-\d{4}-\d{4}$/;
