import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, PageHeader, Panel, StatusBadge } from "@/components/shared";
import { formatNaira } from "@/lib/format";
import { useReturnsQueue, type ReturnRecord } from "@/features/returns";
import { pageMeta } from "@/lib/meta";
import { isDemoMode } from "@/lib/supabase";
import { RealReview } from "@/components/staff/RealReview";

export const Route = createFileRoute("/staff/review")({ head: pageMeta("Review returns", "Review submitted returns and issue assessments."), component: () => (isDemoMode ? <Review /> : <RealReview />) });

function Review() {
  const { data: returnsQueue } = useReturnsQueue();
  const [rows, setRows] = useState(returnsQueue);
  const [sel, setSel] = useState<ReturnRecord | null>(null);
  const tax = sel ? Math.round(sel.declared * 0.15) : 0;
  return (
    <>
      <PageHeader title="Review returns" desc="Verify submitted returns and issue assessments." />
      <Panel>
        <DataTable head={["Return", "Taxpayer", "Tax type", "Period", "Declared", "Submitted", "Status", ""]}>
          {rows.map((r) => (
            <tr key={r.id}><td className="font-mono text-xs">{r.id}</td><td className="font-medium">{r.taxpayer}</td><td>{r.type}</td><td>{r.year}</td><td>{formatNaira(r.declared)}</td><td>{r.submitted}</td><td><StatusBadge status={r.status} /></td>
              <td className="text-right">{r.status !== "Approved" && r.status !== "Issued" && <Button size="sm" onClick={() => setSel(r)}>Review</Button>}</td></tr>
          ))}
        </DataTable>
      </Panel>
      <Dialog open={!!sel} onOpenChange={() => setSel(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Issue assessment — {sel?.id}</DialogTitle><DialogDescription>{sel?.taxpayer} · {sel?.type} · {sel?.year}</DialogDescription></DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-sm"><div className="rounded-lg bg-muted p-3"><p className="text-xs text-muted-foreground">Declared</p><p className="font-semibold">{formatNaira(sel?.declared ?? 0)}</p></div><div className="rounded-lg bg-accent p-3"><p className="text-xs text-muted-foreground">Computed tax (est.)</p><p className="font-semibold text-primary">{formatNaira(tax)}</p></div></div>
            <div className="space-y-1.5"><Label htmlFor="amt">Assessed amount (₦)</Label><Input id="amt" defaultValue={tax} /></div>
            <div className="space-y-1.5"><Label htmlFor="rm">Remarks</Label><Textarea id="rm" /></div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => { setRows(rows.map((r) => r.id === sel!.id ? { ...r, status: "Rejected" } : r)); setSel(null); toast.error("Return returned to taxpayer for correction"); }}>Query return</Button>
            <Button onClick={() => { setRows(rows.map((r) => r.id === sel!.id ? { ...r, status: "Issued" } : r)); setSel(null); toast.success("Assessment issued", { description: "Sent to an administrator for approval" }); }}>Issue assessment</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
