import { createFileRoute, Link } from "@tanstack/react-router";
import { Activity, CheckSquare, ClipboardList, Cpu, Database, HardDrive, Server, ShieldCheck, TrendingUp, Users, Wifi } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { PageHeader, Panel, StatCard } from "@/components/shared";
import { useRole } from "@/components/staff/role";
import { formatNaira } from "@/lib/format";
import { pageMeta } from "@/lib/meta";
import { isDemoMode } from "@/lib/supabase";
import { RealStaffOverview } from "@/components/staff/RealStaffOverview";
import { RealAdminOverview } from "@/components/admin/RealAdminOverview";

export const Route = createFileRoute("/staff/")({ head: pageMeta("Staff overview", "GIRS staff workspace."), component: StaffHome });

function StaffHome() {
  const { role } = useRole();
  if (role === "System Admin") return isDemoMode ? <Health /> : <RealAdminOverview />;
  if (role === "Data Protection Officer") return <PageHeader title="Data Protection Office" desc="Open the DPO dashboard from the sidebar." actions={<Button asChild><Link to="/staff/dpo">Open DPO dashboard</Link></Button>} />;
  if (!isDemoMode) return <RealStaffOverview />;
  return (
    <>
      <PageHeader eyebrow="Staff workspace" title="Good morning, Hauwa" desc={`Signed in as ${role}. All data access is purpose-logged.`} />
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Returns to review" value="2" icon={ClipboardList} tone="gold" />
        <StatCard label="Assessments issued (Oct)" value="118" icon={CheckSquare} />
        <StatCard label="Taxpayers in caseload" value="640" icon={Users} tone="navy" />
        <StatCard label="PII reveals today" value="3" hint="Each logged with purpose" icon={ShieldCheck} />
      </div>
      <div className="mt-5 flex flex-wrap gap-3">
        <Button asChild><Link to="/staff/search">Search taxpayers</Link></Button><Button asChild variant="outline"><Link to="/staff/review">Review returns</Link></Button>
      </div>
    </>
  );
}

function Health() {
  const svcs = [
    { n: "API gateway", icon: Server, up: "99.98%", load: 34 },
    { n: "Database cluster", icon: Database, up: "99.99%", load: 58 },
    { n: "Payment connector", icon: Wifi, up: "99.91%", load: 22 },
    { n: "Storage (encrypted)", icon: HardDrive, up: "100%", load: 71 },
    { n: "Worker nodes", icon: Cpu, up: "99.95%", load: 46 },
    { n: "NIMC identity link", icon: ShieldCheck, up: "98.70%", load: 12 },
  ];
  return (
    <>
      <PageHeader eyebrow="System administration" title="System health" desc="Live status of GIRS e-Tax services (mock)." />
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {svcs.map((s) => (
          <div key={s.n} className="card-soft p-5">
            <div className="flex items-center justify-between"><div className="flex items-center gap-2"><s.icon className="h-5 w-5 text-primary" /><span className="font-medium">{s.n}</span></div><span className="flex items-center gap-1.5 text-xs text-success"><span className="h-2 w-2 rounded-full bg-success" />Operational</span></div>
            <p className="mt-4 text-xs text-muted-foreground">Uptime (30d) <b className="text-foreground">{s.up}</b></p>
            <div className="mt-3"><div className="mb-1 flex justify-between text-xs text-muted-foreground"><span>Load</span><span>{s.load}%</span></div><Progress value={s.load} /></div>
          </div>
        ))}
      </div>
      <Panel title="Encryption status" className="mt-5"><p className="text-sm text-muted-foreground">AES-256 at rest · TLS 1.3 in transit · Keys rotated 01 Oct 2026 · Next rotation 01 Jan 2027</p></Panel>
    </>
  );
}
