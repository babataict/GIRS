import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Check, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DataTable, EmptyState, PageHeader, Panel, StatusBadge } from "@/components/shared";
import { formatNaira } from "@/lib/format";
import { useApprovals } from "@/features/approvals";
import { pageMeta } from "@/lib/meta";
import { isDemoMode } from "@/lib/supabase";
import { RealApprovals } from "@/components/staff/RealApprovals";

export const Route = createFileRoute("/staff/approvals")({ head: pageMeta("Approvals queue", "Approve assessments, refunds and TCCs."), component: () => (isDemoMode ? <Approvals /> : <RealApprovals />) });

function Approvals() {
  const { data: approvals } = useApprovals();
  const [rows, setRows] = useState(approvals);
  const act = (id: string, status: "Approved" | "Rejected") => { setRows(rows.map((r) => r.id === id ? { ...r, status } : r)); if (status === "Approved") toast.success(`${id} approved`);
    else toast.error(`${id} rejected`);
  };
  return (
    <>
      <PageHeader title="Approvals queue" desc="Four-eyes review of officer actions." />
      <Panel>
        {rows.length === 0 ? <EmptyState title="Queue empty" /> : (
          <DataTable head={["ID", "Item", "Raised by", "Amount", "Date", "Status", ""]}>
            {rows.map((r) => (
              <tr key={r.id}><td className="font-mono text-xs">{r.id}</td><td className="font-medium">{r.item}</td><td>{r.officer}</td><td>{r.amount ? formatNaira(r.amount) : "—"}</td><td>{r.raised}</td><td><StatusBadge status={r.status} /></td>
                <td className="whitespace-nowrap text-right">{r.status === "Pending" && <><Button size="icon" variant="ghost" aria-label="Reject" onClick={() => act(r.id, "Rejected")}><X className="h-4 w-4 text-destructive" /></Button><Button size="icon" variant="ghost" aria-label="Approve" onClick={() => act(r.id, "Approved")}><Check className="h-4 w-4 text-success" /></Button></>}</td></tr>
            ))}
          </DataTable>
        )}
      </Panel>
    </>
  );
}
