import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/shared";
import { RealSupportQueue } from "@/components/staff/RealSupportQueue";
import { isDemoMode } from "@/lib/supabase";
import { pageMeta } from "@/lib/meta";

export const Route = createFileRoute("/staff/support")({
  head: pageMeta("Support tickets", "Answer taxpayer support tickets."),
  component: () => (isDemoMode ? <PageHeader title="Support tickets" desc="Available when the app is connected to Supabase." /> : <RealSupportQueue />),
});
