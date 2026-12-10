import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { callFunction } from "@/lib/functions";
import { getSupabase, isAuthConfigured } from "@/lib/supabase";
import type { Method } from "@/features/payments";

// System admin screens: taxpayers, invoices, payments, the MDA catalogue and revenue figures.
// Taxpayer data arrives only through database functions that return masked values and record each detail view.

export const PAGE_SIZE = 25;
// Admin lists must show new sign-ups and payments without a manual refresh.
const common = { enabled: isAuthConfigured, placeholderData: keepPreviousData, staleTime: 0, refetchOnMount: "always", refetchOnWindowFocus: true, refetchInterval: 30_000 } as const;

export type TaxpayerDetail = {
  profile: { id: string; tin: string; name: string; businessName: string | null; type: string; lga: string; status: string; registeredAt: string; restrictedAt: string | null;
    nin: string | null; bvn: string | null; phone: string | null; email: string | null; rc: string | null; dob: string | null; address: string | null };
  stats: { returns: number; assessments: number; unpaidKobo: number; paidKobo: number; payments: number; certificates: number };
  invoices: { reference: string; description: string; amount_kobo: number; status: string; created_at: string }[];
  payments: { reference: string; receipt_no: string | null; amount_kobo: number; status: string; method: string; occurred_at: string }[];
};

export const useAdminTaxpayers = (f: { search: string; type: string; status: string; page: number }) =>
  useQuery({
    ...common,
    queryKey: ["admin-ops", "taxpayers", f],
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc("admin_taxpayer_list", {
        ...(f.search ? { p_search: f.search } : {}), ...(f.type !== "all" ? { p_type: f.type } : {}), ...(f.status !== "all" ? { p_status: f.status } : {}),
        p_limit: PAGE_SIZE, p_offset: f.page * PAGE_SIZE,
      });
      if (error) throw error;
      return { rows: data, total: Number(data[0]?.total_count ?? 0) };
    },
  });

/** Opening a taxpayer is written to their access history, so the result is kept for the open dialog and not refetched. */
export const useAdminTaxpayerDetail = (id: string | null) =>
  useQuery({
    enabled: isAuthConfigured && !!id,
    queryKey: ["admin-ops", "taxpayer", id],
    staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false, refetchOnReconnect: false,
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc("admin_taxpayer_detail", { p_id: id! });
      if (error) throw error;
      return data as unknown as TaxpayerDetail;
    },
  });

export const useAdminInvoices = (f: { status: string; search: string; page: number }) =>
  useQuery({
    ...common,
    queryKey: ["admin-ops", "invoices", f],
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc("admin_invoice_list", { p_status: f.status, ...(f.search ? { p_search: f.search } : {}), p_limit: PAGE_SIZE, p_offset: f.page * PAGE_SIZE });
      if (error) throw error;
      return { rows: data, total: Number(data[0]?.total_count ?? 0) };
    },
  });

export const useAdminPayments = (f: { search: string; status: string; from: string; to: string; page: number }) =>
  useQuery({
    ...common,
    queryKey: ["admin-ops", "payments", f],
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc("admin_payment_log", {
        p_status: f.status, ...(f.search ? { p_search: f.search } : {}), ...(f.from ? { p_from: f.from } : {}), ...(f.to ? { p_to: f.to } : {}),
        p_limit: PAGE_SIZE, p_offset: f.page * PAGE_SIZE,
      });
      if (error) throw error;
      return { rows: data, total: Number(data[0]?.total_count ?? 0) };
    },
  });

export type Subhead = { id: string; head_id: string; code: string; name: string; amount_type: string; fixed_amount_kobo: number | null; min_amount_kobo: number | null; max_amount_kobo: number | null; active: boolean };
export type Head = { id: string; mda_id: string; code: string; name: string; active: boolean; subheads: Subhead[] };
export type Mda = { id: string; code: string; name: string; active: boolean; heads: Head[] };

/** The whole catalogue (MDAs > revenue heads > sub-heads), assembled from three small reads. */
export const useMdaTree = () =>
  useQuery({
    enabled: isAuthConfigured,
    queryKey: ["admin-ops", "catalogue"],
    queryFn: async (): Promise<Mda[]> => {
      const sb = getSupabase();
      const [m, h, s] = await Promise.all([
        sb.from("mdas").select("id, code, name, active").order("name"),
        sb.from("revenue_heads").select("id, mda_id, code, name, active").order("name"),
        sb.from("revenue_subheads").select("id, head_id, code, name, amount_type, fixed_amount_kobo, min_amount_kobo, max_amount_kobo, active").order("name"),
      ]);
      if (m.error) throw m.error;
      if (h.error) throw h.error;
      if (s.error) throw s.error;
      return m.data.map((mda) => ({ ...mda, heads: h.data.filter((x) => x.mda_id === mda.id).map((head) => ({ ...head, subheads: s.data.filter((y) => y.head_id === head.id) })) }));
    },
  });

export type Grain = "day" | "month" | "year";
export const useRevenueSeries = (grain: Grain, from: string, to: string) =>
  useQuery({
    ...common,
    queryKey: ["admin-ops", "series", grain, from, to],
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc("admin_revenue_series", { p_grain: grain, p_from: from, p_to: to });
      if (error) throw error;
      return data;
    },
  });

export const useRevenueBreakdown = (from: string, to: string) =>
  useQuery({
    ...common,
    queryKey: ["admin-ops", "breakdown", from, to],
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc("admin_revenue_breakdown", { p_from: from, p_to: to });
      if (error) throw error;
      return data;
    },
  });

export const adminRevenue = <T extends object = { id?: string }>(action: string, payload: Record<string, unknown> = {}) => callFunction<T>("admin-revenue", { action, ...payload });
export const adminPay = (kind: "assessment" | "revenue", id: string, method: Method) => callFunction<{ authorizationUrl: string; reference: string }>("payments", { action: "admin-initiate", kind, id, method });
export const adminVerify = (reference: string) => callFunction<{ status: "paid" | "pending" | "failed" }>("payments", { action: "admin-verify", reference });
export const adminReceipt = (paymentId: string) => callFunction<{ filename: string; pdfBase64: string }>("payments", { action: "admin-receipt", paymentId });

const MESSAGES: Record<string, string> = {
  forbidden: "This needs the System Admin role with a verified session.",
  code_in_use: "That code is already used here. Choose another.",
  inactive_item: "That item is switched off. Enable it first.",
  in_use_unpaid: "Unpaid invoices still use this. Cancel or collect them first, or disable it instead.",
  invalid_amount: "Enter a valid amount.",
  amount_out_of_range: "That amount is outside the allowed range for this item.",
  account_not_active: "This taxpayer's account is not active, so it cannot be invoiced.",
  invalid_state: "This item has already changed. Refresh and check.",
  already_paid: "This invoice has already been paid.",
  nothing_to_pay: "There is nothing to pay on this invoice.",
  payments_not_configured: "Online payment is not available yet.",
  gateway_error: "The payment service could not be reached. Please try again.",
  not_found: "That record could not be found.",
  duplicate: "That phone number or email already belongs to another taxpayer.",
  network: "We could not reach the server. Check your connection.",
};
export const opsMessage = (code: string) => MESSAGES[code] ?? "Something went wrong. Please try again.";

export const TAX_STATUS_LABEL: Record<string, string> = { active: "Active", pending: "Pending", restricted: "Restricted", closed: "Closed", unpaid: "Unpaid", paid: "Paid", cancelled: "Cancelled", failed: "Failed" };
export const TYPE_LABEL: Record<string, string> = { individual: "Individual", business: "Corporate" };

// ---- Permissions of the signed-in administrator ----------------------------------------------------------------------
import type { PermissionKey } from "../../../supabase/functions/_shared/permissions.ts";

/** The signed-in admin's permissions. `["*"]` means unrestricted. */
export const useMyPermissions = () =>
  useQuery({
    queryKey: ["admin-ops", "my-permissions"],
    enabled: isAuthConfigured,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc("my_permissions");
      if (error) throw error;
      return (data ?? []) as string[];
    },
  });

/** True when the admin holds the permission. Demo mode (no real accounts) allows everything. */
export function useCan() {
  const { data } = useMyPermissions();
  return (key: PermissionKey) => !isAuthConfigured || (!!data && (data.includes("*") || data.includes(key)));
}

// ---- Dashboard and reports ----------------------------------------------------------------------------------------------
export type Money = { kobo: number; count?: number };
export type Dashboard = {
  today: Money; month: Money; prevMonth: Money; allTime: Money;
  invoices: { paid: number; unpaid: number; paidKobo: number; unpaidKobo: number };
  taxpayers: { total: number; new30: number };
  daily: { day: string; kobo: number; count: number }[]; monthly: { month: string; kobo: number; count: number }[];
  byMda: { label: string; kobo: number }[]; byMethod: { label: string; kobo: number }[];
  topPayers: { name: string; tin: string; kobo: number; count: number }[];
};
export const useAdminDashboard = (enabled = true) =>
  useQuery({
    queryKey: ["admin-ops", "dashboard"],
    enabled: isAuthConfigured && enabled,
    staleTime: 0, refetchOnMount: "always", refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc("admin_dashboard");
      if (error) throw error;
      return data as unknown as Dashboard;
    },
  });

export type CollectionRow = {
  id: string; reference: string; receipt_no: string | null; paid_at: string; amount_kobo: number; method: string; payer: string; tin: string;
  mda: string; head: string; subhead: string; item: string; invoice_ref: string; total_count: number; total_kobo: number;
};
export type CollectionSummary = {
  totalKobo: number; count: number; payers: number;
  byMda: { label: string; kobo: number; count: number }[]; byHead: { label: string; kobo: number; count: number }[];
  byMethod: { label: string; kobo: number; count: number }[]; byDay: { day: string; kobo: number; count: number }[];
};
export type ReportFilter = { from: string; to: string; mda: string; method: string; search: string };
const filterArgs = (f: ReportFilter) => ({ p_from: f.from, p_to: f.to, ...(f.mda ? { p_mda: f.mda } : {}), ...(f.method ? { p_method: f.method } : {}) });

export const useCollectionSummary = (f: ReportFilter) =>
  useQuery({
    ...common, queryKey: ["admin-ops", "collection-summary", f.from, f.to, f.mda, f.method],
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc("admin_collection_summary", filterArgs(f));
      if (error) throw error;
      return data as unknown as CollectionSummary;
    },
  });
export const useCollectionRows = (f: ReportFilter, page: number) =>
  useQuery({
    ...common, queryKey: ["admin-ops", "collection-rows", f, page],
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc("admin_collection_report", { ...filterArgs(f), ...(f.search ? { p_search: f.search } : {}), p_limit: PAGE_SIZE, p_offset: page * PAGE_SIZE });
      if (error) throw error;
      return { rows: data as unknown as CollectionRow[], total: Number(data[0]?.total_count ?? 0) };
    },
  });
/** Every row of the filter (up to 5000) for the CSV download. */
export async function fetchAllCollectionRows(f: ReportFilter): Promise<CollectionRow[]> {
  const { data, error } = await getSupabase().rpc("admin_collection_report", { ...filterArgs(f), ...(f.search ? { p_search: f.search } : {}), p_limit: 5000, p_offset: 0 });
  if (error) throw error;
  return data as unknown as CollectionRow[];
}
export const useCollectionMdas = () =>
  useQuery({
    queryKey: ["admin-ops", "collection-mdas"], enabled: isAuthConfigured, staleTime: 60_000,
    queryFn: async () => { const { data, error } = await getSupabase().rpc("admin_collection_mdas"); if (error) throw error; return data.map((r) => r.mda); },
  });

export type MonthRow = { month: string; collected_kobo: number; payments_count: number; payers: number; average_kobo: number; invoiced_kobo: number; invoices_count: number };
export const useMonthlyReport = () =>
  useQuery({
    ...common, queryKey: ["admin-ops", "monthly-report"],
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc("admin_monthly_report");
      if (error) throw error;
      return (data as unknown as MonthRow[]).map((r) => ({ ...r, collected_kobo: Number(r.collected_kobo), payments_count: Number(r.payments_count), payers: Number(r.payers), average_kobo: Number(r.average_kobo), invoiced_kobo: Number(r.invoiced_kobo), invoices_count: Number(r.invoices_count) }));
    },
  });

export type PerformanceRow = {
  taxpayer_id: string; name: string; tin: string; taxpayer_type: string; lga: string; invoiced_kobo: number; paid_kobo: number; outstanding_kobo: number;
  invoices_count: number; paid_count: number; last_payment: string | null; rate_pct: number; total_count: number;
};
export const usePerformance = (from: string, to: string, search: string, page: number) =>
  useQuery({
    ...common, queryKey: ["admin-ops", "performance", from, to, search, page],
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc("admin_taxpayer_performance", { p_from: from, p_to: to, ...(search ? { p_search: search } : {}), p_limit: PAGE_SIZE, p_offset: page * PAGE_SIZE });
      if (error) throw error;
      return { rows: data as unknown as PerformanceRow[], total: Number(data[0]?.total_count ?? 0) };
    },
  });
export async function fetchAllPerformance(from: string, to: string, search: string): Promise<PerformanceRow[]> {
  const { data, error } = await getSupabase().rpc("admin_taxpayer_performance", { p_from: from, p_to: to, ...(search ? { p_search: search } : {}), p_limit: 5000, p_offset: 0 });
  if (error) throw error;
  return data as unknown as PerformanceRow[];
}

export const adminTaxpayerUpdate = (taxpayerId: string, fields: Record<string, unknown>) => callFunction<object>("admin-taxpayers", { action: "update", taxpayerId, ...fields });
