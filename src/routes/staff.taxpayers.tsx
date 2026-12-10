import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/shared";
import { AdminTaxpayers } from "@/components/admin/ops/AdminTaxpayers";
import { isDemoMode } from "@/lib/supabase";
import { pageMeta } from "@/lib/meta";

export const Route = createFileRoute("/staff/taxpayers")({
  head: pageMeta("Taxpayers", "All registered taxpayers."),
  component: () => (isDemoMode ? <PageHeader title="Taxpayers" desc="Available when the app is connected to Supabase." /> : <AdminTaxpayers />),
});
