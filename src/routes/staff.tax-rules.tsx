import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, EncryptedBadge, PageHeader, Panel, StatusBadge } from "@/components/shared";
import { saveTaxRule, taxRuleMessage, useTaxRules, type TaxRule } from "@/features/admin";
import { TAX_TYPES } from "@/features/reference";
import { formatKobo } from "@/lib/format";
import { isDemoMode } from "@/lib/supabase";
import { pageMeta } from "@/lib/meta";
import { ApprovalThresholdPanel } from "@/components/staff/ApprovalThresholdPanel";
import { nairaToKobo } from "../../supabase/functions/_shared/filing.ts";

export const Route = createFileRoute("/staff/tax-rules")({ head: pageMeta("Tax rules", "Configure tax rates and levies."), component: TaxRules });

const EMPTY = { taxType: "da", from: "", to: "", rate: "", flat: "", threshold: "", label: "", note: "" };
const pct = (bps: number | null) => (bps === null ? "—" : `${bps / 100}%`);

function TaxRules() {
  const qc = useQueryClient();
  const { data: rules = [] } = useTaxRules();
  const [editing, setEditing] = useState<string | undefined>();
  const [f, setF] = useState(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement>) => setF((p) => ({ ...p, [k]: e.target.value }));

  const edit = (r: TaxRule) => {
    setEditing(r.id);
    setErrors({});
    setF({
      taxType: r.tax_type_id, from: r.effective_from, to: r.effective_to ?? "",
      rate: r.rate_bps === null ? "" : String(r.rate_bps / 100), flat: r.flat_amount_kobo === null ? "" : String(r.flat_amount_kobo / 100),
      threshold: r.threshold_kobo === null ? "" : String(r.threshold_kobo / 100), label: r.label ?? "", note: r.note ?? "",
    });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) return void toast.success("Rule saved (demo)");
    const bad: Record<string, string> = {};
    if (f.rate && !/^\d{1,3}(\.\d{1,2})?$/.test(f.rate)) bad["rate"] = "Enter a percentage such as 7.5";
    const flat = f.flat ? nairaToKobo(f.flat) : null;
    const threshold = f.threshold ? nairaToKobo(f.threshold) : null;
    if (f.flat && flat === null) bad["flat"] = "Enter a valid amount";
    if (f.threshold && threshold === null) bad["threshold"] = "Enter a valid amount";
    if (!f.from) bad["from"] = "Choose a start date";
    if (!f.rate && !f.flat) bad["rate"] = "Set a rate, a flat amount, or both";
    if (Object.keys(bad).length) return void setErrors(bad);
    setErrors({});
    setBusy(true);
    const r = await saveTaxRule({
      ...(editing ? { id: editing } : {}), taxType: f.taxType, effectiveFrom: f.from, effectiveTo: f.to || null,
      rateBps: f.rate ? Math.round(Number(f.rate) * 100) : null, flatKobo: flat, thresholdKobo: threshold, label: f.label, note: f.note,
    });
    setBusy(false);
    if (!r.ok) {
      if (r.error === "validation" && r["fields"]) setErrors(r["fields"] as Record<string, string>);
      else toast.error(taxRuleMessage(r.error));
      return;
    }
    toast.success("Tax rule saved");
    void qc.invalidateQueries({ queryKey: ["admin", "tax-rules"] });
    void qc.invalidateQueries({ queryKey: ["filing", "estimate"] });
    setEditing(undefined);
    setF(EMPTY);
  };

  const err = (k: string) => (errors[k] ? <p role="alert" className="text-xs text-destructive">{errors[k]}</p> : null);

  return (
    <>
      <PageHeader title="Tax rules" desc="Rates used to estimate liability. Tax = (amount − threshold) × rate + flat amount." actions={<EncryptedBadge label="Changes are audited" />} />
      {rules.some((r) => r.is_template) && (
        <p role="status" className="mb-4 rounded-lg bg-warning/18 px-4 py-3 text-sm">
          Some rules are still <strong>template placeholders</strong>, not official rates. Edit each one with the official rate; taxpayers see their estimates labelled as placeholders until you do.
        </p>
      )}
      <Panel title="Rules">
        <DataTable head={["Tax type", "Label", "From", "To", "Rate", "Flat", "Threshold", "Status", ""]}>
          {rules.map((r) => (
            <tr key={r.id}>
              <td className="font-medium">{TAX_TYPES.find((t) => t.id === r.tax_type_id)?.name ?? r.tax_type_id}</td>
              <td className="text-muted-foreground">{r.label ?? "—"}</td>
              <td>{r.effective_from}</td><td>{r.effective_to ?? "Open"}</td>
              <td>{pct(r.rate_bps)}</td>
              <td>{r.flat_amount_kobo === null ? "—" : formatKobo(r.flat_amount_kobo)}</td>
              <td>{r.threshold_kobo === null ? "—" : formatKobo(r.threshold_kobo)}</td>
              <td><StatusBadge status={r.is_template ? "Draft" : "Active"} />{r.is_template && <span className="ml-1 text-xs text-muted-foreground">template</span>}</td>
              <td className="text-right"><Button size="sm" variant="outline" onClick={() => edit(r)}>Edit</Button></td>
            </tr>
          ))}
        </DataTable>
      </Panel>
      <Panel title={editing ? "Edit rule" : "Add rule"} desc="Rules for one tax type cannot overlap. To change a rate from a future date, end the current rule first." className="mt-5">
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => void submit(e)} noValidate>
          <div className="space-y-1.5"><Label htmlFor="tr-type">Tax type</Label>
            <Select value={f.taxType} onValueChange={(v) => setF((p) => ({ ...p, taxType: v }))} disabled={!!editing}><SelectTrigger id="tr-type"><SelectValue>{TAX_TYPES.find((t) => t.id === f.taxType)?.name}</SelectValue></SelectTrigger><SelectContent>{TAX_TYPES.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}</SelectContent></Select>
          </div>
          <div className="space-y-1.5"><Label htmlFor="tr-label">Label</Label><Input id="tr-label" value={f.label} onChange={set("label")} maxLength={80} /></div>
          <div className="space-y-1.5"><Label htmlFor="tr-from">Effective from</Label><Input id="tr-from" type="date" value={f.from} onChange={set("from")} />{err("from")}{err("effectiveFrom")}</div>
          <div className="space-y-1.5"><Label htmlFor="tr-to">Effective to (optional)</Label><Input id="tr-to" type="date" value={f.to} onChange={set("to")} />{err("effectiveTo")}</div>
          <div className="space-y-1.5"><Label htmlFor="tr-rate">Rate (%)</Label><Input id="tr-rate" inputMode="decimal" placeholder="e.g. 7.5" value={f.rate} onChange={set("rate")} />{err("rate")}{err("rateBps")}</div>
          <div className="space-y-1.5"><Label htmlFor="tr-flat">Flat amount (₦)</Label><Input id="tr-flat" inputMode="decimal" value={f.flat} onChange={set("flat")} />{err("flat")}{err("flatKobo")}</div>
          <div className="space-y-1.5"><Label htmlFor="tr-th">Threshold (₦)</Label><Input id="tr-th" inputMode="decimal" placeholder="Amount exempt from the rate" value={f.threshold} onChange={set("threshold")} />{err("threshold")}{err("thresholdKobo")}</div>
          <div className="space-y-1.5"><Label htmlFor="tr-note">Note</Label><Input id="tr-note" value={f.note} onChange={set("note")} maxLength={300} /></div>
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" disabled={busy}>{busy ? "Saving…" : editing ? "Save changes" : "Add rule"}</Button>
            {editing && <Button type="button" variant="ghost" onClick={() => { setEditing(undefined); setF(EMPTY); setErrors({}); }}>Cancel</Button>}
          </div>
        </form>
      </Panel>
      {!isDemoMode && <ApprovalThresholdPanel />}
    </>
  );
}
