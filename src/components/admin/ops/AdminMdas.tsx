import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Landmark, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, EmptyState, PageHeader, Panel, StatusBadge } from "@/components/shared";
import { formatKobo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { nairaToKobo } from "../../../../supabase/functions/_shared/filing.ts";
import { adminRevenue, opsMessage, useMdaTree, type Head, type Mda, type Subhead } from "@/features/admin-ops";

type Table = "mdas" | "revenue_heads" | "revenue_subheads";
type Editing =
  | { kind: "mda"; item: Mda | null }
  | { kind: "head"; mdaId: string; item: Head | null }
  | { kind: "subhead"; headId: string; item: Subhead | null };

const amountText = (s: Subhead) =>
  s.amount_type === "fixed" ? `Fixed ${formatKobo(s.fixed_amount_kobo ?? 0)}`
    : s.min_amount_kobo == null && s.max_amount_kobo == null ? "Variable (entered on each invoice)"
      : `Variable, ${s.min_amount_kobo != null ? formatKobo(s.min_amount_kobo) : "any"} to ${s.max_amount_kobo != null ? formatKobo(s.max_amount_kobo) : "any"}`;

/** MDAs (ministries, departments, agencies), their revenue heads and sub-heads, each with a fixed or variable amount. */
export function AdminMdas() {
  const qc = useQueryClient();
  const { data: tree, isLoading } = useMdaTree();
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const mda = tree?.find((m) => m.id === selected) ?? tree?.[0] ?? null;
  useEffect(() => { if (!selected && tree?.[0]) setSelected(tree[0].id); }, [tree, selected]);
  const refresh = () => void qc.invalidateQueries({ queryKey: ["admin-ops", "catalogue"] });

  const toggle = async (table: Table, id: string, active: boolean) => {
    const r = await adminRevenue("set-active", { table, id, active });
    if (!r.ok) return void toast.error(opsMessage(r.error));
    toast.success(active ? "Enabled" : "Disabled: no new invoices can use it"); refresh();
  };

  const [toDelete, setToDelete] = useState<{ table: Table; id: string; name: string; what: string } | null>(null);
  const remove = async () => {
    if (!toDelete) return;
    const r = await adminRevenue("delete", { table: toDelete.table, id: toDelete.id });
    setToDelete(null);
    if (!r.ok) return void toast.error(opsMessage(r.error));
    toast.success("Deleted"); refresh();
  };

  return (
    <>
      <PageHeader eyebrow="System administration" title="Manage MDAs" desc="Each MDA has revenue heads, and each head has the sub-heads (taxes, fees and levies) that taxpayers are invoiced for. A sub-head has a fixed amount or a variable one entered on the invoice."
        actions={<Button onClick={() => setEditing({ kind: "mda", item: null })}><Plus className="h-4 w-4" /> Add MDA</Button>} />
      {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : !tree || tree.length === 0 ? <EmptyState title="No MDAs yet" desc="Add the first MDA, then its revenue heads and sub-heads." /> : (
        <div className="grid gap-5 lg:grid-cols-[18rem_1fr]">
          <Panel title="MDAs">
            <ul className="-my-1 space-y-1">
              {tree.map((m) => (
                <li key={m.id}><button type="button" onClick={() => setSelected(m.id)} aria-current={mda?.id === m.id} className={cn("flex w-full items-start gap-2 rounded-[3px] border px-3 py-2 text-left text-sm hover:bg-muted", mda?.id === m.id && "border-primary bg-accent")}>
                  <Landmark className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{m.name}</span><span className="block font-mono text-[11px] text-muted-foreground">{m.code} · {m.heads.length} head{m.heads.length === 1 ? "" : "s"}</span></span>
                  {!m.active && <StatusBadge status="Closed" />}</button></li>
              ))}
            </ul>
          </Panel>

          {mda && (
            <div className="space-y-5">
              <Panel title={mda.name} desc={`Code ${mda.code}`} actions={<div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setEditing({ kind: "mda", item: mda })}>Edit</Button>
                <Button size="sm" variant="ghost" onClick={() => void toggle("mdas", mda.id, !mda.active)}>{mda.active ? "Disable" : "Enable"}</Button>
                <Button size="sm" variant="ghost" aria-label={`Delete ${mda.name}`} onClick={() => setToDelete({ table: "mdas", id: mda.id, name: mda.name, what: "MDA, with all its revenue heads and sub-heads" })}><Trash2 className="h-3.5 w-3.5" /> Delete</Button>
                <Button size="sm" onClick={() => setEditing({ kind: "head", mdaId: mda.id, item: null })}><Plus className="h-3.5 w-3.5" /> Add revenue head</Button></div>}>
                {!mda.active && <p role="status" className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">This MDA is disabled: none of its items can be invoiced.</p>}
                {mda.heads.length === 0 && mda.active && <p className="text-sm text-muted-foreground">No revenue heads yet. Add one to start.</p>}
              </Panel>
              {mda.heads.map((h) => (
                <Panel key={h.id} title={`${h.name}`} desc={`Revenue head ${h.code}`} actions={<div className="flex gap-2">
                  {!h.active && <StatusBadge status="Closed" />}
                  <Button size="sm" variant="outline" onClick={() => setEditing({ kind: "head", mdaId: mda.id, item: h })}>Edit</Button>
                  <Button size="sm" variant="ghost" onClick={() => void toggle("revenue_heads", h.id, !h.active)}>{h.active ? "Disable" : "Enable"}</Button>
                  <Button size="sm" variant="ghost" aria-label={`Delete ${h.name}`} onClick={() => setToDelete({ table: "revenue_heads", id: h.id, name: h.name, what: "revenue head, with all its sub-heads" })}><Trash2 className="h-3.5 w-3.5" /> Delete</Button>
                  <Button size="sm" onClick={() => setEditing({ kind: "subhead", headId: h.id, item: null })}><Plus className="h-3.5 w-3.5" /> Add sub-head</Button></div>}>
                  {h.subheads.length === 0 ? <p className="text-sm text-muted-foreground">No sub-heads yet.</p> : (
                    <DataTable head={["Code", "Sub-head", "Amount", "Status", ""]}>
                      {h.subheads.map((s) => (
                        <tr key={s.id}><td className="font-mono text-xs">{s.code}</td><td className="font-medium">{s.name}</td><td>{amountText(s)}</td><td><StatusBadge status={s.active ? "Active" : "Closed"} /></td>
                          <td className="whitespace-nowrap text-right"><Button size="sm" variant="ghost" onClick={() => setEditing({ kind: "subhead", headId: h.id, item: s })}>Edit</Button>
                            <Button size="sm" variant="ghost" onClick={() => void toggle("revenue_subheads", s.id, !s.active)}>{s.active ? "Disable" : "Enable"}</Button>
                            <Button size="sm" variant="ghost" aria-label={`Delete ${s.name}`} onClick={() => setToDelete({ table: "revenue_subheads", id: s.id, name: s.name, what: "sub-head" })}><Trash2 className="h-3.5 w-3.5" /></Button></td></tr>
                      ))}
                    </DataTable>
                  )}
                </Panel>
              ))}
            </div>
          )}
        </div>
      )}
      <AlertDialog open={!!toDelete} onOpenChange={(o) => { if (!o) setToDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {toDelete?.name}?</AlertDialogTitle>
            <AlertDialogDescription>This removes the {toDelete?.what}. Existing invoices and payments keep their records. It cannot be undone; to stop new invoices only, use Disable instead.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => void remove()}>Delete</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <EditDialog editing={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh(); }} />
    </>
  );
}

function EditDialog({ editing, onClose, onSaved }: { editing: Editing | null; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ code: "", name: "", amountType: "fixed", fixed: "", min: "", max: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const item = editing?.item ?? null;

  useEffect(() => {
    if (!editing) return;
    setErrors({});
    const s = editing.kind === "subhead" ? (editing.item as Subhead | null) : null;
    setF({
      code: item?.code ?? "", name: item?.name ?? "", amountType: s?.amount_type ?? "fixed",
      fixed: s?.fixed_amount_kobo != null ? String(s.fixed_amount_kobo / 100) : "", min: s?.min_amount_kobo != null ? String(s.min_amount_kobo / 100) : "", max: s?.max_amount_kobo != null ? String(s.max_amount_kobo / 100) : "",
    });
  }, [editing, item]);

  const save = async () => {
    if (!editing) return;
    const base = { ...(item ? { id: item.id } : {}), code: f.code, name: f.name };
    let action = "mda-save"; let payload: Record<string, unknown> = base;
    if (editing.kind === "head") { action = "head-save"; payload = { ...base, mdaId: editing.mdaId }; }
    if (editing.kind === "subhead") {
      const fixed = nairaToKobo(f.fixed), min = nairaToKobo(f.min), max = nairaToKobo(f.max);
      const e: Record<string, string> = {};
      if (f.amountType === "fixed" && (!f.fixed.trim() || fixed === null)) e["fixedKobo"] = "Enter the fixed amount";
      if (f.amountType === "variable" && min === null) e["minKobo"] = "Enter a valid minimum";
      if (f.amountType === "variable" && max === null) e["maxKobo"] = "Enter a valid maximum";
      if (Object.keys(e).length) return void setErrors(e);
      action = "subhead-save";
      payload = { ...base, headId: editing.headId, amountType: f.amountType,
        ...(f.amountType === "fixed" ? { fixedKobo: fixed } : { minKobo: f.min.trim() ? min : null, maxKobo: f.max.trim() ? max : null }) };
    }
    setBusy(true); setErrors({});
    const r = await adminRevenue(action, payload);
    setBusy(false);
    if (!r.ok) {
      if (r.error === "validation" && r["fields"]) return void setErrors(r["fields"] as Record<string, string>);
      return void toast.error(opsMessage(r.error));
    }
    toast.success("Saved"); onSaved();
  };
  const err = (k: string) => (errors[k] ? <p role="alert" className="text-xs text-destructive">{errors[k]}</p> : null);
  const noun = editing?.kind === "mda" ? "MDA" : editing?.kind === "head" ? "revenue head" : "sub-head";

  return (
    <Dialog open={!!editing} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{item ? "Edit" : "Add"} {noun}</DialogTitle><DialogDescription>{editing?.kind === "subhead" ? "A fixed sub-head always bills the same amount. A variable one is entered on each invoice, within the range you set." : "The code is a short identifier (2 to 12 letters or digits) that appears on reports."}</DialogDescription></DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
            <div className="space-y-1.5"><Label htmlFor="e-code">Code</Label><Input id="e-code" value={f.code} maxLength={12} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} />{err("code")}</div>
            <div className="space-y-1.5"><Label htmlFor="e-name">Name</Label><Input id="e-name" value={f.name} maxLength={150} onChange={(e) => setF({ ...f, name: e.target.value })} />{err("name")}</div>
          </div>
          {editing?.kind === "subhead" && (
            <>
              <div className="space-y-1.5"><Label htmlFor="e-type">Amount type</Label>
                <Select value={f.amountType} onValueChange={(v) => setF({ ...f, amountType: v })}><SelectTrigger id="e-type"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="fixed">Fixed amount</SelectItem><SelectItem value="variable">Variable amount</SelectItem></SelectContent></Select>{err("amountType")}</div>
              {f.amountType === "fixed"
                ? <div className="space-y-1.5"><Label htmlFor="e-fixed">Amount (₦)</Label><Input id="e-fixed" inputMode="decimal" value={f.fixed} onChange={(e) => setF({ ...f, fixed: e.target.value })} />{err("fixedKobo")}</div>
                : <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5"><Label htmlFor="e-min">Minimum (₦, optional)</Label><Input id="e-min" inputMode="decimal" value={f.min} onChange={(e) => setF({ ...f, min: e.target.value })} />{err("minKobo")}</div>
                    <div className="space-y-1.5"><Label htmlFor="e-max">Maximum (₦, optional)</Label><Input id="e-max" inputMode="decimal" value={f.max} onChange={(e) => setF({ ...f, max: e.target.value })} />{err("maxKobo")}</div>
                  </div>}
            </>
          )}
          {err("mdaId")}{err("headId")}
        </div>
        <DialogFooter><Button disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
