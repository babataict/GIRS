// The signed-in taxpayer's own catalogue invoices: list, raise and pay [FR-PAY-01..04, UC-05].
// Reads go through RLS (own invoices only); writes go through the `payments` Edge Function.
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { callFunction } from "@/lib/functions";
import { getSupabase, isAuthConfigured } from "@/lib/supabase";
import { paymentMessage, type Method } from "@/features/payments";

export const INVOICE_PAGE_SIZE = 25;
const COLUMNS =
  "id, reference, description, mda_name, head_name, subhead_name, amount_kobo, note, status, due_date, created_at, paid_at, source, issued_by_name, payments(id, receipt_no, status, needs_refund)";

const ownInvoices = (from: number, to: number) =>
  getSupabase().from("revenue_invoices").select(COLUMNS, { count: "exact" }).order("created_at", { ascending: false }).range(from, to);

export type InvoiceFilter = "all" | "unpaid" | "paid";
export const useMyInvoices = (status: InvoiceFilter, page: number) =>
  useQuery({
    queryKey: ["invoices", "mine", status, page],
    enabled: isAuthConfigured,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const q = ownInvoices(page * INVOICE_PAGE_SIZE, (page + 1) * INVOICE_PAGE_SIZE - 1);
      const { data, error, count } = await (status === "all" ? q : q.eq("status", status));
      if (error) throw error;
      return { rows: data, total: count ?? 0 };
    },
  });
export type MyInvoice = NonNullable<ReturnType<typeof useMyInvoices>["data"]>["rows"][number];

export async function fetchMyInvoice(id: string): Promise<MyInvoice | null> {
  const { data } = await getSupabase().from("revenue_invoices").select(COLUMNS).eq("id", id).maybeSingle();
  return data;
}

/** The payment that settled the invoice (its receipt), if any. */
export const settledPayment = (i: MyInvoice) => i.payments.find((p) => p.status === "paid" && !p.needs_refund) ?? null;

export const createMyInvoice = (o: { subheadId: string; amountKobo?: number; note?: string; dueDate?: string }) =>
  callFunction<{ invoice: { id: string; reference: string; amountKobo: number } }>("payments", { action: "invoice-create", ...o });
export const payMyInvoice = (invoiceId: string, method: Method) =>
  callFunction<{ authorizationUrl: string; reference: string }>("payments", { action: "invoice-pay", invoiceId, method });

const MESSAGES: Record<string, string> = {
  already_paid: "This invoice has already been paid.",
  invalid_state: "This invoice can no longer be paid. Refresh and check.",
  account_not_active: "Your account is not active, so you cannot create or pay invoices right now.",
  inactive_item: "That item is not available right now.",
  invalid_amount: "Enter a valid amount.",
  amount_out_of_range: "That amount is outside the allowed range for this item.",
  rate_limited: "You have created many invoices in a short time. Please try again later.",
};
export const invoiceMessage = (code: string) => MESSAGES[code] ?? paymentMessage(code);
