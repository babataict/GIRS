import type { FieldErrors, RegistrationInput } from "../../../supabase/functions/_shared/registration.ts";

type Fail = { ok: false; error: string; fields?: FieldErrors; attemptsLeft?: number; retryAfterSeconds?: number };

async function post<T extends object>(fn: string, body: unknown): Promise<(T & { ok: true }) | Fail> {
  try {
    const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/${fn}`, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: import.meta.env.VITE_SUPABASE_ANON_KEY ?? "" },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.ok && data["ok"] === true) return data as T & { ok: true };
    return { ok: false, error: String(data["error"] ?? "server_error"), ...data } as Fail;
  } catch {
    return { ok: false, error: "network" };
  }
}

type OtpIssued = { otp: { sentTo: string; expiresInMinutes: number }; devCode?: string };

export const registerTaxpayer = (input: RegistrationInput) => post<OtpIssued>("register-taxpayer", input);
export const verifyRegistrationOtp = (email: string, code: string) => post<{ tin: string }>("verify-registration-otp", { email, code });
export const resendRegistrationOtp = (email: string) => post<Partial<OtpIssued>>("verify-registration-otp", { email, resend: true });

const MESSAGES: Record<string, string> = {
  already_registered: "An account may already exist with these details. Try signing in or resetting your password.",
  identity_verification_failed: "We could not verify your identity details. Please check them and try again.",
  notice_outdated: "The Privacy Notice has been updated. Please reload this page and review it.",
  invalid_code: "That code is incorrect.",
  code_expired: "That code has expired. Request a new one.",
  too_many_attempts: "Too many incorrect codes. Request a new code.",
  too_soon: "Please wait a moment before requesting another code.",
  not_configured: "Registration is not available right now.",
  network: "We could not reach the server. Check your connection and try again.",
};
export const registrationMessage = (code: string) => MESSAGES[code] ?? "Something went wrong. Please try again.";
