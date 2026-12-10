import { Link } from "@tanstack/react-router";
import { PolarAngleAxis, RadialBar, RadialBarChart, ResponsiveContainer } from "recharts";
import { AlertTriangle, Clock, FileCheck, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { DataTable, EmptyState, PageHeader, Panel, StatCard } from "@/components/shared";
import { complianceChecks, complianceScore, dpoAction, useAlerts, useMetrics } from "@/features/dpo";
import { cap, outcome, useDpoRefresh } from "./helpers";

/** Real-mode DPO dashboard on live counts [FR-DPO-01, FR-DPO-06]. */
export function RealDpoDashboard() {
  const { data: m } = useMetrics();
  const { data: alerts } = useAlerts();
  const refresh = useDpoRefresh();
  if (!m) return <PageHeader title="DPO dashboard" desc="Loading live compliance data…" />;
  const score = complianceScore(m);
  const failing = complianceChecks(m).filter((c) => !c.ok);
  const consentTotal = m.consents.reduce((a, c) => a + c.granted, 0);
  const ack = async (id: string) => { if (outcome(await dpoAction("alert-ack", { id }), "Alert acknowledged")) refresh(); };
  return (
    <>
      <PageHeader title="DPO dashboard" desc="Data Protection Officer · live compliance overview" actions={<Button asChild variant="outline"><Link to="/staff/report">Compliance report</Link></Button>} />
      <div className="grid gap-5 lg:grid-cols-4">
        <div className="card-soft flex flex-col items-center p-5 lg:row-span-2">
          <p className="self-start text-sm text-muted-foreground">NDPA compliance score</p>
          <div className="relative h-48 w-full">
            <ResponsiveContainer width="100%" height="100%"><RadialBarChart innerRadius="72%" outerRadius="100%" data={[{ v: score }]} startAngle={210} endAngle={-30}>
              <PolarAngleAxis type="number" domain={[0, 100]} tick={false} /><RadialBar dataKey="v" cornerRadius={10} fill="var(--primary)" background={{ fill: "var(--muted)" }} />
            </RadialBarChart></ResponsiveContainer>
            <div className="absolute inset-0 grid place-items-center"><div className="text-center"><p className="font-display text-4xl">{score}</p><p className="text-xs text-muted-foreground">/ 100 · controls met</p></div></div>
          </div>
          <ul className="w-full space-y-1 text-xs text-muted-foreground">{failing.length === 0 ? <li>✓ All controls met</li> : failing.map((c) => <li key={c.label} className="text-destructive">! {c.label}</li>)}</ul>
        </div>
        <StatCard label="Open rights requests" value={String(m.dsr.open)} icon={Clock} tone="gold" />
        <StatCard label="Overdue requests" value={String(m.dsr.overdue)} icon={AlertTriangle} tone="danger" />
        <StatCard label="Active consents" value={consentTotal.toLocaleString()} icon={FileCheck} />
        <StatCard label="Breaches this year" value={String(m.breaches.thisYear)} hint={`${m.breaches.open} open`} icon={ShieldAlert} tone="navy" />
        <div className="grid gap-3 sm:grid-cols-3 lg:col-span-2">
          {[["Rights requests", "/staff/dsr"], ["Breaches", "/staff/breaches"], ["DPIA register", "/staff/dpia"]].map(([l, to]) => <Button key={to} asChild variant="outline" className="h-full min-h-14"><Link to={to as "/staff/dsr"}>{l}</Link></Button>)}
        </div>
      </div>
      <Panel title="Security alerts" desc="More than 50 reveals of full personal data by one user within an hour." className="mt-5">
        {!alerts || alerts.length === 0 ? <EmptyState title="No open alerts" /> : (
          <DataTable head={["Alert", "Role", "Reveals in the hour", "Raised", ""]}>
            {alerts.map((a) => <tr key={a.id}><td className="font-medium">{a.kind === "reveal_rate" ? "Unusual reveal rate" : a.kind}</td><td>{cap(a.actor_role ?? "unknown")}</td><td>{a.observed_count}</td><td>{a.created_at.slice(0, 16).replace("T", " ")}</td><td className="text-right"><Button size="sm" variant="outline" onClick={() => void ack(a.id)}>Acknowledge</Button></td></tr>)}
          </DataTable>
        )}
      </Panel>
      <Panel title="Consent records overview" desc="Share of registered taxpayers with consent currently given" className="mt-5">
        <ul className="space-y-4">
          {m.consents.map((c) => { const rate = m.taxpayers ? Math.round((c.granted / m.taxpayers) * 100) : 0; return <li key={c.purpose}><div className="mb-1.5 flex justify-between text-sm"><span>{c.label}{c.required && " (required)"}</span><span className="text-muted-foreground">{c.granted.toLocaleString()} · {rate}%</span></div><Progress value={rate} /></li>; })}
        </ul>
      </Panel>
    </>
  );
}
