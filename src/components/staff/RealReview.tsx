import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, EmptyState, PageHeader, Panel, StatusBadge } from "@/components/shared";
import { formatKobo } from "@/lib/format";
import { useAuth } from "@/lib/auth-context";
import { nairaToKobo } from "../../../supabase/functions/_shared/filing.ts";
import { TccQueuePanel } from "@/components/staff/TccQueuePanel";
import { caseAction, caseMessage, reviewState, statusLabel, useApprovalThreshold, useObjectionQueue, useReviewQueue } from "@/features/casework";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

const TAX_NAME: Record<string, string> = { paye: "PAYE", da: "Direct Assessment", wht: "Withholding Tax", dl: "Development Levy", bpl: "Business Premises Levy" };
type Item = NonNullable<ReturnType<typeof useReviewQueue>["data"]>[number];
type Objection = NonNullable<ReturnType<typeof useObjectionQueue>["data"]>[number];

/** Real-mode officer queue: returns in scope, issue / query, and objections sent back for review [FR-STAFF-02, FR-ASMT-01, FR-ASMT-05]. */
export function RealReview() {
  const auth = useAuth();
  const qc = useQueryClient();
  const { data: queue, isLoading } = useReviewQueue();
  const { data: objections } = useObjectionQueue();
  const { data: threshold } = useApprovalThreshold();
  const [sel, setSel] = useState<Item | null>(null);
  const [obj, setObj] = useState<Objection | null>(null);
  const [amount, setAmount] = useState("");
  const [tab, setTab] = useState<"todo" | "done" | "all">("todo");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const refresh = () => void qc.invalidateQueries({ queryKey: ["casework"] });
  const done = (r: Awaited<ReturnType<typeof caseAction>>, ok: string, desc?: string) => {
    setBusy(false);
    if (!r.ok) {
      if (r.error === "validation" && r["fields"]) setErrors(r["fields"] as Record<string, string>);
      else toast.error(caseMessage(r.error));
      return false;
    }
    toast.success(ok, desc ? { description: desc } : undefined);
    refresh();
    return true;
  };

  const openReturn = (r: Item) => { setSel(r); setAmount(r.estimated_kobo != null ? String(r.estimated_kobo / 100) : ""); setText(""); setErrors({}); };
  const openObjection = (o: Objection) => { setObj(o); setText(""); setErrors({}); };

  const claim = async (r: Item) => { setBusy(true); done(await caseAction({ action: "claim", returnId: r.id }), "Return assigned to you"); };

  const issue = async () => {
    if (!sel) return;
    const kobo = nairaToKobo(amount);
    if (kobo === null) { setErrors({ amountKobo: "Enter a valid amount" }); return; }
    setBusy(true);
    const r = await caseAction({ action: "issue", returnId: sel.id, amountKobo: kobo, remarks: text.trim(), dueDate: "" });
    if (done(r, r.ok && r.assessment?.status === "awaiting_approval" ? "Sent to an administrator for approval" : "Assessment issued", r.ok ? r.assessment?.reference : undefined)) setSel(null);
  };
  const query = async () => {
    if (!sel) return;
    setBusy(true);
    if (done(await caseAction({ action: "query", returnId: sel.id, note: text.trim() }), "Return sent back to the taxpayer")) setSel(null);
  };
  const resolve = async (outcome: "maintain" | "escalate") => {
    if (!obj) return;
    setBusy(true);
    if (done(await caseAction({ action: "resolve", objectionId: obj.id, outcome, newAmountKobo: null, note: text.trim() }), outcome === "escalate" ? "Escalated to an administrator" : "Objection decided")) setObj(null);
  };
  const err = (k: string) => (errors[k] ? <p role="alert" className="text-xs text-destructive">{errors[k]}</p> : null);

  const all = (queue ?? []).map((r) => ({ r, st: reviewState(r) }));
  const todo = all.filter((x) => x.st.actionable);
  const done_ = all.filter((x) => !x.st.actionable).reverse(); // most recent first
  const shown = tab === "todo" ? todo : tab === "done" ? done_ : [...todo, ...done_];
  return (
    <>
      <PageHeader title="Review returns" desc="Verify submitted returns and issue assessments." />
      <Panel>
        <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)} className="mb-4">
          <TabsList><TabsTrigger value="todo">To review ({todo.length})</TabsTrigger><TabsTrigger value="done">Processed ({done_.length})</TabsTrigger><TabsTrigger value="all">All</TabsTrigger></TabsList>
        </Tabs>
        {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : shown.length === 0 ? <EmptyState title={tab === "todo" ? "No returns waiting" : "Nothing here yet"} desc={tab === "todo" ? "Submitted returns in your LGAs appear here." : "Returns you have assessed or queried appear here."} /> : (
          <DataTable head={["Return", "Taxpayer", "Tax type", "Period", "Declared", "Submitted", "Status", ""]}>
            {shown.map(({ r, st }) => (
              <tr key={r.id}><td className="font-mono text-xs">{r.ack_number}</td><td className="font-medium">{r.taxpayers?.display_name}</td><td>{TAX_NAME[r.tax_type_id] ?? r.tax_type_id}</td><td>{r.period_label}</td><td>{formatKobo(r.declared_kobo)}</td><td>{r.submitted_at?.slice(0, 10)}</td><td><StatusBadge status={st.label} /></td>
                <td className="whitespace-nowrap text-right">
                  {st.actionable && !r.assigned_officer && <Button size="sm" variant="ghost" disabled={busy} onClick={() => void claim(r)}>Take</Button>}
                  {st.actionable && <Button size="sm" onClick={() => openReturn(r)}>Review</Button>}</td></tr>
            ))}
          </DataTable>
        )}
      </Panel>

      <Panel title="Objections" desc="Taxpayer objections sent back for review." className="mt-5">
        {!objections || objections.length === 0 ? <EmptyState title="No open objections" /> : (
          <DataTable head={["Objection", "Assessment", "Taxpayer", "Amount", "Status", ""]}>
            {objections.map((o) => (
              <tr key={o.id}><td className="font-mono text-xs">{o.reference}</td><td className="font-mono text-xs">{o.assessments?.reference}</td><td className="font-medium">{o.taxpayers?.display_name}</td><td>{formatKobo(o.previous_amount_kobo ?? 0)}</td><td><StatusBadge status={statusLabel(o.status)} /></td>
                <td className="text-right"><Button size="sm" onClick={() => openObjection(o)}>Review</Button></td></tr>
            ))}
          </DataTable>
        )}
      </Panel>

      <TccQueuePanel />

      <Dialog open={!!sel} onOpenChange={() => setSel(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Issue assessment — {sel?.ack_number}</DialogTitle><DialogDescription>{sel?.taxpayers?.display_name} · {sel && (TAX_NAME[sel.tax_type_id] ?? sel.tax_type_id)} · {sel?.period_label}</DialogDescription></DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-sm"><div className="rounded-lg bg-muted p-3"><p className="text-xs text-muted-foreground">Declared</p><p className="font-semibold">{formatKobo(sel?.declared_kobo ?? 0)}</p></div><div className="rounded-lg bg-accent p-3"><p className="text-xs text-muted-foreground">Computed tax{sel?.estimate_is_template ? " (template rate)" : ""}</p><p className="font-semibold text-primary">{sel?.estimated_kobo != null ? formatKobo(sel.estimated_kobo) : "—"}</p></div></div>
            <div className="space-y-1.5"><Label htmlFor="amt">Assessed amount (₦)</Label><Input id="amt" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />{err("amountKobo")}
              {threshold?.value_kobo != null && <p className="text-xs text-muted-foreground">Amounts of {formatKobo(threshold.value_kobo)} or more need an administrator's approval.</p>}</div>
            <div className="space-y-1.5"><Label htmlFor="rm">Remarks (to the taxpayer) / reason for query</Label><Textarea id="rm" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} />{err("note")}</div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" disabled={busy} onClick={() => void query()}>Query return</Button>
            <Button disabled={busy} onClick={() => void issue()}>Issue assessment</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!obj} onOpenChange={() => setObj(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Objection {obj?.reference}</DialogTitle><DialogDescription>{obj?.taxpayers?.display_name} · assessment {obj?.assessments?.reference} · {formatKobo(obj?.previous_amount_kobo ?? 0)}</DialogDescription></DialogHeader>
          <div className="space-y-4">
            <div className="rounded-lg bg-muted p-3 text-sm"><p className="mb-1 text-xs text-muted-foreground">Taxpayer's reason</p><p className="whitespace-pre-wrap">{obj?.reason}</p></div>
            <div className="space-y-1.5"><Label htmlFor="o-note">Decision note</Label><Textarea id="o-note" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} />{err("note")}</div>
          </div>
          <DialogFooter className="gap-2">
            {obj?.status !== "escalated" && <Button variant="outline" disabled={busy} onClick={() => void resolve("escalate")}>Escalate</Button>}
            <Button variant="outline" disabled={busy} onClick={() => void resolve("maintain")}>Maintain assessment</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
