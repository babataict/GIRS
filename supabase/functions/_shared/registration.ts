// Registration input validation, shared by the browser form and the register-taxpayer function
// [FR-REG, PR-03 data minimisation]. No dependencies, so it runs in Deno, Node and Vitest.
import { normalize } from "./crypto.ts";

export const GOMBE_LGAS = [
  "Akko", "Balanga", "Billiri", "Dukku", "Funakaye", "Gombe",
  "Kaltungo", "Kwami", "Nafada", "Shongom", "Yamaltu/Deba",
] as const;

export const MIN_AGE = 18;

export type RegistrationInput = {
  kind: "individual" | "business";
  firstName?: string;
  lastName?: string;
  businessName?: string;
  phone: string;
  email: string;
  password: string;
  nin: string; // individual's NIN, or the principal officer's NIN for a business
  bvn?: string;
  dob?: string; // YYYY-MM-DD, individuals only
  cac?: string; // businesses only
  address: string;
  town?: string;
  lga: (typeof GOMBE_LGAS)[number];
  consents: Record<string, boolean>;
  noticeVersion: string;
};

export type FieldErrors = Record<string, string>;

export function ageOn(dob: string, today: Date): number {
  const [y, m, d] = dob.split("-").map(Number) as [number, number, number];
  let age = today.getUTCFullYear() - y;
  if (today.getUTCMonth() + 1 < m || (today.getUTCMonth() + 1 === m && today.getUTCDate() < d)) age--;
  return age;
}

const hasControlChars = (v: string) => Array.from(v).some((c) => c.charCodeAt(0) < 32);
const text = (v: unknown, min: number, max: number) =>
  typeof v === "string" && v.trim().length >= min && v.trim().length <= max && !hasControlChars(v);

export function passwordProblem(pw: unknown): string | null {
  if (typeof pw !== "string" || pw.length < 10) return "Use at least 10 characters";
  if (pw.length > 128) return "Use at most 128 characters";
  if (!/[a-z]/.test(pw)) return "Include a lowercase letter";
  if (!/[A-Z]/.test(pw)) return "Include an uppercase letter";
  if (!/[0-9]/.test(pw)) return "Include a digit";
  return null;
}

export function validateRegistration(
  raw: unknown,
  today: Date = new Date(),
): { ok: true; value: RegistrationInput } | { ok: false; fields: FieldErrors } {
  const fields: FieldErrors = {};
  const r = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const str = (k: string) => (typeof r[k] === "string" ? (r[k] as string).trim() : "");

  const kind = r["kind"];
  if (kind !== "individual" && kind !== "business") fields["kind"] = "Choose individual or business";

  if (kind === "individual") {
    if (!text(r["firstName"], 1, 80)) fields["firstName"] = "Enter your first name";
    if (!text(r["lastName"], 1, 80)) fields["lastName"] = "Enter your surname";
    const dob = str("dob");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || Number.isNaN(Date.parse(dob))) fields["dob"] = "Enter a valid date of birth";
    else if (Date.parse(dob) > today.getTime()) fields["dob"] = "Date of birth cannot be in the future";
    else if (ageOn(dob, today) < MIN_AGE) fields["dob"] = `You must be at least ${MIN_AGE} to register`;
    else if (ageOn(dob, today) > 120) fields["dob"] = "Enter a valid date of birth";
  } else if (kind === "business") {
    if (!text(r["businessName"], 2, 120)) fields["businessName"] = "Enter the registered business name";
    if (!/^RC-?\d{5,8}$/i.test(str("cac"))) fields["cac"] = "Enter a valid CAC number, e.g. RC-1234567";
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str("email")) || str("email").length > 254) fields["email"] = "Enter a valid email address";
  if (!/^0\d{10}$/.test(normalize("phone", str("phone")))) fields["phone"] = "Enter a valid 11-digit Nigerian phone number";
  if (!/^\d{11}$/.test(normalize("nin", str("nin")))) fields["nin"] = "NIN must be 11 digits";
  if (str("bvn") && !/^\d{11}$/.test(normalize("bvn", str("bvn")))) fields["bvn"] = "BVN must be 11 digits";
  const pwProblem = passwordProblem(r["password"]);
  if (pwProblem) fields["password"] = pwProblem;
  if (!text(r["address"], 5, 200)) fields["address"] = "Enter your street address";
  if (str("town").length > 80) fields["town"] = "Town is too long";
  if (!(GOMBE_LGAS as readonly string[]).includes(str("lga"))) fields["lga"] = "Select your Local Government Area";

  const consents = r["consents"];
  if (typeof consents !== "object" || consents === null || Object.values(consents).some((v) => typeof v !== "boolean")) {
    fields["consents"] = "Consent choices are missing";
  }
  if (!text(r["noticeVersion"], 1, 20)) fields["noticeVersion"] = "Privacy notice version is missing";

  if (Object.keys(fields).length) return { ok: false, fields };
  return {
    ok: true,
    value: {
      kind: kind as "individual" | "business",
      ...(kind === "individual"
        ? { firstName: str("firstName"), lastName: str("lastName"), dob: str("dob") }
        : { businessName: str("businessName"), cac: str("cac") }),
      phone: normalize("phone", str("phone")),
      email: str("email").toLowerCase(),
      password: r["password"] as string,
      nin: normalize("nin", str("nin")),
      ...(str("bvn") ? { bvn: normalize("bvn", str("bvn")) } : {}),
      address: str("address"),
      ...(str("town") ? { town: str("town") } : {}),
      lga: str("lga") as RegistrationInput["lga"],
      consents: consents as Record<string, boolean>,
      noticeVersion: str("noticeVersion"),
    },
  };
}
