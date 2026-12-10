import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, EmptyState, PageHeader, Panel, StatusBadge } from "@/components/shared";
import { savePdf } from "@/lib/download";
import { useTaxpayerProfile } from "@/features/taxpayer";
import { clearanceMessage, fetchCertificate, requestTcc, TCC_PURPOSES, useMyTccs, useTccEligibility } from "@/features/clearance";

const LABEL: Record<string, string> = { requested: "Pending", issued: "Issued", refused: "Rejected", approved: "Approved" };

/** Real-mode Tax Clearance: the three-year check, a request, and the signed certificate once an officer approves [FR-TCC-01..03, UC-06]. */
export function RealClearance() {
  const qc = useQueryClient();
  const { data: profile } = useTaxpayerProfile();
  const taxpayerId = profile.id;
  const { data: years } = useTccEligibility(taxpayerId);
  const { data: tccs } = useMyTccs();
  const [purpose, setPurpose] = useState("");
  const [busy, setBusy] = useState(false);
  const eligible = !!years && years.length > 0 && years.every((y) => y.ok);
  const hasOpen = (tccs ?? []).some((t) => t.status === "requested");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!purpose) return;
    setBusy(true);
    const r = await requestTcc(purpose);
    setBusy(false);
    if (!r.ok) return void toast.error(clearanceMessage(r.error));
    toast.success("Request submitted", { description: `Reference ${r.reference}. An officer will review it.` });
    setPurpose("");
    void qc.invalidateQueries({ queryKey: ["clearance"] });
  };

  const download = async (id: string) => {
    const r = await fetchCertificate(id);
    if (!r.ok) return void toast.error(clearanceMessage(r.error));
    savePdf(r.filename, r.pdfBase64);
  };

  return (
    <>
      <PageHeader title="Tax Clearance Certificate" desc="A TCC confirms you have settled taxes for the last three years." />
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Request a new TCC">
          <div className="mb-4 space-y-2">
            {years?.map((y) => (
              <div key={y.tax_year} className="flex items-center justify-between rounded-lg bg-muted px-3 py-2 text-sm">
                <span className="font-medium">{y.tax_year}</span>
                <span className={y.ok ? "text-success" : "text-destructive"}>{y.ok ? "Clear" : `${y.unsettled_count} unpaid, ${y.open_returns_count} awaiting assessment`}</span>
              </div>
            ))}
          </div>
          {eligible
            ? <div className="mb-4 rounded-lg bg-accent p-3 text-sm text-accent-foreground">You are eligible: nothing is outstanding for {years![0]!.tax_year}–{years![years!.length - 1]!.tax_year}.</div>
            : <div role="status" className="mb-4 rounded-lg bg-warning/18 p-3 text-sm">Not eligible yet: settle or resolve the items above, then request again.</div>}
          <form className="space-y-4" onSubmit={(e) => void submit(e)}>
            <div className="space-y-1.5"><Label htmlFor="purp">Purpose</Label><Select value={purpose} onValueChange={setPurpose}><SelectTrigger id="purp"><SelectValue placeholder="Select purpose" /></SelectTrigger><SelectContent>{TCC_PURPOSES.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent></Select></div>
            <Button type="submit" disabled={!eligible || !purpose || busy || hasOpen}>{hasOpen ? "A request is already open" : "Submit request"}</Button>
          </form>
        </Panel>
        <Panel title="Your requests and certificates">
          {!tccs || tccs.length === 0 ? <EmptyState title="No requests yet" /> : (
            <DataTable head={["Ref", "Years", "Requested", "Status", ""]}>
              {tccs.map((t) => (
                <tr key={t.id}><td className="font-mono text-xs">{t.reference}</td><td>{t.years_covered}</td><td>{t.requested_at.slice(0, 10)}</td>
                  <td><StatusBadge status={LABEL[t.status] ?? t.status} />{t.status === "refused" && t.refusal_reason && <p className="mt-1 max-w-[16rem] text-xs text-muted-foreground">{t.refusal_reason}</p>}{t.status === "issued" && t.valid_until && <p className="mt-1 text-xs text-muted-foreground">Valid until {t.valid_until}</p>}</td>
                  <td className="text-right">{t.status === "issued" && <Button size="sm" variant="outline" onClick={() => void download(t.id)}><Download className="h-3.5 w-3.5" /> Download</Button>}</td></tr>
              ))}
            </DataTable>
          )}
        </Panel>
      </div>
    </>
  );
}
