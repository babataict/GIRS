import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, EmptyState, PageHeader, Panel, StatusBadge } from "@/components/shared";
import { formatKobo } from "@/lib/format";
import { caseAction, caseMessage, statusLabel, useMyAssessments } from "@/features/casework";

const TAX_NAME: Record<string, string> = { paye: "PAYE", da: "Direct Assessment", wht: "Withholding Tax", dl: "Development Levy", bpl: "Business Premises Levy" };
const WINDOW_MS = 30 * 86_400_000;

/** Real-mode taxpayer assessments with the objection form [FR-ASMT-05, UC-09]. */
export function RealAssessments() {
  const { data: rows, isLoading } = useMyAssessments();
  const qc = useQueryClient();
  const [f, setF] = useState("All");
  const [target, setTarget] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const list = (rows ?? []).filter((a) => f === "All" || statusLabel(a.status) === f);

  const submit = async () => {
    if (!target) return;
    setBusy(true);
    const r = await caseAction({ action: "object", assessmentId: target, reason: reason.trim() });
    setBusy(false);
    if (!r.ok) { setError(r.error === "validation" ? "Explain your objection (at least 10 characters)" : caseMessage(r.error)); return; }
    toast.success("Objection received", { description: r.objection?.reference });
    setTarget(null); setReason(""); setError("");
    void qc.invalidateQueries({ queryKey: ["casework"] });
  };

  return (
    <>
      <PageHeader title="Assessments" desc="Notices of assessment issued to you." />
      <Panel>
        <Tabs value={f} onValueChange={setF} className="mb-4"><TabsList className="flex-wrap">{["All", "Pending", "Assessed", "Disputed", "Settled"].map((s) => <TabsTrigger key={s} value={s}>{s}</TabsTrigger>)}</TabsList></Tabs>
        {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : list.length === 0 ? <EmptyState title="No assessments" desc="Nothing matches this filter." /> : (
          <DataTable head={["ID", "Tax type", "Period", "Amount", "Due", "Status", ""]}>
            {list.map((a) => (
              <tr key={a.id}><td className="font-mono text-xs">{a.reference}</td><td>{TAX_NAME[a.tax_type_id] ?? a.tax_type_id}</td><td>{a.period_label}</td><td className="font-medium">{formatKobo(a.amount_kobo)}</td><td>{a.due_date}</td><td><StatusBadge status={statusLabel(a.status)} /></td>
                <td className="text-right">{a.status === "assessed" && a.issued_at && Date.now() <= Date.parse(a.issued_at) + WINDOW_MS && <Button size="sm" variant="outline" onClick={() => { setTarget(a.id); setReason(""); setError(""); }}>Object</Button>}</td></tr>
            ))}
          </DataTable>
        )}
      </Panel>
      <Dialog open={!!target} onOpenChange={() => setTarget(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Object to this assessment</DialogTitle><DialogDescription>You have 30 days from the date of issue. An officer will review your objection and you will be notified of the decision. Do not include ID numbers in your message.</DialogDescription></DialogHeader>
          <div className="space-y-1.5"><Label htmlFor="obj-reason">Why do you disagree?</Label><Textarea id="obj-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={2000} rows={5} />{error && <p role="alert" className="text-xs text-destructive">{error}</p>}</div>
          <DialogFooter><Button disabled={busy} onClick={() => void submit()}>{busy ? "Sending…" : "Submit objection"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
