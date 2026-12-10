import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DataTable, PageHeader, Panel, StatusBadge } from "@/components/shared";
import { useDsrRequests } from "@/features/dpo";
import { pageMeta } from "@/lib/meta";
import { isDemoMode } from "@/lib/supabase";
import { RealDsrAdmin } from "@/components/dpo/RealDsrAdmin";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/staff/dsr")({ head: pageMeta("Data subject requests", "Manage NDPA rights requests."), component: () => (isDemoMode ? <Dsr /> : <RealDsrAdmin />) });

function Sla({ days, done }: { days: number; done: boolean }) {
  if (done) return <span className="text-xs text-muted-foreground">—</span>;
  const pct = Math.max(0, Math.min(100, (days / 30) * 100));
  return (
    <div className="w-32">
      <p className={cn("text-xs font-semibold", days < 0 ? "text-destructive" : days <= 7 ? "text-warning-foreground dark:text-warning" : "text-success")}>{days < 0 ? `${-days}d overdue` : `${days}d left`}</p>
      <div className="mt-1 h-1.5 rounded-full bg-muted"><div className={cn("h-full rounded-full", days < 0 ? "bg-destructive" : days <= 7 ? "bg-warning" : "bg-success")} style={{ width: `${days < 0 ? 100 : 100 - pct}%` }} /></div>
    </div>
  );
}

function Dsr() {
  const { data: dsrAdmin } = useDsrRequests();
  const [rows, setRows] = useState(dsrAdmin);
  return (
    <>
      <PageHeader title="Data subject requests" desc="Statutory response window: 30 days from receipt." />
      <Panel>
        <DataTable head={["ID", "Data subject", "Right", "Received", "SLA", "Status", ""]}>
          {rows.map((r) => (
            <tr key={r.id}><td className="font-mono text-xs">{r.id}</td><td>{r.subject}</td><td>{r.type}</td><td>{r.submitted}</td><td><Sla days={r.daysLeft} done={r.status === "Completed"} /></td><td><StatusBadge status={r.status} /></td>
              <td className="text-right">{r.status !== "Completed" && <Button size="sm" variant="outline" onClick={() => { setRows(rows.map((x) => x.id === r.id ? { ...x, status: "Completed" } : x)); toast.success(`${r.id} marked complete`, { description: "Data subject notified" }); }}>Complete</Button>}</td></tr>
          ))}
        </DataTable>
      </Panel>
    </>
  );
}
