import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/shared";
import { AdminMdas } from "@/components/admin/ops/AdminMdas";
import { isDemoMode } from "@/lib/supabase";
import { pageMeta } from "@/lib/meta";

export const Route = createFileRoute("/staff/mdas")({
  head: pageMeta("Manage MDAs", "MDAs, revenue heads and sub-heads."),
  component: () => (isDemoMode ? <PageHeader title="Manage MDAs" desc="Available when the app is connected to Supabase." /> : <AdminMdas />),
});
