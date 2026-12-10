import { useState } from "react";
import { Copy, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, EmptyState, PageHeader, Panel, StatusBadge } from "@/components/shared";
import { dpoAction, useBreachesReal } from "@/features/dpo";
import { FieldError, NdpcCountdown } from "./common";
import { outcome, STATUS_LABEL, useDpoRefresh } from "./helpers";

type Row = NonNullable<ReturnType<typeof useBreachesReal>["data"]>[number];
const EMPTY = { title: "", severity: "medium", records: "0", detectedAt: "", dataCategories: "", description: "", consequences: "", measures: "" };

/** Real-mode breach register: 72-hour NDPC countdown and generated notification drafts [FR-DPO-03, UC-11]. */
export function RealBreaches() {
  const { data: rows } = useBreachesReal();
  const refresh = useDpoRefresh();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [drafts, setDrafts] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((p) => ({ ...p, [k]: e.target.value }));

  const log = async () => {
    setBusy(true);
    const r = await dpoAction("breach-log", {
      title: f.title, severity: f.severity, recordsAffected: Number(f.records), detectedAt: f.detectedAt ? new Date(f.detectedAt).toISOString() : null,
      dataCategories: f.dataCategories, description: f.description, consequences: f.consequences, measures: f.measures,
    });
    setBusy(false);
    if (outcome(r, "Breach logged: the 72-hour NDPC countdown is running", setErrors)) { setOpen(false); setF(EMPTY); refresh(); }
  };
  const status = async (row: Row, s: string) => { if (outcome(await dpoAction("breach-status", { id: row.id, status: s }), s === "notified" ? "NDPC notification recorded" : `Marked ${s}`)) refresh(); };
  const copy = (t: string | null) => { if (t) void navigator.clipboard?.writeText(t).then(() => toast.success("Copied")); };

  return (
    <>
      <PageHeader title="Data breach management" desc="NDPA 2023 s.40: notify the NDPC within 72 hours of becoming aware of a breach." actions={<Button onClick={() => { setOpen(true); setErrors({}); }}><Plus className="h-4 w-4" /> Log breach</Button>} />
      <Panel>
        {!rows || rows.length === 0 ? <EmptyState title="No breaches logged" /> : (
          <DataTable head={["ID", "Incident", "Severity", "Records affected", "NDPC deadline (72h)", "Status", ""]}>
            {rows.map((b) => (
              <tr key={b.id}><td className="font-mono text-xs">{b.reference}</td><td className="font-medium">{b.title}</td><td><StatusBadge status={STATUS_LABEL[b.severity] ?? b.severity} /></td><td>{b.records_affected.toLocaleString()}</td>
                <td><NdpcCountdown detected={b.detected_at} status={b.status} /></td><td><StatusBadge status={STATUS_LABEL[b.status] ?? b.status} /></td>
                <td className="whitespace-nowrap text-right">
                  <Button size="sm" variant="ghost" onClick={() => setDrafts(b)}>Drafts</Button>
                  {b.status === "investigating" && <Button size="sm" variant="ghost" onClick={() => void status(b, "contained")}>Contained</Button>}
                  {(b.status === "investigating" || b.status === "contained") && <Button size="sm" variant="outline" onClick={() => void status(b, "notified")}>Notify NDPC</Button>}
                  {b.status !== "closed" && <Button size="sm" variant="ghost" onClick={() => void status(b, "closed")}>Close</Button>}</td></tr>
            ))}
          </DataTable>
        )}
      </Panel>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-auto">
          <DialogHeader><DialogTitle>Log a data breach</DialogTitle><DialogDescription>The 72-hour clock runs from detection. Notification drafts are generated for you; nothing is sent automatically.</DialogDescription></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5"><Label htmlFor="bt">Incident title</Label><Input id="bt" value={f.title} onChange={set("title")} /><FieldError msg={errors["title"]} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5"><Label htmlFor="sev">Severity</Label><Select value={f.severity} onValueChange={(v) => setF((p) => ({ ...p, severity: v }))}><SelectTrigger id="sev"><SelectValue>{STATUS_LABEL[f.severity]}</SelectValue></SelectTrigger><SelectContent>{["low", "medium", "high", "critical"].map((s) => <SelectItem key={s} value={s}>{STATUS_LABEL[s]}</SelectItem>)}</SelectContent></Select></div>
              <div className="space-y-1.5"><Label htmlFor="rc">Records affected</Label><Input id="rc" type="number" min={0} value={f.records} onChange={set("records")} /><FieldError msg={errors["recordsAffected"]} /></div>
            </div>
            <div className="space-y-1.5"><Label htmlFor="det-at">Detected at (leave empty for now)</Label><Input id="det-at" type="datetime-local" value={f.detectedAt} onChange={set("detectedAt")} /><FieldError msg={errors["detectedAt"]} /></div>
            <div className="space-y-1.5"><Label htmlFor="cat">Categories of personal data</Label><Input id="cat" value={f.dataCategories} onChange={set("dataCategories")} placeholder="e.g. names, phone numbers" /></div>
            <div className="space-y-1.5"><Label htmlFor="bd">Description</Label><Textarea id="bd" value={f.description} onChange={set("description")} /></div>
            <div className="space-y-1.5"><Label htmlFor="bc">Likely consequences</Label><Textarea id="bc" value={f.consequences} onChange={set("consequences")} /></div>
            <div className="space-y-1.5"><Label htmlFor="bm">Containment and measures</Label><Textarea id="bm" value={f.measures} onChange={set("measures")} /></div>
          </div>
          <DialogFooter><Button disabled={busy} onClick={() => void log()}>Log breach</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!drafts} onOpenChange={() => setDrafts(null)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-auto">
          <DialogHeader><DialogTitle>Notification drafts — {drafts?.reference}</DialogTitle><DialogDescription>Review and complete before sending through the NDPC's channel.</DialogDescription></DialogHeader>
          <div className="space-y-4">
            <div><div className="mb-1 flex items-center justify-between"><p className="text-sm font-medium">To the NDPC</p><Button size="sm" variant="ghost" onClick={() => copy(drafts?.ndpc_draft ?? null)}><Copy className="h-3.5 w-3.5" /> Copy</Button></div><Textarea readOnly rows={12} value={drafts?.ndpc_draft ?? ""} className="font-mono text-xs" /></div>
            <div><div className="mb-1 flex items-center justify-between"><p className="text-sm font-medium">To affected taxpayers</p>{drafts?.subject_notice_draft && <Button size="sm" variant="ghost" onClick={() => copy(drafts.subject_notice_draft)}><Copy className="h-3.5 w-3.5" /> Copy</Button>}</div>
              {drafts?.subject_notice_draft ? <Textarea readOnly rows={8} value={drafts.subject_notice_draft} className="font-mono text-xs" /> : <p className="text-sm text-muted-foreground">Not needed for low or medium severity (no likely high risk to data subjects).</p>}</div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
