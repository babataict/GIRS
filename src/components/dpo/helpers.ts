import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { dpoMessage } from "@/features/dpo";

/** Refreshes every DPO query after a write. */
export function useDpoRefresh() {
  const qc = useQueryClient();
  return () => void qc.invalidateQueries({ queryKey: ["dpo-real"] });
}

/** Shows the outcome of a `dpo` / `dsr-handle` call; returns true on success. */
export function outcome(r: { ok: boolean; error?: string; [k: string]: unknown }, success: string, setErrors?: (f: Record<string, string>) => void) {
  if (r.ok) { toast.success(success); return true; }
  if (r.error === "validation" && r["fields"] && setErrors) setErrors(r["fields"] as Record<string, string>);
  else toast.error(dpoMessage(r.error ?? "server_error"));
  return false;
}

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ");
export const STATUS_LABEL: Record<string, string> = {
  pending: "Pending", in_review: "In Review", completed: "Completed", rejected: "Rejected", investigating: "Investigating", contained: "Contained",
  notified: "Notified", closed: "Closed", draft: "Draft", approved: "Approved", flagged: "Pending", done: "Completed",
  low: "Low", medium: "Medium", high: "High", critical: "Critical",
};
