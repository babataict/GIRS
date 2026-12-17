import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/shared";
import { RealInvoices } from "@/components/RealInvoices";
import { pageMeta } from "@/lib/meta";
import { isDemoMode } from "@/lib/supabase";

export const Route = createFileRoute("/portal/invoices")({
  head: pageMeta("Invoices", "Create invoices, pay them and download receipts."),
  component: () => (isDemoMode ? <DemoInvoices /> : <RealInvoices />),
});

function DemoInvoices() {
  return (
    <>
      <PageHeader title="Invoices" desc="Create an invoice for a government fee, pay it and download the receipt." />
      <p className="card-soft p-5 text-sm">Invoices are available once the system is connected to its server.</p>
    </>
  );
}
