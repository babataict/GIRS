import { createFileRoute } from "@tanstack/react-router";
import { DataTable, PageHeader, Panel } from "@/components/shared";
import { useRopa } from "@/features/dpo";
import { pageMeta } from "@/lib/meta";
import { isDemoMode } from "@/lib/supabase";
import { RealRopa } from "@/components/dpo/RealRopa";

export const Route = createFileRoute("/staff/ropa")({ head: pageMeta("Processing activities (ROPA)", "Record of processing activities."), component: () => (isDemoMode ? <Ropa /> : <RealRopa />) });

function Ropa() {
  const { data: ropa } = useRopa();
  return (
    <>
      <PageHeader title="Record of processing activities" desc="Controller: Gombe State Internal Revenue Service" />
      <Panel>
        <DataTable head={["Activity", "Purpose", "Lawful basis", "Data categories", "Recipients", "Cross-border"]}>
          {ropa.map((r) => <tr key={r.activity}><td className="font-medium">{r.activity}</td><td>{r.purpose}</td><td>{r.basis}</td><td className="text-muted-foreground">{r.data}</td><td>{r.recipients}</td><td>{r.transfer}</td></tr>)}
        </DataTable>
      </Panel>
    </>
  );
}
