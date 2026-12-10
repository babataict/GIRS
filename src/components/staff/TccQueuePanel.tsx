import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, EmptyState, Panel } from "@/components/shared";
import { clearanceMessage, decideTcc, useTccQueue } from "@/features/clearance";

type Item = NonNullable<ReturnType<typeof useTccQueue>["data"]>[number];

/** Officer decision on tax clearance requests. Your name is recorded; eligibility is re-checked on approval [FR-TCC-02, Rule 8]. */
export function TccQueuePanel() {
  const qc = useQueryClient();
  const { data: rows } = useTccQueue();
  const [sel, setSel] = useState<Item | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const decide = async (approve: boolean) => {
    if (!sel) return;
    setBusy(true);
    const r = await decideTcc(sel.id, approve, reason.trim());
    setBusy(false);
    if (!r.ok) return void setError(r.error === "validation" ? "Give a reason for refusing" : clearanceMessage(r.error));
    toast[approve ? "success" : "error"](approve ? "Certificate issued" : "Request refused");
    setSel(null); setReason(""); setError("");
    void qc.invalidateQueries({ queryKey: ["casework", "tcc"] });
  };

  return (
    <>
      <Panel title="Clearance requests" desc="Tax Clearance Certificate requests waiting for a decision." className="mt-5">
        {!rows || rows.length === 0 ? <EmptyState title="No requests waiting" /> : (
          <DataTable head={["Request", "Taxpayer", "Years", "Purpose", "Requested", ""]}>
            {rows.map((t) => (
              <tr key={t.id}><td className="font-mono text-xs">{t.reference}</td><td className="font-medium">{t.taxpayers?.display_name}</td><td>{t.years_covered}</td><td>{t.purpose}</td><td>{t.requested_at.slice(0, 10)}</td>
                <td className="text-right"><Button size="sm" onClick={() => { setSel(t); setReason(""); setError(""); }}>Decide</Button></td></tr>
            ))}
          </DataTable>
        )}
      </Panel>
      <Dialog open={!!sel} onOpenChange={() => setSel(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Clearance request {sel?.reference}</DialogTitle><DialogDescription>{sel?.taxpayers?.display_name} · {sel?.years_covered} · {sel?.purpose}. Approving issues a signed certificate and records you as the approver.</DialogDescription></DialogHeader>
          <div className="space-y-1.5"><Label htmlFor="tcc-reason">Reason (required to refuse)</Label><Textarea id="tcc-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />{error && <p role="alert" className="text-xs text-destructive">{error}</p>}</div>
          <DialogFooter className="gap-2"><Button variant="outline" disabled={busy} onClick={() => void decide(false)}>Refuse</Button><Button disabled={busy} onClick={() => void decide(true)}>Approve and issue</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
