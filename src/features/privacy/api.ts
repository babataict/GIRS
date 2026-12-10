import { callFunction } from "@/lib/functions";
import type { DsrType, ReauthPurpose } from "../../../supabase/functions/_shared/privacy.ts";

export type { DsrType, ReauthPurpose };

/** Sends a re-authentication code. With mock delivery the code comes back as `devCode` (development only). */
export const requestCode = (purpose: ReauthPurpose) =>
  callFunction<{ sentTo: string | null; expiresInMinutes: number; devCode?: string }>("privacy", { action: "challenge", purpose });

export const submitDsr = (type: DsrType, details: string, code: string) =>
  callFunction<{ request: { reference: string; dueAt: string } }>("privacy", { action: "submit", type, details, code });

export const setConsent = (purpose: string, granted: boolean) => callFunction<object>("privacy", { action: "consent", purpose, granted });

export const exportMyData = (format: "json" | "pdf", code: string) =>
  callFunction<{ url: string; expiresInSeconds: number }>("export-my-data", { format, code });

const MESSAGES: Record<string, string> = {
  code_invalid: "That code is not right.",
  code_expired: "That code has expired. Ask for a new one.",
  too_many_attempts: "Too many attempts. Ask for a new code.",
  too_many_requests: "Please wait a minute before asking for another code.",
  already_exists: "You already have an open request of this type.",
  required_consent: "This consent is required while your tax account is active.",
  not_configured: "This service is not available yet. Please try again later.",
  network: "We could not reach the server. Check your connection.",
};
export const privacyMessage = (code: string) => MESSAGES[code] ?? "Something went wrong. Please try again.";

export const DSR_LABEL: Record<DsrType, string> = {
  access: "Access my data", rectification: "Rectify data", erasure: "Erase data",
  portability: "Data portability", objection: "Object to processing", restriction: "Restrict processing",
};
export const DSR_TYPE_BY_LABEL: Record<string, DsrType> = Object.fromEntries(Object.entries(DSR_LABEL).map(([k, v]) => [v, k as DsrType]));
