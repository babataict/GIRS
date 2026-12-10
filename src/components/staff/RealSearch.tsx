import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Eye, Lock, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, EmptyState, EncryptedBadge, PageHeader, Panel } from "@/components/shared";
import { caseMessage, REVEAL_PURPOSES, revealPii, useTaxpayerSearch, type RevealField, type RevealPurpose } from "@/features/casework";

type Row = NonNullable<ReturnType<typeof useTaxpayerSearch>["data"]>[number];
const FIELD_LABEL: Record<RevealField, string> = { nin: "NIN", bvn: "BVN", phone: "Phone", email: "Email", dob: "Date of birth", address: "Address", rc: "RC number" };
const DEFAULT_FIELDS: RevealField[] = ["nin", "phone", "address"];

/** Real-mode taxpayer search: masked view only; full values only through the logged `reveal-pii` call. */
export function RealSearch() {
  const [q, setQ] = useState("");
  const { data: rows, isLoading, isError } = useTaxpayerSearch(q);
  const [target, setTarget] = useState<Row | null>(null);
  const [purpose, setPurpose] = useState<RevealPurpose | "">("");
  const [caseRef, setCaseRef] = useState("");
  const [fields, setFields] = useState<RevealField[]>(DEFAULT_FIELDS);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [shown, setShown] = useState<{ tin: string; purpose: string; values: Record<string, string | null> } | null>(null);
  const qc = useQueryClient();

  const open = (t: Row) => { setTarget(t); setPurpose(""); setCaseRef(""); setFields(DEFAULT_FIELDS); setErrors({}); };
  const toggle = (f: RevealField) => setFields((p) => (p.includes(f) ? p.filter((x) => x !== f) : [...p, f]));

  const reveal = async () => {
    if (!target?.id || !purpose) return;
    setBusy(true);
    const r = await revealPii({ taxpayerId: target.id, fields, purpose, caseRef: caseRef.trim() });
    setBusy(false);
    if (!r.ok) {
      if (r.error === "validation" && r["fields"]) setErrors(r["fields"] as Record<string, string>);
      else { toast.error(caseMessage(r.error)); }
      return;
    }
    setShown({ tin: target.tin ?? "", purpose, values: r.values });
    setTarget(null);
    void qc.invalidateQueries({ queryKey: ["casework"] });
    toast.success("Access granted and logged", { description: purpose });
  };

  return (
    <>
      <PageHeader title="Taxpayer search" desc="Results show masked data. Revealing full details requires a lawful purpose and a case reference, and is logged." actions={<EncryptedBadge />} />
      <Panel>
        <div className="relative mb-4"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Search taxpayers" className="pl-9" placeholder="Search by name, TIN or LGA" value={q} onChange={(e) => setQ(e.target.value)} maxLength={60} /></div>
        {isError ? <EmptyState title="Search is unavailable" desc="Please try again in a moment." /> : isLoading ? <p className="text-sm text-muted-foreground">Searching…</p> : !rows || rows.length === 0 ? <EmptyState title="No taxpayers found" desc="You only see taxpayers in your LGAs or assigned cases." /> : (
          <DataTable head={["TIN", "Name", "Type", "NIN / RC", "Phone", "LGA", ""]}>
            {rows.map((t) => (
              <tr key={t.id ?? t.tin}><td className="font-mono text-xs">{t.tin}</td><td className="font-medium">{t.display_name}</td><td className="capitalize">{t.taxpayer_type}</td><td className="font-mono">{t.taxpayer_type === "business" ? t.rc_hint ?? "—" : t.nin_hint ?? "—"}</td><td className="font-mono">{t.phone_hint ?? "—"}</td><td>{t.lga}</td>
                <td className="text-right"><Button size="sm" variant="outline" onClick={() => open(t)}><Eye className="h-3.5 w-3.5" /> Full view</Button></td></tr>
            ))}
          </DataTable>
        )}
      </Panel>
      {shown && (
        <Panel title={`Full record — ${shown.tin}`} className="mt-5" actions={<Button size="sm" variant="ghost" onClick={() => setShown(null)}><Lock className="h-3.5 w-3.5" /> Re-mask</Button>}>
          <dl className="grid gap-4 sm:grid-cols-3 text-sm">{Object.entries(shown.values).map(([k, v]) => <div key={k}><dt className="text-xs uppercase text-muted-foreground">{FIELD_LABEL[k as RevealField] ?? k}</dt><dd className="font-mono">{v ?? "Not on file"}</dd></div>)}</dl>
          <p className="mt-4 text-xs text-muted-foreground">Access logged · Purpose: {shown.purpose} · Visible to the taxpayer in their Privacy Center.</p>
        </Panel>
      )}
      <Dialog open={!!target} onOpenChange={() => setTarget(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>State purpose of access</DialogTitle><DialogDescription>NDPA 2023 requires a lawful, specific purpose. This access will be recorded in the audit log and shown to {target?.display_name} by role and purpose.</DialogDescription></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5"><Label htmlFor="purpose">Purpose of access</Label>
              <Select value={purpose} onValueChange={(v) => setPurpose(v as RevealPurpose)}><SelectTrigger id="purpose"><SelectValue placeholder="Select a purpose" /></SelectTrigger><SelectContent>{REVEAL_PURPOSES.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent></Select>
              {errors["purpose"] && <p role="alert" className="text-xs text-destructive">{errors["purpose"]}</p>}
            </div>
            <div className="space-y-1.5"><Label htmlFor="case-ref">Case reference</Label>
              <Input id="case-ref" value={caseRef} onChange={(e) => setCaseRef(e.target.value)} placeholder="Return, assessment, ticket or court reference" maxLength={40} />
              {errors["caseRef"] && <p role="alert" className="text-xs text-destructive">{errors["caseRef"]}</p>}
            </div>
            <fieldset className="space-y-2"><legend className="text-sm font-medium">Details to reveal</legend>
              <div className="grid grid-cols-2 gap-2">{(Object.keys(FIELD_LABEL) as RevealField[]).filter((f) => f !== "rc" || target?.taxpayer_type === "business").map((f) => (
                <label key={f} className="flex items-center gap-2 text-sm"><Checkbox checked={fields.includes(f)} onCheckedChange={() => toggle(f)} />{FIELD_LABEL[f]}</label>
              ))}</div>
              {errors["fields"] && <p role="alert" className="text-xs text-destructive">{errors["fields"]}</p>}
            </fieldset>
          </div>
          <DialogFooter><Button disabled={!purpose || !caseRef.trim() || fields.length === 0 || busy} onClick={() => void reveal()}>{busy ? "Revealing…" : "Reveal full details"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
