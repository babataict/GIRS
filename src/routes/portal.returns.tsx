import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { FileUp, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, EncryptedBadge, PageHeader, Panel, StatusBadge } from "@/components/shared";
import { TAX_TYPES } from "@/features/reference";
import { fileReturn, filingMessage, uploadDocument, useEstimate, useMyReturns } from "@/features/filing";
import { formatKobo } from "@/lib/format";
import { isDemoMode } from "@/lib/supabase";
import { pageMeta } from "@/lib/meta";
import { liabilityBaseKobo, nairaToKobo, validateReturn, type TaxTypeId } from "../../supabase/functions/_shared/filing.ts";
import { parsePayeSchedule } from "../../supabase/functions/_shared/paye-csv.ts";

export const Route = createFileRoute("/portal/returns")({ head: pageMeta("File Returns", "Submit your tax returns online."), component: Returns });

type Doc = { name: string; status: "uploading" | "clean" | "error"; id?: string; message?: string };
const EMPTY = { period: "", income: "", reliefs: "", employees: "", contract: "", beneficiary: "", premises: "", category: "", notes: "" };
const STATUS_LABEL: Record<string, string> = { draft: "Draft", submitted: "Pending", in_review: "In Review", assessed: "Assessed", rejected: "Rejected" };

function Returns() {
  const qc = useQueryClient();
  const [type, setType] = useState("da");
  const [f, setF] = useState(EMPTY);
  const [files, setFiles] = useState<Doc[]>([]);
  const [schedule, setSchedule] = useState<{ id: string; summary: string } | null>(null);
  const [returnId, setReturnId] = useState<string | undefined>();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const { data: myReturns } = useMyReturns();
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((p) => ({ ...p, [k]: e.target.value }));
  const err = (k: string) => errors[k];
  const Err = ({ k }: { k: string }) => (err(k) ? <p role="alert" className="text-xs text-destructive">{err(k)}</p> : null);

  const taxType = type as TaxTypeId;
  const declaredText = type === "wht" ? f.contract : f.income;
  const declaredKobo = nairaToKobo(declaredText);
  const reliefsKobo = nairaToKobo(f.reliefs);
  const base = declaredKobo === null || (type === "da" && reliefsKobo === null) ? null : liabilityBaseKobo(taxType, declaredKobo, reliefsKobo ?? 0);
  // Recalculate shortly after the user stops typing; the figure stays on screen while the new one loads.
  const [settledBase, setSettledBase] = useState<number | null>(base);
  useEffect(() => { const t = setTimeout(() => setSettledBase(base), 250); return () => clearTimeout(t); }, [base]);
  const { data: estimate, isFetching: estimating } = useEstimate(type, schedule ? null : settledBase);
  const invalidAmount = !schedule && base === null;

  const addFiles = async (list: FileList | null) => {
    if (!list) return;
    for (const file of Array.from(list)) {
      if (isDemoMode) { setFiles((p) => [...p, { name: file.name, status: "clean" }]); continue; }
      setFiles((p) => [...p, { name: file.name, status: "uploading" }]);
      const r = await uploadDocument(file, "supporting");
      setFiles((p) => p.map((d) => (d.name === file.name && d.status === "uploading" ? (r.ok ? { name: d.name, status: "clean", id: r.documentId } : { name: d.name, status: "error", message: filingMessage(r.error) }) : d)));
    }
  };

  const addSchedule = async (file: File | undefined) => {
    if (!file) return;
    const parsed = parsePayeSchedule(await file.text());
    if (!parsed.ok) return void setErrors({ schedule: parsed.errors.join(" · ") });
    const r = await uploadDocument(file, "paye_schedule");
    if (!r.ok) return void setErrors({ schedule: filingMessage(r.error) });
    setErrors({});
    setSchedule({ id: r.documentId, summary: `${parsed.employeeCount} employees · ${formatKobo(parsed.totalGrossKobo)} gross` });
  };

  const buildInput = () => {
    const details: Record<string, string | number> = {};
    if (type === "da" && reliefsKobo) details["reliefs_kobo"] = reliefsKobo;
    if (type === "paye" && f.employees) details["employee_count"] = Number(f.employees);
    if (type === "wht" && f.beneficiary) details["beneficiary_tin"] = f.beneficiary;
    if (type === "bpl") { if (f.premises) details["premises_address"] = f.premises; if (f.category) details["business_category"] = f.category; }
    if (f.notes) details["notes"] = f.notes;
    const documentIds = files.flatMap((d) => (d.id ? [d.id] : []));
    return { ...(returnId ? { returnId } : {}), taxType, period: f.period, declaredKobo: schedule ? 0 : (declaredKobo ?? -1), details, ...(schedule ? { payeDocumentId: schedule.id } : {}), ...(documentIds.length ? { documentIds } : {}) };
  };

  const send = async (action: "save" | "submit") => {
    const input = buildInput();
    const local = validateReturn(input);
    if (!local.ok) {
      const fields = { ...local.fields };
      if (fields["declaredKobo"]) fields[type === "wht" ? "contract" : "income"] = "Enter a valid amount";
      return void setErrors(fields);
    }
    setErrors({});
    setBusy(true);
    const r = await fileReturn(action, local.value);
    setBusy(false);
    if (!r.ok) {
      if (r.error === "validation" && r["fields"]) setErrors(r["fields"] as Record<string, string>);
      else if (r.error === "schedule_invalid") setErrors({ schedule: ((r["errors"] as string[]) ?? []).join(" · ") });
      else toast.error(filingMessage(r.error));
      return;
    }
    void qc.invalidateQueries({ queryKey: ["filing", "returns"] });
    if (action === "submit") {
      toast.success("Return submitted", { description: `Acknowledgement ${r.return.ack_number}. You'll be notified when assessed.` });
      setF(EMPTY); setFiles([]); setSchedule(null); setReturnId(undefined);
    } else {
      setReturnId(r.return.id);
      toast.success("Draft saved");
    }
  };

  const resume = (row: NonNullable<typeof myReturns>[number]) => {
    const d = (row.details ?? {}) as Record<string, string | number>;
    setType(row.tax_type_id);
    setReturnId(row.id);
    setSchedule(null);
    setFiles([]);
    setF({
      ...EMPTY, period: row.period_label,
      income: row.tax_type_id === "wht" ? "" : String(row.declared_kobo / 100), contract: row.tax_type_id === "wht" ? String(row.declared_kobo / 100) : "",
      reliefs: d["reliefs_kobo"] ? String(Number(d["reliefs_kobo"]) / 100) : "", employees: d["employee_count"] ? String(d["employee_count"]) : "",
      beneficiary: String(d["beneficiary_tin"] ?? ""), premises: String(d["premises_address"] ?? ""), category: String(d["business_category"] ?? ""), notes: String(d["notes"] ?? ""),
    });
    window.scrollTo({ top: 0 });
  };

  return (
    <>
      <PageHeader title="File Returns" desc="Choose a tax type and provide the required details." />
      <form
        className="grid gap-5 lg:grid-cols-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (busy) return;
          if (isDemoMode) { toast.success("Return submitted", { description: "Reference RTN-88131. You'll be notified when assessed." }); setFiles([]); return; }
          void send("submit");
        }}
      >
        <Panel title="Return details" className="lg:col-span-2">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="tt">Tax type</Label>
              <Select value={type} onValueChange={(v) => { setType(v); setReturnId(undefined); setSchedule(null); setErrors({}); }}><SelectTrigger id="tt"><SelectValue>{TAX_TYPES.find((t) => t.id === type)?.name}</SelectValue></SelectTrigger><SelectContent>{TAX_TYPES.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}</SelectContent></Select>
              <p className="text-xs text-muted-foreground">{TAX_TYPES.find((t) => t.id === type)?.desc}</p>
            </div>
            <div className="space-y-1.5"><Label htmlFor="pr">Period</Label><Input id="pr" placeholder={type === "paye" ? "October 2026" : "2026"} value={f.period} onChange={set("period")} aria-invalid={!!err("period")} /><Err k="period" /></div>
            {type === "paye" && <div className="space-y-1.5"><Label htmlFor="emp">Number of employees</Label><Input id="emp" type="number" min={0} value={schedule ? "" : f.employees} onChange={set("employees")} disabled={!!schedule} placeholder={schedule ? "From schedule" : ""} /><Err k="employee_count" /></div>}
            {(type === "da" || type === "paye") && <div className="space-y-1.5"><Label htmlFor="inc">{type === "paye" ? "Total gross emoluments (₦)" : "Gross annual income (₦)"}</Label><Input id="inc" inputMode="decimal" placeholder={schedule ? "From schedule" : "0"} value={schedule ? "" : f.income} onChange={set("income")} disabled={!!schedule} aria-invalid={!!err("income")} /><Err k="income" /></div>}
            {type === "da" && <div className="space-y-1.5"><Label htmlFor="rel">Reliefs claimed (₦)</Label><Input id="rel" inputMode="decimal" placeholder="Pension, NHF, life assurance" value={f.reliefs} onChange={set("reliefs")} /><Err k="reliefs_kobo" /></div>}
            {type === "wht" && <><div className="space-y-1.5"><Label htmlFor="cv">Contract value (₦)</Label><Input id="cv" inputMode="decimal" value={f.contract} onChange={set("contract")} aria-invalid={!!err("contract")} /><Err k="contract" /></div><div className="space-y-1.5"><Label htmlFor="ben">Beneficiary TIN</Label><Input id="ben" value={f.beneficiary} onChange={set("beneficiary")} /><Err k="beneficiary_tin" /></div></>}
            {type === "bpl" && <><div className="space-y-1.5"><Label htmlFor="pa">Premises address</Label><Input id="pa" value={f.premises} onChange={set("premises")} /><Err k="premises_address" /></div><div className="space-y-1.5"><Label htmlFor="cat">Business category</Label><Input id="cat" placeholder="e.g. Pharmacy" value={f.category} onChange={set("category")} /><Err k="business_category" /></div></>}
            <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="nt">Notes (optional)</Label><Textarea id="nt" value={f.notes} onChange={set("notes")} /><Err k="notes" /></div>
          </div>
          {!isDemoMode && (
            <div className="mt-5 rounded-md border bg-accent/40 p-4 text-sm" aria-live="polite">
              <p className="flex items-center gap-2 font-medium">
                <span>Estimated tax: <span className="num" aria-busy={estimating}>{schedule ? "calculated on submission" : invalidAmount ? "enter a valid amount" : estimate ? formatKobo(estimate.estimated_kobo) : "…"}</span></span>
                {estimating && !invalidAmount && !schedule && <span className="text-xs font-normal text-muted-foreground">updating…</span>}
              </p>
              {estimate?.is_template && <p className="mt-1 text-xs text-muted-foreground">Estimate only. This uses a placeholder rate set up by the system until GIRS confirms the official rate.</p>}
            </div>
          )}
        </Panel>
        <Panel title="Supporting documents" actions={<EncryptedBadge />}>
          <label
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); void addFiles(e.dataTransfer.files); }}
            className={`flex cursor-pointer flex-col items-center rounded-md border-2 border-dashed p-8 text-center transition ${drag ? "border-primary bg-accent" : ""}`}
          >
            <FileUp className="h-8 w-8 text-primary" />
            <span className="mt-3 text-sm font-medium">Drag files here or browse</span>
            <span className="mt-1 text-xs text-muted-foreground">PDF, JPG, PNG · max 5MB</span>
            <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" className="sr-only" onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }} />
          </label>
          <ul className="mt-4 space-y-2">
            {files.map((d, i) => (
              <li key={i} className="flex items-center justify-between rounded-lg bg-muted px-3 py-2 text-sm">
                <span className="truncate">{d.name}</span>
                <span className="ml-2 flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                  {d.status === "uploading" && "Checking…"}{d.status === "error" && <span className="text-destructive">{d.message}</span>}
                  <button type="button" aria-label={`Remove ${d.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}><X className="h-4 w-4" /></button>
                </span>
              </li>
            ))}
          </ul>
          {type === "paye" && !isDemoMode && (
            <div className="mt-5 space-y-2 border-t pt-4">
              <Label htmlFor="sched">PAYE schedule (CSV)</Label>
              <Input id="sched" type="file" accept=".csv,text/csv" onChange={(e) => void addSchedule(e.target.files?.[0])} />
              <p className="text-xs text-muted-foreground">Two columns: <span className="font-mono">employee_ref,gross_naira</span>. Use your own staff reference, not names or NINs.</p>
              {schedule && <p role="status" className="text-sm font-medium text-primary">{schedule.summary}</p>}
              <Err k="schedule" />
            </div>
          )}
          <div className="mt-5 grid gap-2">
            {!isDemoMode && <Button type="button" variant="outline" disabled={busy} onClick={() => void send("save")}>Save draft</Button>}
            <Button type="submit" disabled={busy} className="w-full">{busy ? "Please wait…" : "Submit return"}</Button>
          </div>
        </Panel>
      </form>

      {!isDemoMode && (
        <Panel title="Your returns" className="mt-5">
          {!myReturns?.length ? (
            <p className="text-sm text-muted-foreground">No returns yet.</p>
          ) : (
            <DataTable head={["Acknowledgement", "Tax type", "Period", "Declared", "Est. tax", "Status", ""]}>
              {myReturns.map((r) => (
                <tr key={r.id}>
                  <td className="font-mono text-xs">{r.ack_number ?? "—"}</td>
                  <td>{TAX_TYPES.find((t) => t.id === r.tax_type_id)?.name ?? r.tax_type_id}</td>
                  <td>{r.period_label}</td>
                  <td>{formatKobo(r.declared_kobo)}</td>
                  <td>{r.estimated_kobo === null ? "—" : formatKobo(r.estimated_kobo)}</td>
                  <td><StatusBadge status={STATUS_LABEL[r.status] ?? r.status} /></td>
                  <td className="text-right">{r.status === "draft" && <Button size="sm" variant="outline" onClick={() => resume(r)}>Continue</Button>}</td>
                </tr>
              ))}
            </DataTable>
          )}
        </Panel>
      )}
    </>
  );
}
