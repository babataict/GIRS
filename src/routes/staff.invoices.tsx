import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/shared";
import { AdminInvoices } from "@/components/admin/ops/AdminInvoices";
import { isDemoMode } from "@/lib/supabase";
import { pageMeta } from "@/lib/meta";

export const Route = createFileRoute("/staff/invoices")({
  head: pageMeta("Invoices", "All invoices, paid and unpaid."),
  component: () => (isDemoMode ? <PageHeader title="Invoices" desc="Available when the app is connected to Supabase." /> : <AdminInvoices />),
});
