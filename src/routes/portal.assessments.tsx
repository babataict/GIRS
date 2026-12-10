import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataTable, EmptyState, PageHeader, Panel, StatusBadge, TableSkeleton, useFakeLoading } from "@/components/shared";
import { formatNaira } from "@/lib/format";
import { useAssessments } from "@/features/assessments";
import { pageMeta } from "@/lib/meta";
import { toast } from "sonner";
import { isDemoMode } from "@/lib/supabase";
import { RealAssessments } from "@/components/RealAssessments";

export const Route = createFileRoute("/portal/assessments")({ head: pageMeta("Assessments", "Your tax assessments."), component: () => (isDemoMode ? <Assessments /> : <RealAssessments />) });

function Assessments() {
  const { data: assessments } = useAssessments();
  const loading = useFakeLoading();
  const [f, setF] = useState("All");
  const list = assessments.filter((a) => f === "All" || a.status === f);
  return (
    <>
      <PageHeader title="Assessments" desc="Notices of assessment issued to you." />
      <Panel>
        <Tabs value={f} onValueChange={setF} className="mb-4"><TabsList className="flex-wrap">{["All", "Pending", "Assessed", "Disputed", "Settled"].map((s) => <TabsTrigger key={s} value={s}>{s}</TabsTrigger>)}</TabsList></Tabs>
        {loading ? <TableSkeleton /> : list.length === 0 ? <EmptyState title="No assessments" desc="Nothing matches this filter." /> : (
          <DataTable head={["ID", "Tax type", "Period", "Amount", "Due", "Status", ""]}>
            {list.map((a) => (
              <tr key={a.id}><td className="font-mono text-xs">{a.id}</td><td>{a.type}</td><td>{a.period}</td><td className="font-medium">{formatNaira(a.amount)}</td><td>{a.due}</td><td><StatusBadge status={a.status} /></td>
                <td className="text-right">{a.status === "Assessed" && <Button size="sm" variant="outline" onClick={() => toast("Objection form opened", { description: "You have 30 days to object." })}>Object</Button>}</td></tr>
            ))}
          </DataTable>
        )}
      </Panel>
    </>
  );
}
