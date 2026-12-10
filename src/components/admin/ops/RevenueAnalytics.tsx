import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Banknote, CalendarDays, Receipt, TrendingUp } from "lucide-react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataTable, EmptyState, PageHeader, Panel, StatCard } from "@/components/shared";
import { RealAnalytics } from "@/components/staff/RealAnalytics";
import { formatKobo } from "@/lib/format";
import { useRevenueBreakdown, useRevenueSeries, type Grain } from "@/features/admin-ops";

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const GRAINS: Record<Grain, { label: string; title: string; range: () => [string, string]; tick: (p: string) => string }> = {
  day: { label: "Daily", title: "Last 30 days", range: () => { const t = new Date(); const f = new Date(); f.setDate(t.getDate() - 29); return [iso(f), iso(t)]; }, tick: (p) => p.slice(8) + "/" + p.slice(5, 7) },
  month: { label: "Monthly", title: "Last 12 months", range: () => { const t = new Date(); const f = new Date(t.getFullYear(), t.getMonth() - 11, 1); return [iso(f), iso(t)]; }, tick: (p) => new Date(p).toLocaleDateString("en-GB", { month: "short", year: "2-digit" }) },
  year: { label: "Yearly", title: "Last 5 years", range: () => { const t = new Date(); return [`${t.getFullYear() - 4}-01-01`, iso(t)]; }, tick: (p) => p.slice(0, 4) },
};
const short = (naira: number) => (naira >= 1e9 ? `₦${(naira / 1e9).toFixed(1)}bn` : naira >= 1e6 ? `₦${(naira / 1e6).toFixed(1)}m` : naira >= 1e3 ? `₦${(naira / 1e3).toFixed(0)}k` : `₦${naira}`);

/** Collected revenue by day, month or year, with a breakdown by source, from real payments. */
export function RevenueAnalytics() {
  const [grain, setGrain] = useState<Grain>("month");
  const g = GRAINS[grain];
  const [from, to] = useMemo(() => g.range(), [g]);
  const { data: series, isLoading } = useRevenueSeries(grain, from, to);
  const { data: breakdown } = useRevenueBreakdown(from, to);
  const total = (series ?? []).reduce((a, r) => a + r.collected_kobo, 0);
  const count = (series ?? []).reduce((a, r) => a + r.payments_count, 0);
  const best = (series ?? []).reduce<{ period: string; collected_kobo: number } | null>((b, r) => (!b || r.collected_kobo > b.collected_kobo ? r : b), null);
  const chart = (series ?? []).map((r) => ({ period: g.tick(r.period), naira: r.collected_kobo / 100 }));

  return (
    <>
      <PageHeader eyebrow="System administration" title="Revenue analytics" desc="Money actually collected, from confirmed payments. Dates follow the Nigerian calendar."
        actions={<Tabs value={grain} onValueChange={(v) => setGrain(v as Grain)}><TabsList>{(Object.keys(GRAINS) as Grain[]).map((k) => <TabsTrigger key={k} value={k}>{GRAINS[k].label}</TabsTrigger>)}</TabsList></Tabs>} />
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={`Collected · ${g.title.toLowerCase()}`} value={formatKobo(total)} icon={Banknote} />
        <StatCard label="Payments" value={count.toLocaleString()} hint="Confirmed in this period" icon={Receipt} />
        <StatCard label="Average payment" value={count ? formatKobo(Math.round(total / count)) : "—"} icon={TrendingUp} />
        <StatCard label={`Best ${g.label === "Daily" ? "day" : g.label === "Monthly" ? "month" : "year"}`} value={best && best.collected_kobo > 0 ? formatKobo(best.collected_kobo) : "—"} hint={best && best.collected_kobo > 0 ? g.tick(best.period) : "No payments yet"} icon={CalendarDays} />
      </div>
      <Panel title={`${g.label} revenue`} desc={g.title} className="mt-5">
        {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : total === 0 ? <EmptyState title="No revenue collected in this period" desc="Confirmed payments appear here as soon as they are made." /> : (
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={chart}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
              <XAxis dataKey="period" stroke="var(--muted-foreground)" fontSize={11} interval="preserveStartEnd" />
              <YAxis stroke="var(--muted-foreground)" fontSize={11} tickFormatter={short} width={56} />
              <Tooltip formatter={(v: number) => formatKobo(Math.round(v * 100))} contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 4 }} />
              <Bar dataKey="naira" name="Collected" fill="var(--primary)" radius={[2, 2, 0, 0]} maxBarSize={36} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </Panel>
      <Panel title="Where it came from" desc={g.title} className="mt-5">
        {!breakdown || breakdown.length === 0 ? <EmptyState title="Nothing to break down yet" /> : (
          <DataTable head={["Source", "Payments", "Collected", "Share"]}>
            {breakdown.map((b) => <tr key={b.label}><td className="font-medium">{b.label}</td><td>{b.payments_count}</td><td>{formatKobo(b.collected_kobo)}</td><td>{total ? `${Math.round((b.collected_kobo / total) * 100)}%` : "—"}</td></tr>)}
          </DataTable>
        )}
      </Panel>
      <RealAnalytics />
    </>
  );
}
