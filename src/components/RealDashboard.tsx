import { Link } from "@tanstack/react-router";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertCircle, CalendarClock, CheckCircle2, FileText, Receipt, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, EmptyState, EncryptedBadge, PageHeader, Panel, StatCard, StatusBadge } from "@/components/shared";
import { formatKobo } from "@/lib/format";
import { useMyAssessments } from "@/features/casework";
import { useTccEligibility } from "@/features/clearance";
import { useMyPayments } from "@/features/payments";
import { useTaxpayerProfile } from "@/features/taxpayer";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const TAX_NAME: Record<string, string> = { paye: "PAYE", da: "Direct Assessment", wht: "Withholding Tax", dl: "Development Levy", bpl: "Business Premises Levy" };
const PAY_STATUS: Record<string, string> = { paid: "Paid", pending: "Pending", failed: "Failed" };
const fmt = (d: Date) => d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

/** Statutory dates computed from today: PAYE by the 10th, employer returns by 31 Jan, self-assessment by 31 Mar. */
function upcomingDates(now = new Date()) {
  const y = now.getFullYear();
  const next = (m: number, d: number) => { const t = new Date(y, m, d); return t >= now ? t : new Date(y + 1, m, d); };
  const paye = new Date(y, now.getMonth() + (now.getDate() > 10 ? 1 : 0), 10);
  return [
    { title: "PAYE monthly remittance", date: paye },
    { title: "Employer annual returns", date: next(0, 31) },
    { title: "Self-assessment returns", date: next(2, 31) },
  ].map((x) => ({ ...x, days: Math.ceil((x.date.getTime() - now.getTime()) / 86_400_000) })).sort((a, b) => a.days - b.days);
}

/** Real-mode taxpayer dashboard: the signed-in account's own figures only [FR-PROF-01]. */
export function RealDashboard() {
  const { data: profile } = useTaxpayerProfile();
  const { data: assessments } = useMyAssessments();
  const { data: payments } = useMyPayments();
  const { data: years } = useTccEligibility(profile.id);
  const year = new Date().getFullYear();

  const open = (assessments ?? []).filter((a) => a.status === "assessed" || a.status === "disputed");
  const outstanding = open.reduce((s, a) => s + a.amount_kobo, 0);
  const paid = (payments ?? []).filter((p) => p.status === "paid");
  const paidThisYear = paid.filter((p) => p.paid_at && new Date(p.paid_at).getFullYear() === year);
  const paidKobo = paidThisYear.reduce((s, p) => s + p.amount_kobo, 0);
  const assessedThisYear = (assessments ?? []).filter((a) => a.issued_at && new Date(a.issued_at).getFullYear() === year).reduce((s, a) => s + a.amount_kobo, 0);
  const compliant = !!years && years.length > 0 && years.every((y) => y.ok);
  const monthly = MONTHS.map((m, i) => ({ month: m, amount: paidThisYear.filter((p) => new Date(p.paid_at!).getMonth() === i).reduce((s, p) => s + p.amount_kobo, 0) / 100 }));
  const firstName = profile.name === "…" ? "" : profile.name.split(" ")[0];

  return (
    <>
      <PageHeader eyebrow="Taxpayer account" title={firstName ? `Welcome back, ${firstName}` : "Welcome back"} desc={`Here is your tax position for ${year}.`}
        actions={<Button asChild><Link to="/portal/payments">Make a payment</Link></Button>} />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="card-soft rule-brass flex flex-col p-6">
          <div className="flex items-center justify-between"><p className="eyebrow">Taxpayer Identification Number</p><EncryptedBadge label="Secured" /></div>
          <p className="mt-3 font-mono text-[22px] font-medium tracking-wide">{profile.tin}</p>
          <dl className="mt-auto grid grid-cols-2 gap-4 border-t pt-4 text-sm"><div><dt className="text-xs text-muted-foreground">Name</dt><dd className="font-medium">{profile.name}</dd></div><div className="text-right"><dt className="text-xs text-muted-foreground">LGA</dt><dd className="font-medium">{profile.lga}</dd></div></dl>
        </div>
        <div className="grid gap-5 sm:grid-cols-2 lg:col-span-2">
          <StatCard label={`Assessed in ${year}`} value={formatKobo(assessedThisYear)} hint="Notices of assessment issued this year" icon={Receipt} />
          <StatCard label="Outstanding balance" value={formatKobo(outstanding)} hint={open.length === 1 ? "1 open assessment" : `${open.length} open assessments`} icon={Wallet} tone={outstanding > 0 ? "danger" : "primary"} />
          <StatCard label="Paid this year" value={formatKobo(paidKobo)} hint={paidThisYear.length === 1 ? "1 payment" : `${paidThisYear.length} payments`} icon={CheckCircle2} />
          <div className="card-soft px-5 pb-4 pt-5">
            <p className="eyebrow">Compliance status</p>
            {compliant
              ? <p className="mt-2 flex items-center gap-2 text-[22px] font-semibold leading-none text-success"><CheckCircle2 className="h-5 w-5" aria-hidden /> Compliant</p>
              : <p className="mt-2 flex items-center gap-2 text-[22px] font-semibold leading-none text-warning-foreground dark:text-warning"><AlertCircle className="h-5 w-5" aria-hidden /> Action needed</p>}
            <p className="mt-2 text-xs text-muted-foreground">{compliant ? "Eligible for a Tax Clearance Certificate" : <Link to="/portal/clearance" className="underline">See what is outstanding</Link>}</p>
          </div>
        </div>
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <Panel title={`Payments in ${year}`} className="lg:col-span-2">
          {paidThisYear.length === 0 ? <EmptyState title="No payments yet this year" desc="Payments you make appear here by month." /> : (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={monthly}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="month" stroke="var(--muted-foreground)" fontSize={12} />
                <YAxis stroke="var(--muted-foreground)" fontSize={12} tickFormatter={(v: number) => `₦${v >= 1000 ? `${v / 1000}k` : v}`} />
                <Tooltip formatter={(v: number) => formatKobo(Math.round(v * 100))} contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 4 }} />
                <Bar dataKey="amount" fill="var(--primary)" radius={[2, 2, 0, 0]} maxBarSize={26} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </Panel>
        <Panel title="Upcoming deadlines">
          <ul className="-my-2 divide-y">
            {upcomingDates().map((d) => (
              <li key={d.title} className="flex items-center gap-3 py-3">
                <CalendarClock className={d.days < 15 ? "h-4 w-4 text-destructive" : "h-4 w-4 text-muted-foreground"} aria-hidden />
                <div className="flex-1"><p className="text-sm font-medium">{d.title}</p><p className="text-xs text-muted-foreground">{fmt(d.date)}</p></div>
                <span className={`num rounded-[3px] border px-1.5 text-xs font-semibold ${d.days < 15 ? "border-destructive/30 text-destructive" : ""}`}>{d.days} days</span>
              </li>
            ))}
          </ul>
          <Button asChild variant="outline" size="sm" className="mt-4 w-full"><Link to="/portal/returns"><FileText className="h-3.5 w-3.5" /> File a return</Link></Button>
        </Panel>
      </div>
      <Panel title="Recent payments" className="mt-5" actions={<Button asChild variant="ghost" size="sm"><Link to="/portal/payments">View all</Link></Button>}>
        {!payments || payments.length === 0 ? <EmptyState title="No payments yet" desc="When an assessment is issued you can pay it from Payments." /> : (
          <DataTable head={["Reference", "Date", "Tax type", "Amount", "Status"]}>
            {payments.slice(0, 5).map((p) => <tr key={p.id}><td className="font-mono text-xs">{p.receipt_no ?? p.reference}</td><td>{fmt(new Date(p.paid_at ?? p.created_at))}</td><td>{TAX_NAME[p.assessments?.tax_type_id ?? ""] ?? p.revenue_invoices?.description ?? "—"}</td><td className="font-medium">{formatKobo(p.amount_kobo)}</td><td><StatusBadge status={PAY_STATUS[p.status] ?? p.status} /></td></tr>)}
          </DataTable>
        )}
      </Panel>
    </>
  );
}
