import { callFunction } from "@/lib/functions";
import type { Method } from "../../../supabase/functions/_shared/paystack.ts";

export type { Method };

/** Starts a Paystack hosted checkout. The amount is read from the assessment on the server. */
export const startPayment = (assessmentId: string, method: Method) =>
  callFunction<{ authorizationUrl: string; reference: string }>("payments", { action: "initiate", assessmentId, method });

/** Asks the server to check a payment with Paystack. The browser's return from checkout proves nothing by itself. */
export const verifyPayment = (reference: string) => callFunction<{ status: "paid" | "pending" | "failed" }>("payments", { action: "verify", reference });

export const fetchReceipt = (paymentId: string) => callFunction<{ filename: string; pdfBase64: string }>("payments", { action: "receipt", paymentId });

const MESSAGES: Record<string, string> = {
  payments_not_configured: "Online payment is not available yet. Please try again later.",
  already_paid: "This assessment has already been paid.",
  invalid_state: "This assessment cannot be paid right now (for example, it is under objection).",
  nothing_to_pay: "There is nothing to pay on this assessment.",
  gateway_error: "The payment service could not be reached. Please try again.",
  not_found: "We could not find that record.",
  network: "We could not reach the server. Check your connection.",
};
export const paymentMessage = (code: string) => MESSAGES[code] ?? "Something went wrong. Please try again.";
