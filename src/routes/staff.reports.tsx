import { createFileRoute } from "@tanstack/react-router";
import { pageMeta } from "@/lib/meta";
import { AdminReports } from "@/components/admin/ops/AdminReports";
import { PageHeader } from "@/components/shared";
import { isDemoMode } from "@/lib/supabase";

export const Route = createFileRoute("/staff/reports")({
  head: pageMeta("Collection reports", "Collections by MDA, monthly and taxpayer performance reports."),
  component: () => (isDemoMode ? <PageHeader title="Collection reports" desc="Available once the system is connected to its server." /> : <AdminReports />),
});
