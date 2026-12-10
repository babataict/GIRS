import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, PageHeader, Panel, StatusBadge } from "@/components/shared";
import { dpoAction, useProcessors, useRopaReal } from "@/features/dpo";
import { FieldError } from "./common";
import { outcome, useDpoRefresh } from "./helpers";

type Kind = "ropa" | "processor";
const ROPA_FIELDS: [string, string][] = [["activity", "Activity"], ["purpose", "Purpose"], ["lawfulBasis", "Lawful basis"], ["dataCategories", "Data categories"], ["recipients", "Recipients"], ["transferNote", "Cross-border transfer"]];
const PROC_FIELDS: [string, string][] = [["name", "Name"], ["service", "Service"], ["dataCategories", "Data categories"], ["location", "Location"], ["transferMechanism", "Transfer mechanism"], ["notes", "Notes"]];
const KEY_FOR: Record<string, string> = { lawfulBasis: "lawful_basis", dataCategories: "data_categories", transferNote: "transfer_note", transferMechanism: "transfer_mechanism" };

/** Real-mode ROPA (with the Supabase cross-border transfer record) and processor list [FR-DPO-04, PR-06, PR-17, PR-18]. */
export function RealRopa() {
  const { data: ropa } = useRopaReal();
  const { data: processors } = useProcessors();
  const refresh = useDpoRefresh();
  const [edit, setEdit] = useState<{ kind: Kind; id: string | null } | null>(null);
  const [f, setF] = useState<Record<string, string>>({});
  const [dpa, setDpa] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const open = (kind: Kind, row?: Record<string, unknown>) => {
    const fields = kind === "ropa" ? ROPA_FIELDS : PROC_FIELDS;
    setF(Object.fromEntries(fields.map(([k]) => [k, String(row?.[KEY_FOR[k] ?? k] ?? "")])));
    setDpa(Boolean(row?.["dpa_signed"]));
    setErrors({});
    setEdit({ kind, id: (row?.["id"] as string | undefined) ?? null });
  };
  const save = async () => {
    if (!edit) return;
    const r = await dpoAction(edit.kind === "ropa" ? "ropa-save" : "processor-save", { id: edit.id, ...f, ...(edit.kind === "processor" ? { dpaSigned: dpa } : {}) });
    const mapped = (fields: Record<string, string>) => setErrors(Object.fromEntries(Object.entries(fields).map(([k, v]) => [Object.keys(KEY_FOR).find((x) => KEY_FOR[x] === k) ?? k, v])));
    if (outcome(r, "Saved", mapped)) { setEdit(null); refresh(); }
  };

  return (
    <>
      <PageHeader title="Record of processing activities" desc="Controller: Gombe State Internal Revenue Service" actions={<Button onClick={() => open("ropa")}><Plus className="h-4 w-4" /> Add activity</Button>} />
      <Panel>
        <DataTable head={["Activity", "Purpose", "Lawful basis", "Data categories", "Recipients", "Cross-border", ""]}>
          {(ropa ?? []).map((r) => <tr key={r.id}><td className="font-medium">{r.activity}</td><td>{r.purpose}</td><td>{r.lawful_basis}</td><td className="text-muted-foreground">{r.data_categories}</td><td>{r.recipients}</td><td>{r.transfer_note}</td><td className="text-right"><Button size="sm" variant="ghost" onClick={() => open("ropa", r)}>Edit</Button></td></tr>)}
        </DataTable>
      </Panel>
      <Panel title="Processors" desc="Third parties processing personal data for GIRS." className="mt-5" actions={<Button size="sm" variant="outline" onClick={() => open("processor")}><Plus className="h-3.5 w-3.5" /> Add processor</Button>}>
        <DataTable head={["Processor", "Service", "Data", "Location", "Transfer", "Agreement", ""]}>
          {(processors ?? []).map((p) => <tr key={p.id}><td className="font-medium">{p.name}</td><td>{p.service}</td><td className="text-muted-foreground">{p.data_categories}</td><td>{p.location}</td><td>{p.transfer_mechanism}</td><td><StatusBadge status={p.dpa_signed ? "Completed" : "Pending"} /></td><td className="text-right"><Button size="sm" variant="ghost" onClick={() => open("processor", p)}>Edit</Button></td></tr>)}
        </DataTable>
      </Panel>
      <Dialog open={!!edit} onOpenChange={() => setEdit(null)}>
        <DialogContent className="max-h-[90vh] overflow-auto">
          <DialogHeader><DialogTitle>{edit?.kind === "ropa" ? "Processing activity" : "Processor"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            {(edit?.kind === "ropa" ? ROPA_FIELDS : PROC_FIELDS).map(([k, label]) => <div key={k} className="space-y-1.5"><Label htmlFor={`f-${k}`}>{label}</Label><Input id={`f-${k}`} value={f[k] ?? ""} onChange={(e) => setF((p) => ({ ...p, [k]: e.target.value }))} /><FieldError msg={errors[k]} /></div>)}
            {edit?.kind === "processor" && <label className="flex items-center gap-3 text-sm"><Switch checked={dpa} onCheckedChange={setDpa} /> Data processing agreement signed</label>}
          </div>
          <DialogFooter><Button onClick={() => void save()}>Save</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
