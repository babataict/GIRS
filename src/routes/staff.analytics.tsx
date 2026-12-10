import { createFileRoute } from "@tanstack/react-router";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Banknote, Target, TrendingUp, Users } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader, Panel, StatCard, useFakeLoading } from "@/components/shared";
import { formatNaira } from "@/lib/format";
import { useMonthlyRevenue, useRevenueByLga, useRevenueByType } from "@/features/analytics";
import { pageMeta } from "@/lib/meta";
import { isDemoMode } from "@/lib/supabase";
import { RevenueAnalytics } from "@/components/admin/ops/RevenueAnalytics";

export const Route = createFileRoute("/staff/analytics")({ head: pageMeta("Revenue analytics", "Gombe State revenue performance."), component: () => (isDemoMode ? <Analytics /> : <RevenueAnalytics />) });

const COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];
const tip = { contentStyle: { background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8 }, formatter: (v: number) => formatNaira(v) };
const m = (v: number) => `₦${(v / 1e6).toFixed(0)}m`;

function Analytics() {
  const { data: monthlyRevenue } = useMonthlyRevenue();
  const { data: revenueByLga } = useRevenueByLga();
  const { data: revenueByType } = useRevenueByType();
  const loading = useFakeLoading(700);
  const total = revenueByType.reduce((a, b) => a + b.value, 0);
  return (
    <>
      <PageHeader title="Revenue analytics" desc="January – October 2026 · aggregated, no personal data." />
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total revenue YTD" value={`₦${(total / 1e9).toFixed(2)}bn`} icon={Banknote} />
        <StatCard label="vs. target" value="+8.4%" icon={Target} tone="gold" />
        <StatCard label="Active taxpayers" value="182,440" icon={Users} tone="navy" />
        <StatCard label="MoM growth" value="+5.4%" icon={TrendingUp} />
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <Panel title="Monthly trend vs target" className="lg:col-span-2">
          {loading ? <Skeleton className="h-72" /> : <ResponsiveContainer width="100%" height={290}><AreaChart data={monthlyRevenue}>
            <defs><linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--primary)" stopOpacity={0.35} /><stop offset="100%" stopColor="var(--primary)" stopOpacity={0} /></linearGradient></defs>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} /><XAxis dataKey="month" fontSize={12} stroke="var(--muted-foreground)" /><YAxis tickFormatter={m} fontSize={12} stroke="var(--muted-foreground)" /><Tooltip {...tip} /><Legend />
            <Area type="monotone" dataKey="actual" name="Actual" stroke="var(--primary)" fill="url(#g1)" strokeWidth={2} /><Line type="monotone" dataKey="target" name="Target" stroke="var(--gold)" strokeDasharray="5 5" />
          </AreaChart></ResponsiveContainer>}
        </Panel>
        <Panel title="By tax type">
          {loading ? <Skeleton className="h-72" /> : <ResponsiveContainer width="100%" height={290}><PieChart><Pie data={revenueByType} dataKey="value" nameKey="name" innerRadius={55} outerRadius={95} paddingAngle={2}>{revenueByType.map((_, i) => <Cell key={i} fill={COLORS[i]} />)}</Pie><Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 12 }} /></PieChart></ResponsiveContainer>}
        </Panel>
      </div>
      <Panel title="Revenue by LGA" className="mt-5">
        {loading ? <Skeleton className="h-72" /> : <ResponsiveContainer width="100%" height={300}><BarChart data={revenueByLga}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} /><XAxis dataKey="lga" fontSize={11} stroke="var(--muted-foreground)" interval={0} angle={-25} textAnchor="end" height={60} /><YAxis tickFormatter={m} fontSize={12} stroke="var(--muted-foreground)" /><Tooltip {...tip} /><Bar dataKey="value" fill="var(--secondary)" radius={[2, 2, 0, 0]} /></BarChart></ResponsiveContainer>}
      </Panel>
    </>
  );
}
