import { createFileRoute } from "@tanstack/react-router";
import { CheckCircle2, Download, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PageHeader, Panel, StatCard } from "@/components/shared";
import { Gauge, ShieldAlert, Timer, Users } from "lucide-react";
import { pageMeta } from "@/lib/meta";
import { isDemoMode } from "@/lib/supabase";
import { RealReport } from "@/components/dpo/RealReport";

export const Route = createFileRoute("/staff/report")({ head: pageMeta("Compliance report", "NDPA 2023 compliance report."), component: () => (isDemoMode ? <Report /> : <RealReport />) });

const checks: [string, boolean][] = [
  ["DPO appointed and registered with NDPC", true],
  ["Privacy notice published and up to date", true],
  ["Record of processing activities maintained", true],
  ["DPIAs completed for high-risk processing", true],
  ["All breaches assessed within 72 hours", true],
  ["Annual compliance audit filed (CAR)", true],
  ["All rights requests answered within 30 days", false],
  ["MFA enforced for 100% of staff", false],
];

function Report() {
  return (
    <>
      <PageHeader title="Compliance report — Q3 2026" desc="Generated 28 Oct 2026" actions={<Button onClick={() => toast.success("Report exported", { description: "NDPA_Compliance_Q3_2026.pdf" })}><Download className="h-4 w-4" /> Export report</Button>} />
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Compliance score" value="87 / 100" icon={Gauge} />
        <StatCard label="Requests handled" value="46" hint="97.8% on time" icon={Timer} tone="gold" />
        <StatCard label="Breaches" value="2" hint="Both within 72h" icon={ShieldAlert} tone="navy" />
        <StatCard label="Staff trained" value="94%" icon={Users} />
      </div>
      <Panel title="Control checklist" className="mt-5">
        <ul className="grid gap-3 sm:grid-cols-2">
          {checks.map(([c, ok]) => <li key={c} className="flex items-center gap-3 rounded-lg border p-3 text-sm">{ok ? <CheckCircle2 className="h-5 w-5 text-success" /> : <XCircle className="h-5 w-5 text-destructive" />}{c}</li>)}
        </ul>
      </Panel>
    </>
  );
}
