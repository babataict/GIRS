import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/shared";
import { AdminPayments } from "@/components/admin/ops/AdminPayments";
import { isDemoMode } from "@/lib/supabase";
import { pageMeta } from "@/lib/meta";

export const Route = createFileRoute("/staff/payments")({
  head: pageMeta("Payments", "The payment log."),
  component: () => (isDemoMode ? <PageHeader title="Payments" desc="Available when the app is connected to Supabase." /> : <AdminPayments />),
});
