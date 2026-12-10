import { CheckCircle2, Download, FileText, Gauge, ShieldAlert, Timer, Users, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PageHeader, Panel, StatCard } from "@/components/shared";
import { savePdf } from "@/lib/download";
import { complianceChecks, complianceScore, dpoAction, dpoMessage, useMetrics } from "@/features/dpo";

/** Real-mode compliance report with CSV and PDF export (aggregates only, no personal data) [FR-DPO-08]. */
export function RealReport() {
  const { data: m } = useMetrics();
  const exportAs = async (format: "csv" | "pdf") => {
    const r = await dpoAction<{ filename: string; csv?: string; pdfBase64?: string }>("report", { format });
    if (!r.ok) return void toast.error(dpoMessage(r.error));
    if (r.pdfBase64) return savePdf(r.filename, r.pdfBase64);
    const url = URL.createObjectURL(new Blob([r.csv ?? ""], { type: "text/csv" }));
    const a = document.createElement("a"); a.href = url; a.download = r.filename; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  if (!m) return <PageHeader title="Compliance report" desc="Loading…" />;
  const onTime = m.dsr.closed ? Math.round((m.dsr.closedOnTime / m.dsr.closed) * 1000) / 10 : 100;
  const mfa = m.staff.total ? Math.round((m.staff.withMfa / m.staff.total) * 100) : 0;
  return (
    <>
      <PageHeader title="Compliance report" desc={`Generated ${m.generatedAt.slice(0, 16).replace("T", " ")} UTC from live data`}
        actions={<div className="flex gap-2"><Button variant="outline" onClick={() => void exportAs("csv")}><Download className="h-4 w-4" /> CSV</Button><Button onClick={() => void exportAs("pdf")}><FileText className="h-4 w-4" /> PDF</Button></div>} />
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Compliance score" value={`${complianceScore(m)} / 100`} icon={Gauge} />
        <StatCard label="Requests handled" value={String(m.dsr.closed)} hint={`${onTime}% on time`} icon={Timer} tone="gold" />
        <StatCard label="Breaches this year" value={String(m.breaches.thisYear)} hint={m.breaches.notifiedLate ? `${m.breaches.notifiedLate} notified late` : "None notified late"} icon={ShieldAlert} tone="navy" />
        <StatCard label="Staff with MFA" value={`${mfa}%`} icon={Users} />
      </div>
      <Panel title="Control checklist" className="mt-5">
        <ul className="grid gap-3 sm:grid-cols-2">
          {complianceChecks(m).map((c) => <li key={c.label} className="flex items-center gap-3 rounded-lg border p-3 text-sm">{c.ok ? <CheckCircle2 className="h-5 w-5 text-success" /> : <XCircle className="h-5 w-5 text-destructive" />}{c.label}</li>)}
        </ul>
      </Panel>
    </>
  );
}
