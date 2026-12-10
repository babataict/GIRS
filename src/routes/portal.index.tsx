import { createFileRoute, Link } from "@tanstack/react-router";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertCircle, CalendarClock, CheckCircle2, Wallet, Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTable, EncryptedBadge, PageHeader, Panel, StatCard, StatusBadge, TableSkeleton, useFakeLoading } from "@/components/shared";
import { formatNaira } from "@/lib/format";
import { useDeadlines } from "@/features/assessments";
import { useMonthlyPayments, usePayments } from "@/features/payments";
import { useTaxpayerProfile } from "@/features/taxpayer";
import { pageMeta } from "@/lib/meta";
import { isDemoMode } from "@/lib/supabase";
import { RealDashboard } from "@/components/RealDashboard";

export const Route = createFileRoute("/portal/")({ head: pageMeta("Dashboard", "Your Gombe State tax overview."), component: () => (isDemoMode ? <Dashboard /> : <RealDashboard />) });

function Dashboard() {
  const { data: deadlines } = useDeadlines();
  const { data: monthlyPayments } = useMonthlyPayments();
  const { data: payments } = usePayments();
  const { data: taxpayer } = useTaxpayerProfile();
  const loading = useFakeLoading();
  return (
    <>
      <PageHeader eyebrow="Taxpayer account" title="Welcome back, Aisha" desc="Here is your tax position for 2026." actions={<Button asChild><Link to="/portal/payments">Make a payment</Link></Button>} />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="card-soft rule-brass flex flex-col p-6">
          <div className="flex items-center justify-between"><p className="eyebrow">Taxpayer Identification Number</p><EncryptedBadge label="Secured" /></div>
          <p className="mt-3 font-mono text-[22px] font-medium tracking-wide">{taxpayer.tin}</p>
          <dl className="mt-auto grid grid-cols-2 gap-4 border-t pt-4 text-sm"><div><dt className="text-xs text-muted-foreground">Name</dt><dd className="font-medium">{taxpayer.name}</dd></div><div className="text-right"><dt className="text-xs text-muted-foreground">LGA</dt><dd className="font-medium">{taxpayer.lga}</dd></div></dl>
        </div>
        <div className="grid gap-5 sm:grid-cols-2 lg:col-span-2">
          <StatCard label="Tax liability (2026)" value={formatNaira(1_107_000)} hint="All tax types" icon={Receipt} />
          <StatCard label="Outstanding balance" value={formatNaira(567_000)} hint="2 open assessments" icon={Wallet} tone="danger" />
          <StatCard label="Paid this year" value={formatNaira(481_000)} hint="9 payments" icon={CheckCircle2} tone="gold" />
          <div className="card-soft px-5 pb-4 pt-5">
            <p className="eyebrow">Compliance status</p>
            <p className="mt-2 flex items-center gap-2 text-[22px] font-semibold leading-none text-success"><CheckCircle2 className="h-5 w-5" aria-hidden /> Compliant</p>
            <p className="mt-2 text-xs text-muted-foreground">Eligible for a Tax Clearance Certificate</p>
          </div>
        </div>
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <Panel title="Payments in 2026" className="lg:col-span-2">
          {loading ? <Skeleton className="h-64 w-full" /> : (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={monthlyPayments}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="month" stroke="var(--muted-foreground)" fontSize={12} />
                <YAxis stroke="var(--muted-foreground)" fontSize={12} tickFormatter={(v) => `₦${v / 1000}k`} />
                <Tooltip formatter={(v: number) => formatNaira(v)} contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8 }} />
                <Bar dataKey="amount" fill="var(--primary)" radius={[2, 2, 0, 0]} maxBarSize={26} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </Panel>
        <Panel title="Upcoming deadlines">
          <ul className="-my-2 divide-y">
            {deadlines.map((d) => (
              <li key={d.title} className="flex items-center gap-3 py-3">
                <CalendarClock className={d.days < 15 ? "h-4 w-4 text-destructive" : "h-4 w-4 text-muted-foreground"} aria-hidden />
                <div className="flex-1"><p className="text-sm font-medium">{d.title}</p><p className="text-xs text-muted-foreground">{d.date}</p></div>
                <span className={`num rounded-[3px] border px-1.5 text-xs font-semibold ${d.days < 15 ? "border-destructive/30 text-destructive" : ""}`}>{d.days} days</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground"><AlertCircle className="h-3.5 w-3.5" /> Late filing attracts a 10% penalty.</p>
        </Panel>
      </div>
      <Panel title="Recent payments" className="mt-5" actions={<Button asChild variant="ghost" size="sm"><Link to="/portal/payments">View all</Link></Button>}>
        {loading ? <TableSkeleton /> : (
          <DataTable head={["Reference", "Date", "Tax type", "Amount", "Status"]}>
            {payments.slice(0, 4).map((p) => <tr key={p.ref}><td className="font-mono text-xs">{p.ref}</td><td>{p.date}</td><td>{p.type}</td><td className="font-medium">{formatNaira(p.amount)}</td><td><StatusBadge status={p.status} /></td></tr>)}
          </DataTable>
        )}
      </Panel>
    </>
  );
}
