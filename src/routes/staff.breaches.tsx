import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Plus, Timer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, PageHeader, Panel, StatusBadge } from "@/components/shared";
import { useBreaches } from "@/features/dpo";
import { pageMeta } from "@/lib/meta";
import { isDemoMode } from "@/lib/supabase";
import { RealBreaches } from "@/components/dpo/RealBreaches";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/staff/breaches")({ head: pageMeta("Breach management", "Log and track personal data breaches."), component: () => (isDemoMode ? <Breaches /> : <RealBreaches />) });

function Countdown({ detected, status }: { detected: string; status: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (status === "Notified" || status === "Closed") return <span className="text-xs text-muted-foreground">{status === "Notified" ? "NDPC notified" : "Not reportable"}</span>;
  if (now === null) return <span className="text-xs">…</span>;
  const left = new Date(detected).getTime() + 72 * 3600e3 - now;
  if (left <= 0) return <span className="text-xs font-semibold text-destructive">Deadline passed</span>;
  const h = Math.floor(left / 3600e3), m = Math.floor((left % 3600e3) / 60e3), s = Math.floor((left % 60e3) / 1000);
  return <span className={cn("inline-flex items-center gap-1 font-mono text-xs font-semibold", h < 24 ? "text-destructive" : "text-warning-foreground dark:text-warning")}><Timer className="h-3.5 w-3.5" />{String(h).padStart(2, "0")}:{String(m).padStart(2, "0")}:{String(s).padStart(2, "0")}</span>;
}

function Breaches() {
  const { data: initial } = useBreaches();
  const [rows, setRows] = useState(initial);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ title: "", severity: "Medium", records: "0" });
  return (
    <>
      <PageHeader title="Data breach management" desc="NDPA 2023 s.40: notify the NDPC within 72 hours of becoming aware of a breach." actions={<Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Log breach</Button>} />
      <Panel>
        <DataTable head={["ID", "Incident", "Severity", "Records affected", "NDPC deadline (72h)", "Status", ""]}>
          {rows.map((b) => (
            <tr key={b.id}><td className="font-mono text-xs">{b.id}</td><td className="font-medium">{b.title}</td><td><StatusBadge status={b.severity} /></td><td>{b.records.toLocaleString()}</td><td><Countdown detected={b.detected} status={b.status} /></td><td><StatusBadge status={b.status} /></td>
              <td className="text-right">{(b.status === "Investigating" || b.status === "Contained") && <Button size="sm" variant="outline" onClick={() => { setRows(rows.map((x) => x.id === b.id ? { ...x, status: "Notified" } : x)); toast.success("NDPC notification recorded"); }}>Notify NDPC</Button>}</td></tr>
          ))}
        </DataTable>
      </Panel>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Log a data breach</DialogTitle><DialogDescription>The 72-hour clock starts now.</DialogDescription></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5"><Label htmlFor="bt">Incident title</Label><Input id="bt" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5"><Label htmlFor="sev">Severity</Label><Select value={form.severity} onValueChange={(v) => setForm({ ...form, severity: v })}><SelectTrigger id="sev"><SelectValue>{form.severity}</SelectValue></SelectTrigger><SelectContent>{["Low", "Medium", "High", "Critical"].map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent></Select></div>
              <div className="space-y-1.5"><Label htmlFor="rc">Records affected</Label><Input id="rc" type="number" value={form.records} onChange={(e) => setForm({ ...form, records: e.target.value })} /></div>
            </div>
            <div className="space-y-1.5"><Label htmlFor="bd">Description & containment steps</Label><Textarea id="bd" /></div>
          </div>
          <DialogFooter><Button disabled={!form.title} onClick={() => {
            setRows([{ id: `BR-2026-00${rows.length + 1}`, title: form.title, detected: new Date().toISOString(), severity: form.severity, records: Number(form.records), status: "Investigating" }, ...rows]);
            setOpen(false); setForm({ title: "", severity: "Medium", records: "0" }); toast.warning("Breach logged — 72h NDPC countdown started");
          }}>Log breach</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
