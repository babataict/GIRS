import { Panel } from "@/components/shared";
import { DataTable } from "@/components/shared";
import { formatKobo } from "@/lib/format";
import { useAssessmentAnalytics } from "@/features/casework";

const TAX_NAME: Record<string, string> = { paye: "PAYE", da: "Direct Assessment", wht: "Withholding Tax", dl: "Development Levy", bpl: "Business Premises Levy" };

/** Real aggregates. Groups of fewer than 5 assessments are suppressed in the database [FR-STAFF-05, PR-13]. */
export function RealAnalytics() {
  const { data } = useAssessmentAnalytics();
  if (!data) return null;
  const cell = (n: number | null, suppressed: boolean) => (suppressed ? <span title="Fewer than 5 records, hidden to protect privacy" className="text-muted-foreground">Fewer than 5</span> : n ?? 0);
  return (
    <div className="mt-5 grid gap-5 lg:grid-cols-2">
      <Panel title="Issued assessments by LGA" desc="Live data. Small groups are hidden.">
        <DataTable head={["LGA", "Assessments", "Total"]}>
          {data.byLga.map((r) => <tr key={r.lga}><td>{r.lga}</td><td>{cell(r.assessments_count, r.suppressed)}</td><td>{r.suppressed ? "—" : formatKobo(r.total_kobo ?? 0)}</td></tr>)}
        </DataTable>
      </Panel>
      <Panel title="Issued assessments by tax type" desc="Live data. Small groups are hidden.">
        <DataTable head={["Tax type", "Assessments", "Total"]}>
          {data.byType.map((r) => <tr key={r.tax_type_id}><td>{TAX_NAME[r.tax_type_id] ?? r.tax_type_id}</td><td>{cell(r.assessments_count, r.suppressed)}</td><td>{r.suppressed ? "—" : formatKobo(r.total_kobo ?? 0)}</td></tr>)}
        </DataTable>
      </Panel>
    </div>
  );
}
