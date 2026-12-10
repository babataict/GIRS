import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, EmptyState, PageHeader, Panel, StatusBadge } from "@/components/shared";
import { dpoAction, useRetentionCandidates, useRetentionRules } from "@/features/dpo";
import { cap, outcome, STATUS_LABEL, useDpoRefresh } from "./helpers";

/** Real-mode retention: editable rules, and a daily job's flags that only the DPO can approve and run [FR-DPO-05, PR-16]. */
export function RealRetention() {
  const { data: rules } = useRetentionRules();
  const { data: cands } = useRetentionCandidates();
  const refresh = useDpoRefresh();
  const [edits, setEdits] = useState<Record<string, { months: string; action: string }>>({});
  const [picked, setPicked] = useState<string[]>([]);
  const flagged = (cands ?? []).filter((c) => c.status === "flagged");
  const approved = (cands ?? []).filter((c) => c.status === "approved");

  const saveRule = async (id: string) => {
    const e = edits[id];
    if (!e) return;
    if (outcome(await dpoAction("retention-rule-save", { id, months: Number(e.months), ruleAction: e.action }), "Retention rule saved")) { setEdits((p) => { const n = { ...p }; delete n[id]; return n; }); refresh(); }
  };
  const decide = async (approve: boolean) => {
    if (outcome(await dpoAction("retention-decide", { ids: picked, approve }), approve ? "Approved for action" : "Rejected")) { setPicked([]); refresh(); }
  };
  const act = async (action: "retention-flag" | "retention-run") => {
    const r = await dpoAction<{ flagged?: number; processed?: number }>(action);
    if (outcome(r, action === "retention-flag" ? `Flagged ${r.ok ? r.flagged ?? 0 : 0} new item(s)` : `Processed ${r.ok ? r.processed ?? 0 : 0} item(s)`)) refresh();
  };

  return (
    <>
      <PageHeader title="Data retention schedule" desc="A daily job flags records past their retention period. Nothing is deleted or anonymised until the DPO approves." />
      <Panel title="Rules">
        <DataTable head={["Data category", "Retention (months)", "Basis", "Action", ""]}>
          {(rules ?? []).map((r) => {
            const e = edits[r.id];
            return (
              <tr key={r.id}><td className="font-medium">{r.data_category}</td>
                <td>{e ? <Input className="h-8 w-24" type="number" min={1} value={e.months} onChange={(x) => setEdits((p) => ({ ...p, [r.id]: { ...e, months: x.target.value } }))} /> : r.retention_months}</td>
                <td className="text-muted-foreground">{r.legal_basis}</td>
                <td>{e ? <Select value={e.action} onValueChange={(v) => setEdits((p) => ({ ...p, [r.id]: { ...e, action: v } }))}><SelectTrigger className="h-8 w-32"><SelectValue>{cap(e.action)}</SelectValue></SelectTrigger><SelectContent>{["purge", "anonymise", "archive"].map((a) => <SelectItem key={a} value={a}>{cap(a)}</SelectItem>)}</SelectContent></Select> : cap(r.action)}</td>
                <td className="text-right">{e ? <Button size="sm" onClick={() => void saveRule(r.id)}>Save</Button> : <Button size="sm" variant="ghost" onClick={() => setEdits((p) => ({ ...p, [r.id]: { months: String(r.retention_months), action: r.action } }))}>Edit</Button>}</td></tr>
            );
          })}
        </DataTable>
      </Panel>
      <Panel title="Flagged for action" className="mt-5" actions={<div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => void act("retention-flag")}>Check now</Button><Button size="sm" disabled={approved.length === 0} onClick={() => void act("retention-run")}>Run approved ({approved.length})</Button></div>}>
        {!cands || cands.length === 0 ? <EmptyState title="Nothing is past its retention period" /> : (
          <>
            <DataTable head={["", "Category", "Action", "Flagged", "Status"]}>
              {cands.map((c) => <tr key={c.id}><td>{c.status === "flagged" && <Checkbox aria-label="Select" checked={picked.includes(c.id)} onCheckedChange={(v) => setPicked((p) => (v ? [...p, c.id] : p.filter((x) => x !== c.id)))} />}</td><td>{c.category}</td><td>{cap(c.action)}</td><td>{c.flagged_at.slice(0, 10)}</td><td><StatusBadge status={STATUS_LABEL[c.status] ?? c.status} /></td></tr>)}
            </DataTable>
            {flagged.length > 0 && <div className="mt-4 flex gap-2"><Button size="sm" variant="outline" onClick={() => setPicked(flagged.map((c) => c.id))}>Select all flagged</Button><Button size="sm" disabled={picked.length === 0} onClick={() => void decide(true)}>Approve ({picked.length})</Button><Button size="sm" variant="ghost" disabled={picked.length === 0} onClick={() => void decide(false)}>Reject</Button></div>}
          </>
        )}
      </Panel>
    </>
  );
}
