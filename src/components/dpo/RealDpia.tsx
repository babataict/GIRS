import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, EmptyState, PageHeader, Panel, StatusBadge } from "@/components/shared";
import { dpoAction, useDpiasReal } from "@/features/dpo";
import { FieldError } from "./common";
import { outcome, STATUS_LABEL, useDpoRefresh } from "./helpers";

type Row = NonNullable<ReturnType<typeof useDpiasReal>["data"]>[number];
const EMPTY = { project: "", owner: "", risk: "medium", residualRisk: "", status: "draft", necessity: "", mitigations: "" };

function Pick({ id, label, value, options, onChange }: { id: string; label: string; value: string; options: string[]; onChange: (v: string) => void }) {
  return <div className="space-y-1.5"><Label htmlFor={id}>{label}</Label><Select value={value} onValueChange={onChange}><SelectTrigger id={id}><SelectValue placeholder="Choose">{value ? STATUS_LABEL[value] ?? value : undefined}</SelectValue></SelectTrigger><SelectContent>{options.map((o) => <SelectItem key={o} value={o}>{STATUS_LABEL[o] ?? o}</SelectItem>)}</SelectContent></Select></div>;
}

/** Real-mode DPIA register [FR-DPO-04, PR-05]. Approving needs a recorded residual risk. */
export function RealDpia() {
  const { data: rows } = useDpiasReal();
  const refresh = useDpoRefresh();
  const [edit, setEdit] = useState<{ id: string | null } | null>(null);
  const [f, setF] = useState(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const openNew = () => { setEdit({ id: null }); setF(EMPTY); setErrors({}); };
  const openRow = (d: Row) => { setEdit({ id: d.id }); setErrors({}); setF({ project: d.project, owner: d.owner_unit, risk: d.risk, residualRisk: d.residual_risk ?? "", status: d.status, necessity: d.necessity ?? "", mitigations: d.mitigations ?? "" }); };
  const save = async () => {
    if (!edit) return;
    const r = await dpoAction("dpia-save", { id: edit.id, project: f.project, owner: f.owner, risk: f.risk, residualRisk: f.residualRisk || null, status: f.status, necessity: f.necessity, mitigations: f.mitigations });
    if (outcome(r, "DPIA saved", setErrors)) { setEdit(null); refresh(); }
  };
  return (
    <>
      <PageHeader title="DPIA register" desc="Required for processing likely to result in high risk to data subjects." actions={<Button onClick={openNew}><Plus className="h-4 w-4" /> New DPIA</Button>} />
      <Panel>
        {!rows || rows.length === 0 ? <EmptyState title="No DPIAs yet" /> : (
          <DataTable head={["ID", "Project / processing", "Owner", "Initial risk", "Residual risk", "Assessed", "Status", ""]}>
            {rows.map((d) => <tr key={d.id}><td className="font-mono text-xs">{d.reference}</td><td className="font-medium">{d.project}</td><td>{d.owner_unit}</td><td><StatusBadge status={STATUS_LABEL[d.risk] ?? d.risk} /></td><td>{d.residual_risk ? <StatusBadge status={STATUS_LABEL[d.residual_risk] ?? d.residual_risk} /> : "—"}</td><td>{d.assessed_on ?? "—"}</td><td><StatusBadge status={STATUS_LABEL[d.status] ?? d.status} /></td><td className="text-right"><Button size="sm" variant="outline" onClick={() => openRow(d)}>Edit</Button></td></tr>)}
          </DataTable>
        )}
      </Panel>
      <Dialog open={!!edit} onOpenChange={() => setEdit(null)}>
        <DialogContent className="max-h-[90vh] overflow-auto">
          <DialogHeader><DialogTitle>{edit?.id ? "Edit DPIA" : "New DPIA"}</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5"><Label htmlFor="pj">Project / processing activity</Label><Input id="pj" value={f.project} onChange={(e) => setF({ ...f, project: e.target.value })} /><FieldError msg={errors["project"]} /></div>
            <div className="space-y-1.5"><Label htmlFor="ow">Owner</Label><Input id="ow" value={f.owner} onChange={(e) => setF({ ...f, owner: e.target.value })} /><FieldError msg={errors["owner"]} /></div>
            <div className="grid grid-cols-3 gap-3">
              <Pick id="rk" label="Initial risk" value={f.risk} options={["low", "medium", "high"]} onChange={(v) => setF({ ...f, risk: v })} />
              <Pick id="rr" label="Residual risk" value={f.residualRisk} options={["low", "medium", "high"]} onChange={(v) => setF({ ...f, residualRisk: v })} />
              <Pick id="st" label="Status" value={f.status} options={["draft", "in_review", "approved"]} onChange={(v) => setF({ ...f, status: v })} />
            </div>
            <FieldError msg={errors["residualRisk"]} />
            <div className="space-y-1.5"><Label htmlFor="nec">Necessity & proportionality</Label><Textarea id="nec" value={f.necessity} onChange={(e) => setF({ ...f, necessity: e.target.value })} /></div>
            <div className="space-y-1.5"><Label htmlFor="mit">Risks & mitigations</Label><Textarea id="mit" value={f.mitigations} onChange={(e) => setF({ ...f, mitigations: e.target.value })} /></div>
          </div>
          <DialogFooter><Button onClick={() => void save()}>Save</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
