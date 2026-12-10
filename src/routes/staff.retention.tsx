import { createFileRoute } from "@tanstack/react-router";
import { DataTable, PageHeader, Panel } from "@/components/shared";
import { useRetentionSchedule } from "@/features/dpo";
import { pageMeta } from "@/lib/meta";
import { isDemoMode } from "@/lib/supabase";
import { RealRetention } from "@/components/dpo/RealRetention";

export const Route = createFileRoute("/staff/retention")({ head: pageMeta("Retention schedule", "Data retention and purge schedule."), component: () => (isDemoMode ? <Retention /> : <RealRetention />) });

function Retention() {
  const { data: retention } = useRetentionSchedule();
  return (
    <>
      <PageHeader title="Data retention schedule" desc="Data is securely deleted or anonymised when its retention period ends." />
      <Panel>
        <DataTable head={["Data category", "Retention period", "Basis", "Records", "Next purge"]}>
          {retention.map((r) => <tr key={r.category}><td className="font-medium">{r.category}</td><td>{r.period}</td><td className="text-muted-foreground">{r.basis}</td><td>{r.records.toLocaleString()}</td><td className="font-medium text-primary">{r.next}</td></tr>)}
        </DataTable>
      </Panel>
    </>
  );
}
