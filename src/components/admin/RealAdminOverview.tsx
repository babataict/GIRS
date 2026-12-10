import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Banknote, CalendarDays, FileText, Percent, ScrollText, ShieldCheck, TrendingUp, Users, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, PageHeader, Panel, StatCard } from "@/components/shared";
import { formatKobo } from "@/lib/format";
import { getSupabase, isAuthConfigured } from "@/lib/supabase";
import { Columns, Donut, Ranking, Trend } from "@/components/admin/ops/charts";
import { useAdminDashboard, useCan } from "@/features/admin-ops";
import { STAFF_ROLE_LABEL, type StaffRole } from "@/lib/roles";

type Stats = {
  generatedAt: string;
  usersByRole: Record<string, number>;
  staffByStatus: Record<string, number>;
  staffWithMfa: number;
  signInsLast7Days: number;
  taxpayers: { total: number; active: number; individuals: number; businesses: number; newLast30Days: number };
  returns: { submitted: number; awaitingReview: number };
  assessments: { issued: number; awaitingApproval: number; outstandingKobo: number };
  payments: { count: number; collectedKobo: number; needsRefund: number };
  tccsIssued: number;
  privacy: { openRequests: number; openBreaches: number; openAlerts: number };
  auditEntries: number;
  emailOutbox: Record<string, number>;
};

const ROLE_LABEL: Record<string, string> = { taxpayer: "Taxpayer", business_agent: "Business agent", ...STAFF_ROLE_LABEL };
const STAFF: StaffRole[] = ["tax_officer", "dpo", "system_admin"];

/** Admin overview on live platform figures: counts and totals only, no taxpayer details [FR-ADM-06]. */
export function RealAdminOverview() {
  const { data: s, isLoading } = useQuery({
    queryKey: ["admin-real", "platform"],
    enabled: isAuthConfigured,
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc("admin_platform_stats");
      if (error) throw error;
      return data as unknown as Stats;
    },
  });
  const canSee = useCan()("analytics.view");
  const { data: dash } = useAdminDashboard(canSee);
  if (isLoading || !s) return <PageHeader eyebrow="System administration" title="Platform overview" desc="Loading live figures…" />;
  const staffTotal = STAFF.reduce((n, r) => n + (s.usersByRole[r] ?? 0), 0);
  const allUsers = Object.values(s.usersByRole).reduce((a, b) => a + b, 0);
  const row = (k: string, v: string | number) => <tr key={k}><td className="text-muted-foreground">{k}</td><td className="text-right font-medium">{v}</td></tr>;

  return (
    <>
      <PageHeader eyebrow="System administration" title="Platform overview" desc={`Live figures as at ${new Date(s.generatedAt).toLocaleString("en-GB")}. Counts only; administrators never see taxpayer details.`}
        actions={<><Button asChild><Link to="/staff/approvals">Approvals{s.assessments.awaitingApproval > 0 ? ` (${s.assessments.awaitingApproval})` : ""}</Link></Button><Button asChild variant="outline"><Link to="/staff/users">Users & roles</Link></Button><Button asChild variant="outline"><Link to="/staff/audit">Audit logs</Link></Button></>} />
      {canSee && dash && <Collections d={dash} />}
      <h2 className="mb-3 mt-8 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Platform</h2>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="User accounts" value={String(allUsers)} hint={`${staffTotal} staff · ${s.signInsLast7Days} signed in this week`} icon={Users} />
        <StatCard label="Registered taxpayers" value={String(s.taxpayers.total)} hint={`${s.taxpayers.newLast30Days} new in the last 30 days`} icon={FileText} />
        <StatCard label="Revenue collected" value={formatKobo(s.payments.collectedKobo)} hint={`${s.payments.count} payments`} icon={Banknote} />
        <StatCard label="Staff with MFA" value={`${s.staffWithMfa} / ${staffTotal}`} hint="Authenticator app enrolled" icon={ShieldCheck} />
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <Panel title="Users by role">
          <DataTable head={["Role", "Accounts"]}>
            {Object.entries(s.usersByRole).sort((a, b) => b[1] - a[1]).map(([r, n]) => row(ROLE_LABEL[r] ?? r, n))}
          </DataTable>
        </Panel>
        <Panel title="Tax activity">
          <DataTable head={["Item", "Total"]}>
            {row("Taxpayers active", s.taxpayers.active)}
            {row("Individuals / businesses", `${s.taxpayers.individuals} / ${s.taxpayers.businesses}`)}
            {row("Returns filed", s.returns.submitted)}
            {row("Returns awaiting review", s.returns.awaitingReview)}
            {row("Assessments issued", s.assessments.issued)}
            {row("Awaiting administrator approval", s.assessments.awaitingApproval)}
            {row("Outstanding", formatKobo(s.assessments.outstandingKobo))}
            {row("Clearance certificates issued", s.tccsIssued)}
            {s.payments.needsRefund > 0 && row("Payments needing refund", s.payments.needsRefund)}
          </DataTable>
        </Panel>
        <Panel title="Accounts, privacy and logs">
          <DataTable head={["Item", "Total"]}>
            {Object.entries(s.staffByStatus).map(([k, n]) => row(`Staff ${k}`, n))}
            {row("Open rights requests", s.privacy.openRequests)}
            {row("Open breaches", s.privacy.openBreaches)}
            {row("Unacknowledged security alerts", s.privacy.openAlerts)}
            {row("Audit log entries", s.auditEntries.toLocaleString())}
            {Object.entries(s.emailOutbox).map(([k, n]) => row(`Emails ${k}`, n))}
          </DataTable>
        </Panel>
      </div>
      <Panel title="Protection in place" className="mt-5" actions={<ScrollText className="h-4 w-4 text-muted-foreground" aria-hidden />}>
        <p className="text-sm text-muted-foreground">Personal identifiers encrypted with AES-256-GCM per field · TLS in transit · row-level security on every table · hash-chained audit log (verify it under Audit logs) · MFA required for system admins, optional for other staff.</p>
      </Panel>
    </>
  );
}

const METHOD_LABEL: Record<string, string> = { card: "Card", bank_transfer: "Bank transfer", ussd: "USSD" };

/** Collections at a glance: key figures and charts from confirmed payments. */
function Collections({ d }: { d: NonNullable<ReturnType<typeof useAdminDashboard>["data"]> }) {
  const billed = d.invoices.paidKobo + d.invoices.unpaidKobo;
  const rate = billed ? Math.round((d.invoices.paidKobo / billed) * 100) : 0;
  const delta = d.prevMonth.kobo > 0 ? Math.round(((d.month.kobo - d.prevMonth.kobo) / d.prevMonth.kobo) * 100) : null;
  const daily = d.daily.map((x) => ({ label: x.day.slice(8, 10) + "/" + x.day.slice(5, 7), naira: x.kobo / 100 }));
  const monthly = d.monthly.map((x) => ({ label: new Date(x.month).toLocaleDateString("en-GB", { month: "short", year: "2-digit" }), naira: x.kobo / 100 }));
  return (
    <>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Collected today" value={formatKobo(d.today.kobo)} hint={`${d.today.count ?? 0} payment${d.today.count === 1 ? "" : "s"}`} icon={CalendarDays} />
        <StatCard label="This month" value={formatKobo(d.month.kobo)} hint={delta === null ? `${d.month.count ?? 0} payments` : `${delta >= 0 ? "+" : ""}${delta}% on last month`} icon={TrendingUp} tone="gold" />
        <StatCard label="Overall collections" value={formatKobo(d.allTime.kobo)} hint={`${d.allTime.count ?? 0} payments`} icon={Banknote} tone="navy" />
        <StatCard label="Outstanding" value={formatKobo(d.invoices.unpaidKobo)} hint={`${d.invoices.unpaid} unpaid invoice${d.invoices.unpaid === 1 ? "" : "s"}`} icon={Wallet} />
        <StatCard label="Collection rate" value={`${rate}%`} hint="Paid share of everything billed" icon={Percent} />
        <StatCard label="Taxpayers" value={String(d.taxpayers.total)} hint={`${d.taxpayers.new30} new in 30 days`} icon={Users} />
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <Panel title="Daily collections" desc="Last 30 days" className="lg:col-span-2"><Trend data={daily} /></Panel>
        <Panel title="Collections by MDA" desc="All time"><Donut data={d.byMda} /></Panel>
        <Panel title="Monthly collections" desc="Last 12 months" className="lg:col-span-2"><Columns data={monthly} /></Panel>
        <Panel title="Payment method" desc="All time"><Donut data={d.byMethod.map((m) => ({ ...m, label: METHOD_LABEL[m.label] ?? m.label }))} /></Panel>
        <Panel title="Invoices" desc="Paid against unpaid, by value"><Donut data={[{ label: "Paid", kobo: d.invoices.paidKobo }, { label: "Unpaid", kobo: d.invoices.unpaidKobo }]} /></Panel>
        <Panel title="Top payers" desc="Highest paid, all time" className="lg:col-span-2">
          {d.topPayers.length === 0 ? <p className="text-sm text-muted-foreground">No payments yet.</p> : <Ranking data={d.topPayers.map((p) => ({ label: p.name, naira: p.kobo / 100 }))} />}
        </Panel>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">Open <Link to="/staff/reports" className="text-primary underline">Collection reports</Link> to filter by MDA and download.</p>
    </>
  );
}
