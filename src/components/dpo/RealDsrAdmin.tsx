import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, EmptyState, PageHeader, Panel, StatusBadge } from "@/components/shared";
import { dpoAction, dsrHandle, useDsrAdmin } from "@/features/dpo";
import { FieldError, SlaBar } from "./common";
import { cap, outcome, STATUS_LABEL, useDpoRefresh } from "./helpers";

type Row = NonNullable<ReturnType<typeof useDsrAdmin>["data"]>[number];
type Mode = "complete" | "reject" | "extend";
const FIX = ["phone", "email", "address", "dob"] as const;

/** Real-mode DSR management: SLA countdown, one documented extension, decisions that apply the right [FR-DPO-02, UC-08]. */
export function RealDsrAdmin() {
  const { data: rows } = useDsrAdmin();
  const refresh = useDpoRefresh();
  const [sel, setSel] = useState<{ row: Row; mode: Mode } | null>(null);
  const [note, setNote] = useState("");
  const [fix, setFix] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const open = (row: Row, mode: Mode) => { setSel({ row, mode }); setNote(""); setFix({}); setErrors({}); };
  const review = async (row: Row) => { if (outcome(await dsrHandle({ action: "review", requestId: row.id }), `${row.reference} in review`)) refresh(); };
  const submit = async () => {
    if (!sel) return;
    setBusy(true);
    const { row, mode } = sel;
    const corrections = Object.fromEntries(Object.entries(fix).filter(([, v]) => v.trim()));
    const r = mode === "extend"
      ? await dpoAction("dsr-extend", { requestId: row.id, reason: note })
      : await dsrHandle({ action: mode, requestId: row.id, note, ...(row.request_type === "rectification" && mode === "complete" ? { corrections } : {}) });
    setBusy(false);
    if (outcome(r, mode === "extend" ? "Deadline extended once" : mode === "reject" ? "Request rejected" : "Request completed", setErrors)) { setSel(null); refresh(); }
  };

  return (
    <>
      <PageHeader title="Data subject requests" desc="Statutory response window: 30 days from receipt, extendable once with a documented reason." />
      <Panel>
        {!rows || rows.length === 0 ? <EmptyState title="No requests" /> : (
          <DataTable head={["ID", "Data subject", "Right", "Received", "SLA", "Status", ""]}>
            {rows.map((r) => {
              const done = r.status === "completed" || r.status === "rejected";
              return (
                <tr key={r.id}><td className="font-mono text-xs">{r.reference}</td><td>{r.taxpayers?.display_name}</td><td>{cap(r.request_type)}</td><td>{r.submitted_at.slice(0, 10)}</td>
                  <td><SlaBar due={r.extended_until ?? r.due_at} done={done} />{r.extended_until && !done && <p className="mt-1 text-[10px] text-muted-foreground">Extended</p>}</td>
                  <td><StatusBadge status={STATUS_LABEL[r.status] ?? r.status} /></td>
                  <td className="whitespace-nowrap text-right">{!done && <>
                    {r.status === "pending" && <Button size="sm" variant="ghost" onClick={() => void review(r)}>Review</Button>}
                    {!r.extended_until && <Button size="sm" variant="ghost" onClick={() => open(r, "extend")}>Extend</Button>}
                    <Button size="sm" variant="ghost" onClick={() => open(r, "reject")}>Reject</Button>
                    <Button size="sm" variant="outline" onClick={() => open(r, "complete")}>Complete</Button></>}</td></tr>
              );
            })}
          </DataTable>
        )}
      </Panel>
      <Dialog open={!!sel} onOpenChange={() => setSel(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{sel && `${sel.mode === "extend" ? "Extend" : sel.mode === "reject" ? "Reject" : "Complete"} ${sel.row.reference}`}</DialogTitle>
            <DialogDescription>{sel && `${cap(sel.row.request_type)} · ${sel.row.taxpayers?.display_name}. ${sel.row.request_type === "erasure" && sel.mode === "complete" ? "Tax records are kept for 6 years: completing restricts the account and removes optional data instead of deleting it." : ""}`}</DialogDescription></DialogHeader>
          <div className="space-y-4">
            {sel?.row.details && <div className="rounded-lg bg-muted p-3 text-sm"><p className="mb-1 text-xs text-muted-foreground">Request details</p><p className="whitespace-pre-wrap">{sel.row.details}</p></div>}
            {sel?.mode === "complete" && sel.row.request_type === "rectification" && (
              <div className="grid gap-3 sm:grid-cols-2">{FIX.map((f) => <div key={f} className="space-y-1.5"><Label htmlFor={`fix-${f}`}>Corrected {f === "dob" ? "date of birth (YYYY-MM-DD)" : f}</Label><Input id={`fix-${f}`} value={fix[f] ?? ""} onChange={(e) => setFix((p) => ({ ...p, [f]: e.target.value }))} /><FieldError msg={errors[f]} /></div>)}<FieldError msg={errors["corrections"]} /></div>
            )}
            <div className="space-y-1.5"><Label htmlFor="dsr-note">{sel?.mode === "extend" ? "Reason for the extension (told to the data subject)" : "Response to the data subject"}</Label><Textarea id="dsr-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} /><FieldError msg={errors["note"] ?? errors["reason"]} /></div>
          </div>
          <DialogFooter><Button disabled={busy} variant={sel?.mode === "reject" ? "destructive" : "default"} onClick={() => void submit()}>{sel?.mode === "extend" ? "Extend by 30 days" : sel?.mode === "reject" ? "Reject request" : "Complete request"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
