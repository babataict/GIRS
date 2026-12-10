import { useMemo, useState } from "react";
import { Banknote, Download, Printer, Receipt, Search, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, EmptyState, PageHeader, Panel, StatCard, StatusBadge } from "@/components/shared";
import { formatKobo } from "@/lib/format";
import { saveCsv } from "@/lib/csv";
import { useDebounced } from "@/lib/use-debounced";
import {
  fetchAllCollectionRows, fetchAllPerformance, useCan, useCollectionMdas, useCollectionRows, useCollectionSummary, useMonthlyReport, usePerformance,
  type ReportFilter,
} from "@/features/admin-ops";
import { Pager } from "./common";
import { Columns, Donut, Ranking, Trend } from "./charts";
import { dateTime } from "./format";

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const monthRange = (offset: number): [string, string] => { const t = new Date(); return [iso(new Date(t.getFullYear(), t.getMonth() + offset, 1)), iso(new Date(t.getFullYear(), t.getMonth() + offset + 1, 0))]; };
const PRESETS: [string, () => [string, string]][] = [
  ["This month", () => monthRange(0)], ["Last month", () => monthRange(-1)],
  ["This year", () => [`${new Date().getFullYear()}-01-01`, iso(new Date())]], ["Last 12 months", () => { const t = new Date(); return [iso(new Date(t.getFullYear(), t.getMonth() - 11, 1)), iso(t)]; }],
];
const METHOD_LABEL: Record<string, string> = { card: "Card", bank_transfer: "Bank transfer", ussd: "USSD" };
const naira = (kobo: number) => (kobo / 100).toFixed(2);
const monthName = (m: string) => new Date(`${m.slice(0, 7)}-01T12:00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });

function Range({ from, to, onChange }: { from: string; to: string; onChange: (f: string, t: string) => void }) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="space-y-1"><Label htmlFor="r-from" className="text-xs">From</Label><Input id="r-from" type="date" value={from} max={to} onChange={(e) => e.target.value && onChange(e.target.value, to)} className="w-40" /></div>
      <div className="space-y-1"><Label htmlFor="r-to" className="text-xs">To</Label><Input id="r-to" type="date" value={to} min={from} onChange={(e) => e.target.value && onChange(from, e.target.value)} className="w-40" /></div>
      <div className="flex flex-wrap gap-1.5">{PRESETS.map(([l, r]) => <Button key={l} size="sm" variant="outline" onClick={() => onChange(...r())}>{l}</Button>)}</div>
    </div>
  );
}

/** Collections by MDA, monthly reports and taxpayer performance, each with a download. */
export function AdminReports() {
  const can = useCan();
  if (!can("reports.view")) return <PageHeader eyebrow="System administration" title="Collection reports" desc="You do not have permission to view reports." />;
  return (
    <>
      <PageHeader eyebrow="System administration" title="Collection reports" desc="Filter collections by MDA, then download. Figures count confirmed payments only; dates follow the Nigerian calendar." />
      <Tabs defaultValue="collections">
        <TabsList><TabsTrigger value="collections">Collections</TabsTrigger><TabsTrigger value="monthly">Monthly report</TabsTrigger><TabsTrigger value="performance">Taxpayer performance</TabsTrigger></TabsList>
        <TabsContent value="collections" className="mt-5"><Collections /></TabsContent>
        <TabsContent value="monthly" className="mt-5"><Monthly /></TabsContent>
        <TabsContent value="performance" className="mt-5"><Performance /></TabsContent>
      </Tabs>
    </>
  );
}

function Collections() {
  const [[from, to], setRange] = useState<[string, string]>(monthRange(0));
  const [mda, setMda] = useState(""), [method, setMethod] = useState(""), [search, setSearch] = useState(""), [page, setPage] = useState(0), [busy, setBusy] = useState(false);
  const q = useDebounced(search.trim(), 300);
  const f: ReportFilter = { from, to, mda, method, search: q };
  const { data: mdas } = useCollectionMdas();
  const { data: sum } = useCollectionSummary(f);
  const { data: list, isLoading } = useCollectionRows(f, page);
  const reset = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(0); };

  const download = async () => {
    setBusy(true);
    try {
      const rows = await fetchAllCollectionRows(f);
      if (rows.length === 0) return void toast("Nothing to download for this filter.");
      saveCsv(`collections_${from}_to_${to}${mda ? "_" + mda.slice(0, 20) : ""}.csv`,
        ["Date paid", "Receipt no.", "Payment reference", "Invoice ref.", "Payer", "TIN", "MDA", "Revenue head", "Sub-head", "Item", "Method", "Amount (NGN)"],
        rows.map((r) => [r.paid_at.slice(0, 10), r.receipt_no, r.reference, r.invoice_ref, r.payer, r.tin, r.mda, r.head, r.subhead, r.item, METHOD_LABEL[r.method] ?? r.method, naira(r.amount_kobo)]));
      if (rows.length >= 5000) toast("The first 5,000 rows were downloaded. Narrow the dates for the rest.");
    } catch { toast.error("The download failed. Please try again."); } finally { setBusy(false); }
  };
  const downloadSummary = () => {
    if (!sum) return;
    saveCsv(`collections_by_mda_${from}_to_${to}.csv`, ["MDA", "Payments", "Collected (NGN)", "Share %"],
      sum.byMda.map((m) => [m.label, m.count, naira(m.kobo), sum.totalKobo ? ((m.kobo / sum.totalKobo) * 100).toFixed(1) : "0"]));
  };

  const trend = useMemo(() => (sum?.byDay ?? []).map((d) => ({ label: d.day.slice(8) + "/" + d.day.slice(5, 7), naira: d.kobo / 100 })), [sum]);
  return (
    <div className="space-y-5 print:space-y-3">
      <Panel>
        <div className="flex flex-wrap items-end gap-4">
          <Range from={from} to={to} onChange={(a, b) => { setRange([a, b]); setPage(0); }} />
          <div className="space-y-1"><Label htmlFor="r-mda" className="text-xs">MDA</Label>
            <Select value={mda || "all"} onValueChange={(v) => reset(setMda)(v === "all" ? "" : v)}><SelectTrigger id="r-mda" className="w-64"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="all">All MDAs</SelectItem>{(mdas ?? []).map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-1"><Label htmlFor="r-method" className="text-xs">Method</Label>
            <Select value={method || "all"} onValueChange={(v) => reset(setMethod)(v === "all" ? "" : v)}><SelectTrigger id="r-method" className="w-44"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="all">All methods</SelectItem>{Object.entries(METHOD_LABEL).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select></div>
          <div className="ml-auto flex gap-2 print:hidden">
            <Button variant="outline" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print / PDF</Button>
            <Button disabled={busy} onClick={() => void download()}><Download className="h-4 w-4" /> {busy ? "Preparing…" : "Download CSV"}</Button>
          </div>
        </div>
      </Panel>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Collected" value={formatKobo(sum?.totalKobo ?? 0)} icon={Banknote} />
        <StatCard label="Payments" value={(sum?.count ?? 0).toLocaleString()} icon={Receipt} />
        <StatCard label="Payers" value={(sum?.payers ?? 0).toLocaleString()} hint="Distinct taxpayers and guests" icon={Users} />
        <StatCard label="Average payment" value={sum?.count ? formatKobo(Math.round(sum.totalKobo / sum.count)) : "—"} icon={Banknote} />
      </div>
      {sum && sum.count > 0 && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Panel title="By MDA">{<Donut data={sum.byMda} />}</Panel>
          <Panel title="By payment method"><Donut data={sum.byMethod.map((m) => ({ ...m, label: METHOD_LABEL[m.label] ?? m.label }))} /></Panel>
          <Panel title="Collected per day" className="lg:col-span-2"><Trend data={trend} height={220} /></Panel>
        </div>
      )}
      <Panel title="Collections by MDA" actions={<Button size="sm" variant="outline" className="print:hidden" onClick={downloadSummary} disabled={!sum?.byMda.length}><Download className="h-3.5 w-3.5" /> Summary CSV</Button>}>
        {!sum || sum.byMda.length === 0 ? <EmptyState title="No collections in this period" /> : (
          <DataTable head={["MDA", "Payments", "Collected", "Share"]}>
            {sum.byMda.map((m) => <tr key={m.label}><td className="font-medium">{m.label}</td><td>{m.count}</td><td className="font-medium">{formatKobo(m.kobo)}</td><td>{sum.totalKobo ? `${Math.round((m.kobo / sum.totalKobo) * 100)}%` : "—"}</td></tr>)}
          </DataTable>
        )}
      </Panel>
      <Panel title="By revenue head and sub-head">
        {!sum || sum.byHead.length === 0 ? <EmptyState title="Nothing to show" /> : (
          <DataTable head={["MDA › head › sub-head", "Payments", "Collected"]}>
            {sum.byHead.map((m) => <tr key={m.label}><td>{m.label}</td><td>{m.count}</td><td className="font-medium">{formatKobo(m.kobo)}</td></tr>)}
          </DataTable>
        )}
      </Panel>
      <Panel title="Payments" actions={<div className="relative w-64 print:hidden"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden /><Input aria-label="Search payments" className="pl-9" placeholder="Payer, TIN, receipt or item" value={search} onChange={(e) => reset(setSearch)(e.target.value)} maxLength={60} /></div>}>
        {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : !list || list.rows.length === 0 ? <EmptyState title="No payments match" /> : (
          <>
            <DataTable head={["Paid", "Receipt", "Payer", "MDA › item", "Method", "Amount"]}>
              {list.rows.map((r) => (
                <tr key={r.id}><td className="whitespace-nowrap text-xs">{dateTime(r.paid_at)}</td><td className="font-mono text-xs">{r.receipt_no ?? "—"}</td>
                  <td><span className="font-medium">{r.payer}</span><span className="block font-mono text-[11px] text-muted-foreground">{r.tin}</span></td>
                  <td className="max-w-[18rem]"><span className="block text-xs text-muted-foreground">{r.mda}</span>{r.item}</td><td><StatusBadge status={METHOD_LABEL[r.method] ?? r.method} /></td><td className="font-medium">{formatKobo(r.amount_kobo)}</td></tr>
              ))}
            </DataTable>
            <Pager page={page} total={list.total} onPage={setPage} />
          </>
        )}
      </Panel>
    </div>
  );
}

function Monthly() {
  const { data: months, isLoading } = useMonthlyReport();
  const [picked, setPicked] = useState<string | null>(null);
  const sel = picked ?? months?.find((m) => m.collected_kobo > 0)?.month ?? months?.[0]?.month ?? null;
  const range = useMemo<[string, string] | null>(() => {
    if (!sel) return null;
    const d = new Date(`${sel.slice(0, 7)}-01T12:00:00`);
    return [iso(new Date(d.getFullYear(), d.getMonth(), 1)), iso(new Date(d.getFullYear(), d.getMonth() + 1, 0))];
  }, [sel]);
  const chart = [...(months ?? [])].reverse().slice(-12).map((m) => ({ label: new Date(`${m.month.slice(0, 7)}-01T12:00:00`).toLocaleDateString("en-GB", { month: "short", year: "2-digit" }), naira: m.collected_kobo / 100 }));

  const downloadAll = () => months && saveCsv("monthly_collections.csv", ["Month", "Collected (NGN)", "Payments", "Payers", "Average payment (NGN)", "Invoiced (NGN)", "Invoices raised"],
    months.map((m) => [m.month.slice(0, 7), naira(m.collected_kobo), m.payments_count, m.payers, naira(m.average_kobo), naira(m.invoiced_kobo), m.invoices_count]));

  if (isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (!months || months.length === 0) return <EmptyState title="No monthly data yet" desc="Each month with collections or invoices appears here." />;
  return (
    <div className="space-y-5">
      <Panel title="Collections by month" desc="Last 12 months" actions={<Button size="sm" variant="outline" onClick={downloadAll}><Download className="h-3.5 w-3.5" /> All months CSV</Button>}>
        <Columns data={chart} />
      </Panel>
      <Panel title="Every month">
        <DataTable head={["Month", "Collected", "Payments", "Payers", "Average", "Invoiced", ""]}>
          {months.map((m) => (
            <tr key={m.month} className={sel === m.month ? "bg-accent/50" : ""}><td className="font-medium">{monthName(m.month)}</td><td className="font-medium">{formatKobo(m.collected_kobo)}</td><td>{m.payments_count}</td><td>{m.payers}</td>
              <td>{m.payments_count ? formatKobo(m.average_kobo) : "—"}</td><td>{formatKobo(m.invoiced_kobo)} <span className="text-xs text-muted-foreground">({m.invoices_count})</span></td>
              <td className="text-right"><Button size="sm" variant={sel === m.month ? "default" : "outline"} onClick={() => setPicked(m.month)}>Open report</Button></td></tr>
          ))}
        </DataTable>
      </Panel>
      {sel && range && <MonthDetail key={sel} title={monthName(sel)} range={range} />}
    </div>
  );
}

function MonthDetail({ title, range }: { title: string; range: [string, string] }) {
  const f: ReportFilter = { from: range[0], to: range[1], mda: "", method: "", search: "" };
  const { data: sum } = useCollectionSummary(f);
  const [busy, setBusy] = useState(false);
  const trend = (sum?.byDay ?? []).map((d) => ({ label: d.day.slice(8), naira: d.kobo / 100 }));
  const download = async () => {
    setBusy(true);
    try {
      const rows = await fetchAllCollectionRows(f);
      saveCsv(`collections_${range[0].slice(0, 7)}.csv`, ["Date paid", "Receipt no.", "Payment reference", "Payer", "TIN", "MDA", "Item", "Method", "Amount (NGN)"],
        rows.map((r) => [r.paid_at.slice(0, 10), r.receipt_no, r.reference, r.payer, r.tin, r.mda, r.item, METHOD_LABEL[r.method] ?? r.method, naira(r.amount_kobo)]));
    } catch { toast.error("The download failed. Please try again."); } finally { setBusy(false); }
  };
  return (
    <Panel title={`${title} report`} desc={`${range[0]} to ${range[1]}`} actions={<div className="flex gap-2 print:hidden"><Button size="sm" variant="outline" onClick={() => window.print()}><Printer className="h-3.5 w-3.5" /> Print / PDF</Button><Button size="sm" disabled={busy} onClick={() => void download()}><Download className="h-3.5 w-3.5" /> {busy ? "Preparing…" : "Payments CSV"}</Button></div>}>
      {!sum || sum.count === 0 ? <EmptyState title="No payments this month" /> : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label="Collected" value={formatKobo(sum.totalKobo)} icon={Banknote} /><StatCard label="Payments" value={String(sum.count)} icon={Receipt} /><StatCard label="Payers" value={String(sum.payers)} icon={Users} />
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <div><h3 className="mb-2 text-sm font-semibold">By MDA</h3><Ranking data={sum.byMda.map((m) => ({ label: m.label, naira: m.kobo / 100 }))} /></div>
            <div><h3 className="mb-2 text-sm font-semibold">By method</h3><Donut data={sum.byMethod.map((m) => ({ ...m, label: METHOD_LABEL[m.label] ?? m.label }))} /></div>
          </div>
          <div><h3 className="mb-2 text-sm font-semibold">Day by day</h3><Columns data={trend} height={200} /></div>
        </div>
      )}
    </Panel>
  );
}

function Performance() {
  const [[from, to], setRange] = useState<[string, string]>(() => { const t = new Date(); return [iso(new Date(t.getFullYear(), t.getMonth() - 11, 1)), iso(t)]; });
  const [search, setSearch] = useState(""), [page, setPage] = useState(0), [busy, setBusy] = useState(false);
  const q = useDebounced(search.trim(), 300);
  const { data, isLoading } = usePerformance(from, to, q, page);
  const download = async () => {
    setBusy(true);
    try {
      const rows = await fetchAllPerformance(from, to, q);
      saveCsv(`taxpayer_performance_${from}_to_${to}.csv`, ["Taxpayer", "TIN", "Type", "LGA", "Invoiced (NGN)", "Paid (NGN)", "Outstanding (NGN)", "Invoices", "Paid invoices", "Last payment", "Paid %"],
        rows.map((r) => [r.name, r.tin, r.taxpayer_type, r.lga, naira(r.invoiced_kobo), naira(r.paid_kobo), naira(r.outstanding_kobo), r.invoices_count, r.paid_count, r.last_payment?.slice(0, 10) ?? "", r.rate_pct]));
    } catch { toast.error("The download failed. Please try again."); } finally { setBusy(false); }
  };
  return (
    <Panel title="Taxpayer performance" desc="Registered taxpayers: what was billed in the period against what has been paid."
      actions={<Button size="sm" disabled={busy} onClick={() => void download()}><Download className="h-3.5 w-3.5" /> {busy ? "Preparing…" : "Download CSV"}</Button>}>
      <div className="mb-4 flex flex-wrap items-end gap-4">
        <Range from={from} to={to} onChange={(a, b) => { setRange([a, b]); setPage(0); }} />
        <div className="relative ml-auto w-64"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden /><Input aria-label="Search taxpayers" className="pl-9" placeholder="Name or TIN" value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} maxLength={60} /></div>
      </div>
      {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : !data || data.rows.length === 0 ? <EmptyState title="No taxpayer activity in this period" /> : (
        <>
          <DataTable head={["Taxpayer", "Billed", "Paid", "Outstanding", "Paid %", "Last payment"]}>
            {data.rows.map((r) => (
              <tr key={r.taxpayer_id}><td><span className="font-medium">{r.name}</span><span className="block font-mono text-[11px] text-muted-foreground">{r.tin} · {r.lga}</span></td>
                <td>{formatKobo(r.invoiced_kobo)}</td><td className="font-medium">{formatKobo(r.paid_kobo)}</td><td className={r.outstanding_kobo > 0 ? "text-destructive" : ""}>{formatKobo(r.outstanding_kobo)}</td>
                <td><div className="flex items-center gap-2"><div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary" style={{ width: `${r.rate_pct}%` }} /></div><span className="num text-xs">{r.rate_pct}%</span></div></td>
                <td className="text-xs">{r.last_payment ? dateTime(r.last_payment) : "—"}</td></tr>
            ))}
          </DataTable>
          <Pager page={page} total={data.total} onPage={setPage} />
        </>
      )}
    </Panel>
  );
}
