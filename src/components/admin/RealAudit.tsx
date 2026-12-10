import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, EmptyState, PageHeader, Panel } from "@/components/shared";
import { useAuditSearch, verifyAuditChain, type AuditFilters } from "@/features/admin";

const TABLES = ["taxpayers", "returns", "assessments", "objections", "payments", "tccs", "consents", "dsr_requests", "breaches", "dpias", "processors", "processing_activities", "retention_rules", "retention_candidates", "tax_rules", "app_settings", "security_settings", "security_alerts", "profiles", "user_roles", "staff_assignments", "role_change_requests", "documents", "business_agents"];
const ROLES = ["taxpayer", "business_agent", "tax_officer", "dpo", "system_admin"];
type Row = NonNullable<ReturnType<typeof useAuditSearch>["data"]>[number];

/** Real-mode audit viewer: filters, paging and chain verification. Admins see names and TINs redacted [FR-ADM-05, FR-ADM-06]. */
export function RealAudit() {
  const [f, setF] = useState<AuditFilters>({});
  const [pages, setPages] = useState<number[]>([]);
  const { data: rows, isLoading } = useAuditSearch(f);
  const [sel, setSel] = useState<Row | null>(null);
  const [checking, setChecking] = useState(false);
  const set = (k: keyof AuditFilters, v: string) => { setPages([]); setF((p) => ({ ...p, [k]: v === "all" ? undefined : v || undefined, before: undefined })); };

  const verify = async () => {
    setChecking(true);
    const r = await verifyAuditChain();
    setChecking(false);
    if (!r) return void toast.error("The chain could not be checked.");
    if (r.ok) toast.success("Audit chain intact", { description: `${r.checked.toLocaleString()} entries verified` });
    else toast.error("Audit chain broken", { description: `First bad entry: #${r.first_bad_seq}` });
  };
  const next = () => { const last = rows?.at(-1)?.seq; if (last) { setPages((p) => [...p, f.before ?? 0]); setF((p) => ({ ...p, before: last })); } };
  const prev = () => { const p = [...pages]; const b = p.pop(); setPages(p); setF((x) => ({ ...x, before: b ? b : undefined })); };

  return (
    <>
      <PageHeader title="Audit logs" desc="Append-only and hash-chained. Each entry records who changed what, never personal values." actions={<Button variant="outline" disabled={checking} onClick={() => void verify()}><ShieldCheck className="h-4 w-4" /> {checking ? "Verifying…" : "Verify chain"}</Button>} />
      <Panel>
        <div className="mb-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Select value={f.table ?? "all"} onValueChange={(v) => set("table", v)}><SelectTrigger aria-label="Table"><SelectValue placeholder="All tables" /></SelectTrigger><SelectContent><SelectItem value="all">All tables</SelectItem>{TABLES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent></Select>
          <Select value={f.action ?? "all"} onValueChange={(v) => set("action", v)}><SelectTrigger aria-label="Action"><SelectValue placeholder="All actions" /></SelectTrigger><SelectContent><SelectItem value="all">All actions</SelectItem>{["INSERT", "UPDATE", "DELETE"].map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}</SelectContent></Select>
          <Select value={f.actorRole ?? "all"} onValueChange={(v) => set("actorRole", v)}><SelectTrigger aria-label="Actor role"><SelectValue placeholder="All roles" /></SelectTrigger><SelectContent><SelectItem value="all">All roles</SelectItem>{ROLES.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent></Select>
          <Input aria-label="From date" type="date" value={f.from ?? ""} onChange={(e) => set("from", e.target.value)} />
          <Input aria-label="To date" type="date" value={f.to ?? ""} onChange={(e) => set("to", e.target.value)} />
          <Input aria-label="Record id" placeholder="Record id" value={f.record ?? ""} onChange={(e) => set("record", e.target.value.trim())} />
        </div>
        {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : !rows || rows.length === 0 ? <EmptyState title="No log entries match" /> : (
          <DataTable head={["#", "Timestamp", "Actor role", "Action", "Table", "Record", "Changed", ""]}>
            {rows.map((l) => <tr key={l.seq}><td className="font-mono text-xs">{l.seq}</td><td className="whitespace-nowrap font-mono text-xs">{l.at.slice(0, 19).replace("T", " ")}</td><td>{l.actor_role ?? "system"}</td><td className="font-mono text-xs">{l.action}</td><td>{l.table_name}</td><td className="max-w-[10rem] truncate font-mono text-xs">{l.record_id}</td><td className="max-w-xs truncate text-xs">{l.changed_columns?.join(", ")}</td><td className="text-right"><Button size="sm" variant="ghost" onClick={() => setSel(l)}>View</Button></td></tr>)}
          </DataTable>
        )}
        <div className="mt-4 flex justify-between"><Button size="sm" variant="outline" disabled={pages.length === 0} onClick={prev}>Newer</Button><Button size="sm" variant="outline" disabled={!rows || rows.length < 50} onClick={next}>Older</Button></div>
      </Panel>
      <Dialog open={!!sel} onOpenChange={() => setSel(null)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-auto">
          <DialogHeader><DialogTitle>Entry #{sel?.seq}</DialogTitle></DialogHeader>
          <pre className="whitespace-pre-wrap break-all rounded-lg bg-muted p-3 text-xs">{JSON.stringify({ actor: sel?.actor_id, before: sel?.old_data, after: sel?.new_data, hash: sel?.row_hash }, null, 2)}</pre>
        </DialogContent>
      </Dialog>
    </>
  );
}
