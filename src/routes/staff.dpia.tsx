import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, PageHeader, Panel, StatusBadge } from "@/components/shared";
import { useDpias } from "@/features/dpo";
import { pageMeta } from "@/lib/meta";
import { isDemoMode } from "@/lib/supabase";
import { RealDpia } from "@/components/dpo/RealDpia";

export const Route = createFileRoute("/staff/dpia")({ head: pageMeta("DPIA register", "Data Protection Impact Assessments."), component: () => (isDemoMode ? <Dpia /> : <RealDpia />) });

function Dpia() {
  const { data: initial } = useDpias();
  const [rows, setRows] = useState(initial);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ project: "", owner: "", risk: "Medium" });
  return (
    <>
      <PageHeader title="DPIA register" desc="Required for processing likely to result in high risk to data subjects." actions={<Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> New DPIA</Button>} />
      <Panel>
        <DataTable head={["ID", "Project / processing", "Owner", "Residual risk", "Date", "Status"]}>
          {rows.map((d) => <tr key={d.id}><td className="font-mono text-xs">{d.id}</td><td className="font-medium">{d.project}</td><td>{d.owner}</td><td><StatusBadge status={d.risk} /></td><td>{d.date}</td><td><StatusBadge status={d.status} /></td></tr>)}
        </DataTable>
      </Panel>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>New DPIA</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5"><Label htmlFor="pj">Project / processing activity</Label><Input id="pj" value={f.project} onChange={(e) => setF({ ...f, project: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5"><Label htmlFor="ow">Owner</Label><Input id="ow" value={f.owner} onChange={(e) => setF({ ...f, owner: e.target.value })} /></div>
              <div className="space-y-1.5"><Label htmlFor="rk">Initial risk</Label><Select value={f.risk} onValueChange={(v) => setF({ ...f, risk: v })}><SelectTrigger id="rk"><SelectValue>{f.risk}</SelectValue></SelectTrigger><SelectContent>{["Low", "Medium", "High"].map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent></Select></div>
            </div>
            <div className="space-y-1.5"><Label htmlFor="nec">Necessity & proportionality</Label><Textarea id="nec" /></div>
            <div className="space-y-1.5"><Label htmlFor="mit">Risks & mitigations</Label><Textarea id="mit" /></div>
          </div>
          <DialogFooter><Button disabled={!f.project} onClick={() => { setRows([{ id: `DPIA-0${rows.length + 4}`, ...f, owner: f.owner || "—", date: "Oct 2026", status: "Draft" }, ...rows]); setOpen(false); toast.success("DPIA draft created"); }}>Create</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
