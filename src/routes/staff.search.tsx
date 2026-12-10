import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Eye, Lock, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, EmptyState, EncryptedBadge, PageHeader, Panel } from "@/components/shared";
import { useTaxpayers, type TaxpayerSummary } from "@/features/taxpayer";
import { pageMeta } from "@/lib/meta";
import { isDemoMode } from "@/lib/supabase";
import { RealSearch } from "@/components/staff/RealSearch";

export const Route = createFileRoute("/staff/search")({ head: pageMeta("Taxpayer search", "Search taxpayer records."), component: () => (isDemoMode ? <TaxSearch /> : <RealSearch />) });

const FULL: Record<string, { nin: string; phone: string; address: string }> = {
  "GM-2024-0083-4471": { nin: "2381-904-4821", phone: "08031245612", address: "No. 14 Bauchi Road, Gombe" },
};
const PURPOSES = ["Assessment review", "Audit / investigation", "Taxpayer support request", "Refund processing", "Legal / court order"];

function TaxSearch() {
  const { data: taxpayers } = useTaxpayers();
  const [q, setQ] = useState("");
  const [target, setTarget] = useState<TaxpayerSummary | null>(null);
  const [purpose, setPurpose] = useState("");
  const [revealed, setRevealed] = useState<string | null>(null);
  const res = taxpayers.filter((t) => (t.name + t.tin + t.lga).toLowerCase().includes(q.toLowerCase()));
  const full = revealed ? FULL[revealed] ?? { nin: "1234-567-" + revealed.slice(-4), phone: "0803" + revealed.slice(-7).replace(/-/g, ""), address: "On file" } : null;

  return (
    <>
      <PageHeader title="Taxpayer search" desc="Results show masked data. Revealing full details requires a lawful purpose and is logged." actions={<EncryptedBadge />} />
      <Panel>
        <div className="relative mb-4"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Search taxpayers" className="pl-9" placeholder="Search by name, TIN or LGA" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {res.length === 0 ? <EmptyState title="No taxpayers found" desc="Try a different name or TIN." /> : (
          <DataTable head={["TIN", "Name", "Type", "NIN / RC", "Phone", "LGA", ""]}>
            {res.map((t) => (
              <tr key={t.tin}><td className="font-mono text-xs">{t.tin}</td><td className="font-medium">{t.name}</td><td>{t.type}</td><td className="font-mono">{t.nin}</td><td className="font-mono">{t.phone}</td><td>{t.lga}</td>
                <td className="text-right"><Button size="sm" variant="outline" onClick={() => { setTarget(t); setPurpose(""); }}><Eye className="h-3.5 w-3.5" /> Full view</Button></td></tr>
            ))}
          </DataTable>
        )}
      </Panel>
      {full && revealed && (
        <Panel title={`Full record — ${revealed}`} className="mt-5" actions={<Button size="sm" variant="ghost" onClick={() => setRevealed(null)}><Lock className="h-3.5 w-3.5" /> Re-mask</Button>}>
          <dl className="grid gap-4 sm:grid-cols-3 text-sm">{Object.entries(full).map(([k, v]) => <div key={k}><dt className="text-xs uppercase text-muted-foreground">{k}</dt><dd className="font-mono">{v}</dd></div>)}</dl>
          <p className="mt-4 text-xs text-muted-foreground">Access logged · Purpose: {purpose} · Visible to the taxpayer in their Privacy Center.</p>
        </Panel>
      )}
      <Dialog open={!!target} onOpenChange={() => setTarget(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>State purpose of access</DialogTitle><DialogDescription>NDPA 2023 requires a lawful, specific purpose. This access will be recorded in the audit log and shown to {target?.name}.</DialogDescription></DialogHeader>
          <div className="space-y-1.5"><Label htmlFor="purpose">Purpose of access</Label>
            <Select value={purpose} onValueChange={setPurpose}><SelectTrigger id="purpose"><SelectValue placeholder="Select a purpose" /></SelectTrigger><SelectContent>{PURPOSES.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent></Select>
          </div>
          <DialogFooter><Button disabled={!purpose} onClick={() => { setRevealed(target!.tin); setTarget(null); toast.success("Access granted and logged", { description: purpose }); }}>Reveal full details</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
