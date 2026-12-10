import { createFileRoute, Link } from "@tanstack/react-router";
import { PolarAngleAxis, RadialBar, RadialBarChart, ResponsiveContainer } from "recharts";
import { AlertTriangle, Clock, FileCheck, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { PageHeader, Panel, StatCard } from "@/components/shared";
import { pageMeta } from "@/lib/meta";
import { isDemoMode } from "@/lib/supabase";
import { RealDpoDashboard } from "@/components/dpo/RealDpoDashboard";

export const Route = createFileRoute("/staff/dpo")({ head: pageMeta("DPO dashboard", "NDPA 2023 compliance overview."), component: () => (isDemoMode ? <Dpo /> : <RealDpoDashboard />) });

const consentStats = [
  { label: "TIN identity processing (required)", rate: 100, n: "182,440" },
  { label: "SMS & email reminders", rate: 71, n: "129,532" },
  { label: "FIRS / JTB reconciliation sharing", rate: 54, n: "98,518" },
  { label: "Anonymised research", rate: 38, n: "69,327" },
  { label: "Marketing of e-services", rate: 12, n: "21,893" },
];

function Dpo() {
  const score = 87;
  return (
    <>
      <PageHeader title="DPO dashboard" desc="Dr. Rakiya Mohammed · Data Protection Officer" actions={<Button asChild variant="outline"><Link to="/staff/report">Compliance report</Link></Button>} />
      <div className="grid gap-5 lg:grid-cols-4">
        <div className="card-soft flex flex-col items-center p-5 lg:row-span-2">
          <p className="self-start text-sm text-muted-foreground">NDPA compliance score</p>
          <div className="relative h-48 w-full">
            <ResponsiveContainer width="100%" height="100%"><RadialBarChart innerRadius="72%" outerRadius="100%" data={[{ v: score }]} startAngle={210} endAngle={-30}>
              <PolarAngleAxis type="number" domain={[0, 100]} tick={false} /><RadialBar dataKey="v" cornerRadius={10} fill="var(--primary)" background={{ fill: "var(--muted)" }} />
            </RadialBarChart></ResponsiveContainer>
            <div className="absolute inset-0 grid place-items-center"><div className="text-center"><p className="font-display text-4xl">{score}</p><p className="text-xs text-muted-foreground">/ 100 · Good</p></div></div>
          </div>
          <ul className="w-full space-y-1 text-xs text-muted-foreground"><li>✓ ROPA up to date</li><li>✓ DPIAs for high-risk processing</li><li className="text-destructive">! 1 overdue rights request</li></ul>
        </div>
        <StatCard label="Open rights requests" value="4" icon={Clock} tone="gold" />
        <StatCard label="Overdue requests" value="1" icon={AlertTriangle} tone="danger" />
        <StatCard label="Active consents" value="501,710" icon={FileCheck} />
        <StatCard label="Breaches this year" value="4" hint="1 notified to NDPC" icon={ShieldAlert} tone="navy" />
        <div className="grid gap-3 sm:grid-cols-3 lg:col-span-2">
          {[["Rights requests", "/staff/dsr"], ["Breaches", "/staff/breaches"], ["DPIA register", "/staff/dpia"]].map(([l, to]) => <Button key={to} asChild variant="outline" className="h-full min-h-14"><Link to={to as "/staff/dsr"}>{l}</Link></Button>)}
        </div>
      </div>
      <Panel title="Consent records overview" desc="Share of registered taxpayers with consent currently given" className="mt-5">
        <ul className="space-y-4">
          {consentStats.map((c) => <li key={c.label}><div className="mb-1.5 flex justify-between text-sm"><span>{c.label}</span><span className="text-muted-foreground">{c.n} · {c.rate}%</span></div><Progress value={c.rate} /></li>)}
        </ul>
      </Panel>
    </>
  );
}
