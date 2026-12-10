import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Award, Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, Logo, PageHeader, Panel, StatusBadge } from "@/components/shared";
import { formatNaira } from "@/lib/format";
import { useTaxpayerProfile } from "@/features/taxpayer";
import { pageMeta } from "@/lib/meta";
import { isDemoMode } from "@/lib/supabase";
import { RealClearance } from "@/components/RealClearance";

export const Route = createFileRoute("/portal/clearance")({ head: pageMeta("Tax Clearance Certificate", "Request and view your TCC."), component: () => (isDemoMode ? <Clearance /> : <RealClearance />) });

function Clearance() {
  const { data: taxpayer } = useTaxpayerProfile();
  const [reqs, setReqs] = useState([
    { id: "TCC-2026-0331", years: "2023–2025", date: "10 Jan 2026", status: "Issued" },
    { id: "TCC-2025-0912", years: "2022–2024", date: "08 Feb 2025", status: "Issued" },
  ]);
  return (
    <>
      <PageHeader title="Tax Clearance Certificate" desc="A TCC confirms you have settled taxes for the last three years." />
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Request a new TCC">
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setReqs([{ id: "TCC-2026-0488", years: "2024–2026", date: "28 Oct 2026", status: "Pending" }, ...reqs]); toast.success("TCC request submitted"); }}>
            <div className="space-y-1.5"><Label htmlFor="purp">Purpose</Label><Select><SelectTrigger id="purp"><SelectValue placeholder="Select purpose" /></SelectTrigger><SelectContent>{["Government contract", "Visa application", "Land / C of O", "Loan application", "Other"].map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent></Select></div>
            <div className="rounded-lg bg-accent p-3 text-sm text-accent-foreground">You are eligible: all assessments for 2023–2025 are settled.</div>
            <Button type="submit">Submit request</Button>
          </form>
          <div className="mt-6"><DataTable head={["Ref", "Years", "Date", "Status"]}>{reqs.map((r) => <tr key={r.id}><td className="font-mono text-xs">{r.id}</td><td>{r.years}</td><td>{r.date}</td><td><StatusBadge status={r.status} /></td></tr>)}</DataTable></div>
        </Panel>
        <div className="card-soft relative overflow-hidden border-2 border-gold/50 p-8">
          <div className="flex items-center justify-between"><Logo /><Award className="h-10 w-10 text-gold" /></div>
          <p className="mt-6 text-center text-xs uppercase tracking-[0.25em] text-muted-foreground">Gombe State Internal Revenue Service</p>
          <h2 className="mt-2 text-center text-2xl font-display">Tax Clearance Certificate</h2>
          <p className="mt-1 text-center font-mono text-sm text-primary">TCC-2026-0331</p>
          <p className="mt-6 text-center text-sm">This is to certify that</p>
          <p className="text-center text-lg font-semibold">{taxpayer.name}</p>
          <p className="text-center text-sm text-muted-foreground">TIN {taxpayer.tin}</p>
          <div className="mt-6 grid grid-cols-3 gap-2 text-center text-xs">
            {[["2023", 465000], ["2024", 480000], ["2025", 540000]].map(([y, a]) => <div key={y} className="rounded-lg bg-muted p-2"><p className="text-muted-foreground">{y}</p><p className="font-semibold">{formatNaira(a as number)}</p></div>)}
          </div>
          <p className="mt-6 text-center text-xs text-muted-foreground">Valid until 31 Dec 2026</p>
          <Button variant="outline" className="mt-5 w-full" onClick={() => toast.success("Certificate downloaded (demo)")}><Download className="h-4 w-4" /> Download</Button>
        </div>
      </div>
    </>
  );
}
