import { callFunction } from "@/lib/functions";
import type { CaseAction, RevealField, RevealPurpose } from "../../../supabase/functions/_shared/cases.ts";

export { REVEAL_PURPOSES } from "../../../supabase/functions/_shared/cases.ts";
export type { RevealField, RevealPurpose };

/** Staff casework and taxpayer objections: one Edge Function, role-checked server-side. */
export const caseAction = (a: CaseAction) =>
  callFunction<{ assessment?: { id: string; reference: string; status: string }; objection?: { id: string; reference: string }; status?: string }>("assessments", a);

export type RevealRequest = { taxpayerId: string; fields: RevealField[]; purpose: RevealPurpose; caseRef: string };
export const revealPii = (r: RevealRequest) => callFunction<{ values: Record<string, string | null> }>("reveal-pii", r);

export const saveApprovalThreshold = (valueKobo: number) =>
  callFunction<object>("admin-tax-rules", { setting: "assessment_approval_threshold_kobo", valueKobo });

const MESSAGES: Record<string, string> = {
  forbidden: "You do not have access to this record.",
  not_found: "That record could not be found.",
  invalid_state: "This item has already moved on. Refresh and check its status.",
  already_assigned: "This case is assigned to another officer.",
  already_exists: "An assessment already exists for this return.",
  self_approval: "You cannot approve an assessment you raised. An administrator decides it.",
  conflict_of_interest: "You raised this assessment, so another reviewer must decide the objection.",
  objection_window_closed: "The 30-day window to object has closed.",
  invalid_amount: "Enter a valid amount.",
  case_mismatch: "That case reference belongs to a different taxpayer.",
  too_many_requests: "Too many reveals this hour. Try again later.",
  network: "We could not reach the server. Check your connection.",
};
export const caseMessage = (code: string) => MESSAGES[code] ?? "Something went wrong. Please try again.";

/**
 * What the officer sees for a return: its own status, unless an assessment already exists. A return with a live
 * assessment (waiting for the admin, issued, disputed or settled) has nothing left for the officer to review.
 */
export type ReviewShape = { status: string; assessments: { status: string }[] | null };
const ASSESSMENT_STATE: Record<string, string> = { awaiting_approval: "Awaiting approval", assessed: "Assessed", disputed: "Disputed", settled: "Settled" };
export function reviewState(r: ReviewShape): { label: string; actionable: boolean } {
  const live = (r.assessments ?? []).find((a) => a.status !== "declined"); // a declined assessment sends the return back to the officer
  if (live) return { label: ASSESSMENT_STATE[live.status] ?? "Assessed", actionable: false };
  if (r.status === "rejected") return { label: "Queried", actionable: false };
  if (r.status === "assessed") return { label: "Assessed", actionable: false };
  return { label: statusLabel(r.status), actionable: r.status === "submitted" || r.status === "in_review" };
}

/** Database statuses -> the labels the UI already styles. */
const LABEL: Record<string, string> = {
  submitted: "Pending", in_review: "In Review", assessed: "Assessed", rejected: "Rejected", draft: "Draft",
  awaiting_approval: "Pending", declined: "Rejected", disputed: "Disputed", settled: "Settled", pending: "Pending",
  open: "Open", escalated: "In Review", maintained: "Closed", revised: "Closed",
};
export const statusLabel = (s: string) => LABEL[s] ?? s;
