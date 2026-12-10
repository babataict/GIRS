import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, EmptyState, PageHeader, Panel, StatusBadge } from "@/components/shared";
import { useAuditLogs } from "@/features/admin";
import { pageMeta } from "@/lib/meta";
import { isDemoMode } from "@/lib/supabase";
import { RealAudit } from "@/components/admin/RealAudit";

export const Route = createFileRoute("/staff/audit")({ head: pageMeta("Audit logs", "Tamper-evident system audit trail."), component: () => (isDemoMode ? <Audit /> : <RealAudit />) });

function Audit() {
  const { data: auditLogs } = useAuditLogs();
  const [q, setQ] = useState("");
  const [action, setAction] = useState("all");
  const [status, setStatus] = useState("all");
  const rows = auditLogs.filter((l) => (l.user + l.resource + l.ip).toLowerCase().includes(q.toLowerCase()) && (action === "all" || l.action === action) && (status === "all" || l.status === status));
  return (
    <>
      <PageHeader title="Audit logs" desc="Immutable, hash-chained log retained for 3 years." actions={<Button variant="outline" onClick={() => toast.success("Logs exported (CSV)")}><Download className="h-4 w-4" /> Export</Button>} />
      <Panel>
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <Input aria-label="Filter by user, resource or IP" placeholder="User, resource or IP" value={q} onChange={(e) => setQ(e.target.value)} />
          <Select value={action} onValueChange={setAction}><SelectTrigger aria-label="Action"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All actions</SelectItem>{[...new Set(auditLogs.map((l) => l.action))].map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}</SelectContent></Select>
          <Select value={status} onValueChange={setStatus}><SelectTrigger aria-label="Status"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem><SelectItem value="Success">Success</SelectItem><SelectItem value="Failed">Failed</SelectItem></SelectContent></Select>
        </div>
        {rows.length === 0 ? <EmptyState title="No log entries match" /> : (
          <DataTable head={["Timestamp", "User", "Action", "Resource", "IP", "Status"]}>
            {rows.map((l, i) => <tr key={i}><td className="whitespace-nowrap font-mono text-xs">{l.ts}</td><td>{l.user}</td><td className="font-mono text-xs">{l.action}</td><td>{l.resource}</td><td className="font-mono text-xs">{l.ip}</td><td><StatusBadge status={l.status} /></td></tr>)}
          </DataTable>
        )}
      </Panel>
    </>
  );
}
