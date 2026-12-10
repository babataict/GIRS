import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, EmptyState, PageHeader, Panel, StatusBadge } from "@/components/shared";
import { formatKobo } from "@/lib/format";
import { nairaToKobo } from "../../../supabase/functions/_shared/filing.ts";
import { caseAction, caseMessage, statusLabel, useAdminApprovals, useAdminObjections } from "@/features/casework";

type Item = NonNullable<ReturnType<typeof useAdminApprovals>["data"]>[number];
type Objection = NonNullable<ReturnType<typeof useAdminObjections>["data"]>[number];
const TAX_NAME: Record<string, string> = { paye: "PAYE", da: "Direct Assessment", wht: "Withholding Tax", dl: "Development Levy", bpl: "Business Premises Levy" };
const OFFICER = (r: string) => (r === "tax_officer" ? "Tax officer" : "Staff");

/**
 * Administrator decisions: approve or reject large assessments, and settle objections (including changing the amount).
 * The queues carry no taxpayer identity: the admin decides from the figures and the officer's notes.
 */
export function RealApprovals() {
  const qc = useQueryClient();
  const { data: rows, isLoading } = useAdminApprovals();
  const { data: objections } = useAdminObjections();
  const [target, setTarget] = useState<{ item: Item; approve: boolean } | null>(null);
  const [obj, setObj] = useState<Objection | null>(null);
  const [note, setNote] = useState("");
  const [revised, setRevised] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = () => void qc.invalidateQueries({ queryKey: ["casework"] });

  const decide = async () => {
    if (!target) return;
    setBusy(true);
    const r = await caseAction({ action: "decide", assessmentId: target.item.id, approve: target.approve, note: note.trim() });
    setBusy(false);
    if (!r.ok) { setError(r.error === "validation" ? "Give a reason for rejecting" : caseMessage(r.error)); return; }
    toast[target.approve ? "success" : "error"](`${target.item.reference} ${target.approve ? "approved" : "rejected"}`);
    setTarget(null); refresh();
  };
  const resolve = async (outcome: "maintain" | "revise") => {
    if (!obj) return;
    const kobo = outcome === "revise" ? nairaToKobo(revised) : null;
    if (outcome === "revise" && (kobo === null || revised.trim() === "")) { setError("Enter the revised amount"); return; }
    setBusy(true);
    const r = await caseAction({ action: "resolve", objectionId: obj.id, outcome, newAmountKobo: kobo, note: note.trim() });
    setBusy(false);
    if (!r.ok) { setError(r.error === "validation" ? "Record the reason for this decision" : caseMessage(r.error)); return; }
    toast.success(outcome === "revise" ? "Assessment revised" : "Assessment maintained");
    setObj(null); refresh();
  };

  return (
    <>
      <PageHeader eyebrow="System administration" title="Approvals queue" desc="Assessments at or above the approval threshold, and objections sent for a decision. You see amounts and notes, never a taxpayer's identity." />
      <Panel title="Assessments waiting for approval">
        {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : !rows || rows.length === 0 ? <EmptyState title="Nothing waiting" /> : (
          <DataTable head={["Reference", "Tax", "Period", "Declared", "Estimate", "Proposed", "Raised by", "Officer's remarks", ""]}>
            {rows.map((r) => (
              <tr key={r.id}><td className="font-mono text-xs">{r.reference}</td><td className="font-medium">{TAX_NAME[r.tax_type_id] ?? r.tax_type_id}</td><td>{r.period_label}</td>
                <td>{r.declared_kobo == null ? "—" : formatKobo(r.declared_kobo)}</td><td>{r.estimated_kobo == null ? "—" : <>{formatKobo(r.estimated_kobo)}{r.estimate_is_template && <span className="ml-1 text-[10px] text-muted-foreground">template</span>}</>}</td>
                <td className="font-semibold">{formatKobo(r.amount_kobo)}</td><td>{OFFICER(r.raised_by)}</td><td className="max-w-[16rem] truncate text-muted-foreground" title={r.remarks ?? ""}>{r.remarks ?? "—"}</td>
                <td className="whitespace-nowrap text-right">
                  <Button size="icon" variant="ghost" aria-label="Reject" onClick={() => { setTarget({ item: r, approve: false }); setNote(""); setError(""); }}><X className="h-4 w-4 text-destructive" /></Button>
                  <Button size="icon" variant="ghost" aria-label="Approve" onClick={() => { setTarget({ item: r, approve: true }); setNote(""); setError(""); }}><Check className="h-4 w-4 text-success" /></Button></td></tr>
            ))}
          </DataTable>
        )}
      </Panel>

      <Panel title="Objections" desc="Escalated by officers first. Maintain the assessment or change its amount." className="mt-5">
        {!objections || objections.length === 0 ? <EmptyState title="No open objections" /> : (
          <DataTable head={["Objection", "Assessment", "Tax", "Period", "Amount", "Status", ""]}>
            {objections.map((o) => (
              <tr key={o.id}><td className="font-mono text-xs">{o.reference}</td><td className="font-mono text-xs">{o.assessment_reference}</td><td>{TAX_NAME[o.tax_type_id] ?? o.tax_type_id}</td><td>{o.period_label}</td><td>{formatKobo(o.previous_amount_kobo ?? 0)}</td>
                <td><StatusBadge status={statusLabel(o.status)} /></td>
                <td className="text-right"><Button size="sm" onClick={() => { setObj(o); setNote(""); setRevised(""); setError(""); }}>Decide</Button></td></tr>
            ))}
          </DataTable>
        )}
      </Panel>

      <Dialog open={!!target} onOpenChange={() => setTarget(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{target?.approve ? "Approve" : "Reject"} {target?.item.reference}</DialogTitle><DialogDescription>{target && `${TAX_NAME[target.item.tax_type_id] ?? target.item.tax_type_id} · ${target.item.period_label} · ${formatKobo(target.item.amount_kobo)}`}. You are recorded as the {target?.approve ? "approver" : "decider"}.</DialogDescription></DialogHeader>
          <div className="space-y-1.5"><Label htmlFor="d-note">{target?.approve ? "Note (optional)" : "Reason"}</Label><Textarea id="d-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />{error && <p role="alert" className="text-xs text-destructive">{error}</p>}</div>
          <DialogFooter><Button disabled={busy} variant={target?.approve ? "default" : "destructive"} onClick={() => void decide()}>{target?.approve ? "Approve assessment" : "Reject assessment"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!obj} onOpenChange={() => setObj(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Objection {obj?.reference}</DialogTitle><DialogDescription>Assessment {obj?.assessment_reference} · {obj && formatKobo(obj.previous_amount_kobo ?? 0)}</DialogDescription></DialogHeader>
          <div className="space-y-4">
            <div className="rounded-md bg-muted p-3 text-sm"><p className="mb-1 text-xs text-muted-foreground">Taxpayer's reason</p><p className="whitespace-pre-wrap">{obj?.reason}</p></div>
            {obj?.escalation_note && <div className="rounded-md bg-muted p-3 text-sm"><p className="mb-1 text-xs text-muted-foreground">Officer's note</p><p className="whitespace-pre-wrap">{obj.escalation_note}</p></div>}
            <div className="space-y-1.5"><Label htmlFor="o-note">Decision note</Label><Textarea id="o-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} /></div>
            <div className="space-y-1.5"><Label htmlFor="o-amt">Revised amount (₦), only to revise</Label><Input id="o-amt" inputMode="decimal" value={revised} onChange={(e) => setRevised(e.target.value)} />{error && <p role="alert" className="text-xs text-destructive">{error}</p>}</div>
          </div>
          <DialogFooter className="gap-2"><Button variant="outline" disabled={busy} onClick={() => void resolve("maintain")}>Maintain assessment</Button><Button disabled={busy} onClick={() => void resolve("revise")}>Revise amount</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
