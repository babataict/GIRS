import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Label } from "@/components/ui/label";
import { Pencil, Search, ShieldCheck } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, EmptyState, PageHeader, Panel, StatusBadge } from "@/components/shared";
import { formatKobo } from "@/lib/format";
import { useDebounced } from "@/lib/use-debounced";
import { adminTaxpayerUpdate, opsMessage, TAX_STATUS_LABEL, TYPE_LABEL, useAdminTaxpayerDetail, useAdminTaxpayers, useCan } from "@/features/admin-ops";
import { GOMBE_LGAS } from "../../../../supabase/functions/_shared/registration.ts";
import { Pager } from "./common";
import { day, dateTime } from "./format";

/** Admin view of every registered taxpayer, individual or corporate. Contact details are masked; each opening is logged. */
export function AdminTaxpayers() {
  const [search, setSearch] = useState("");
  const [type, setType] = useState("all");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const q = useDebounced(search.trim(), 300);
  const { data, isLoading, isError } = useAdminTaxpayers({ search: q, type, status, page });
  const filter = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(0); };

  return (
    <>
      <PageHeader eyebrow="System administration" title="Taxpayers" desc="Everyone registered with GIRS, individuals and corporate bodies. Contact details are masked, and each time you open a record it is added to that taxpayer's access history." />
      <Panel>
        <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_11rem_11rem]">
          <div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden /><Input aria-label="Search taxpayers" className="pl-9" placeholder="Search by name or TIN" value={search} onChange={(e) => filter(setSearch)(e.target.value)} maxLength={60} /></div>
          <Select value={type} onValueChange={filter(setType)}><SelectTrigger aria-label="Type"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All types</SelectItem><SelectItem value="individual">Individual</SelectItem><SelectItem value="business">Corporate</SelectItem></SelectContent></Select>
          <Select value={status} onValueChange={filter(setStatus)}><SelectTrigger aria-label="Status"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem>{["active", "pending", "restricted", "closed"].map((s) => <SelectItem key={s} value={s}>{TAX_STATUS_LABEL[s]}</SelectItem>)}</SelectContent></Select>
        </div>
        {isError ? <EmptyState title="The list is unavailable" desc="Please try again in a moment." /> : isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : !data || data.rows.length === 0 ? <EmptyState title="No taxpayers found" desc="Try a different name, TIN or filter." /> : (
          <>
            <DataTable head={["Name", "TIN", "Type", "LGA", "Status", "Registered", "Outstanding", "Paid", ""]}>
              {data.rows.map((t) => (
                <tr key={t.id}><td className="font-medium">{t.display_name}</td><td className="font-mono text-xs">{t.tin}</td><td>{TYPE_LABEL[t.taxpayer_type] ?? t.taxpayer_type}</td><td>{t.lga}</td>
                  <td><StatusBadge status={TAX_STATUS_LABEL[t.status] ?? t.status} /></td><td>{day(t.created_at)}</td>
                  <td className={t.unpaid_kobo > 0 ? "font-medium" : "text-muted-foreground"}>{formatKobo(t.unpaid_kobo)}</td><td>{formatKobo(t.paid_kobo)}</td>
                  <td className="text-right"><Button size="sm" variant="outline" onClick={() => setOpen(t.id)}>View</Button></td></tr>
              ))}
            </DataTable>
            <Pager page={page} total={data.total} onPage={setPage} />
          </>
        )}
      </Panel>
      <TaxpayerDialog id={open} onClose={() => setOpen(null)} />
    </>
  );
}

function TaxpayerDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data: d, isLoading, isError } = useAdminTaxpayerDetail(id);
  const p = d?.profile;
  const mask = (v: string | null) => v ?? "Not provided";
  const canEdit = useCan()("taxpayers.edit");
  const qc = useQueryClient();
  const [edit, setEdit] = useState<{ displayName: string; businessName: string; lga: string; status: string; phone: string; email: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const startEdit = () => { if (p) { setErrors({}); setEdit({ displayName: p.name, businessName: p.businessName ?? "", lga: p.lga, status: p.status, phone: "", email: "" }); } };
  const save = async () => {
    if (!edit || !p || !id) return;
    const fields: Record<string, unknown> = {};
    if (edit.displayName.trim() !== p.name) fields["displayName"] = edit.displayName;
    if (p.type === "business" && edit.businessName.trim() !== (p.businessName ?? "")) fields["businessName"] = edit.businessName;
    if (edit.lga !== p.lga) fields["lga"] = edit.lga;
    if (edit.status !== p.status) fields["status"] = edit.status;
    if (edit.phone.trim()) fields["phone"] = edit.phone;
    if (edit.email.trim()) fields["email"] = edit.email;
    if (Object.keys(fields).length === 0) return void setEdit(null);
    setBusy(true); setErrors({});
    const r = await adminTaxpayerUpdate(id, fields);
    setBusy(false);
    if (!r.ok) {
      if (r["fields"]) setErrors(r["fields"] as Record<string, string>);
      return void toast.error(opsMessage(r.error));
    }
    toast.success("Taxpayer record updated");
    setEdit(null);
    void qc.invalidateQueries({ queryKey: ["admin-ops"] });
  };
  const err = (k: string) => (errors[k] ? <p role="alert" className="text-xs text-destructive">{errors[k]}</p> : null);
  return (
    <Dialog open={!!id} onOpenChange={(o) => { if (!o) { setEdit(null); onClose(); } }}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-auto">
        <DialogHeader>
          <DialogTitle>{p?.name ?? "Taxpayer"}</DialogTitle>
          <DialogDescription>{p ? `${TYPE_LABEL[p.type] ?? p.type} · ${p.lga} · registered ${day(p.registeredAt)}` : "Loading…"}</DialogDescription>
        </DialogHeader>
        {isError && <p role="alert" className="text-sm text-destructive">This record could not be opened.</p>}
        {isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
        {d && p && (
          <div className="space-y-6">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
              <div><dt className="text-xs text-muted-foreground">TIN</dt><dd className="font-mono">{p.tin}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Status</dt><dd><StatusBadge status={TAX_STATUS_LABEL[p.status] ?? p.status} /></dd></div>
              <div><dt className="text-xs text-muted-foreground">LGA</dt><dd>{p.lga}</dd></div>
              {p.type === "business" ? <div><dt className="text-xs text-muted-foreground">RC number</dt><dd className="font-mono">{mask(p.rc)}</dd></div> : <div><dt className="text-xs text-muted-foreground">NIN</dt><dd className="font-mono">{mask(p.nin)}</dd></div>}
              <div><dt className="text-xs text-muted-foreground">Phone</dt><dd className="font-mono">{mask(p.phone)}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Email</dt><dd className="font-mono">{mask(p.email)}</dd></div>
            </dl>
            {canEdit && !edit && <div><Button size="sm" variant="outline" onClick={startEdit}><Pencil className="h-3.5 w-3.5" /> Edit record</Button></div>}
            {edit && (
              <div className="space-y-4 rounded-md border bg-muted/30 p-4">
                <h3 className="text-sm font-semibold">Edit taxpayer record</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5"><Label htmlFor="e-name">{p.type === "business" ? "Contact name" : "Full name"}</Label><Input id="e-name" value={edit.displayName} maxLength={120} onChange={(e) => setEdit({ ...edit, displayName: e.target.value })} />{err("displayName")}</div>
                  {p.type === "business" && <div className="space-y-1.5"><Label htmlFor="e-biz">Business name</Label><Input id="e-biz" value={edit.businessName} maxLength={150} onChange={(e) => setEdit({ ...edit, businessName: e.target.value })} />{err("businessName")}</div>}
                  <div className="space-y-1.5"><Label htmlFor="e-lga">LGA</Label><Select value={edit.lga} onValueChange={(v) => setEdit({ ...edit, lga: v })}><SelectTrigger id="e-lga"><SelectValue /></SelectTrigger><SelectContent>{GOMBE_LGAS.map((l) => <SelectItem key={l} value={l}>{l}</SelectItem>)}</SelectContent></Select>{err("lga")}</div>
                  <div className="space-y-1.5"><Label htmlFor="e-status">Status</Label><Select value={edit.status} onValueChange={(v) => setEdit({ ...edit, status: v })}><SelectTrigger id="e-status"><SelectValue /></SelectTrigger><SelectContent>{["active", "restricted", "closed"].map((x) => <SelectItem key={x} value={x}>{TAX_STATUS_LABEL[x]}</SelectItem>)}</SelectContent></Select>{err("status")}</div>
                  <div className="space-y-1.5"><Label htmlFor="e-phone">New phone number</Label><Input id="e-phone" inputMode="tel" placeholder={`Now ${mask(p.phone)}. Leave blank to keep`} value={edit.phone} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} />{err("phone")}</div>
                  <div className="space-y-1.5"><Label htmlFor="e-email">New email</Label><Input id="e-email" type="email" placeholder={`Now ${mask(p.email)}. Leave blank to keep`} value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} />{err("email")}</div>
                </div>
                {err("form")}
                <div className="flex gap-2"><Button size="sm" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save changes"}</Button><Button size="sm" variant="ghost" disabled={busy} onClick={() => setEdit(null)}>Cancel</Button></div>
                <p className="text-xs text-muted-foreground">NIN, BVN and RC numbers cannot be changed here. The change is recorded in the audit log under your name.</p>
              </div>
            )}
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><ShieldCheck className="h-3.5 w-3.5" aria-hidden /> Identifiers stay masked. Full values can only be revealed by a tax officer with a purpose, and are logged.</p>

            <div className="grid gap-3 sm:grid-cols-4">
              {[["Returns filed", String(d.stats.returns)], ["Assessments", String(d.stats.assessments)], ["Outstanding", formatKobo(d.stats.unpaidKobo)], ["Paid to date", formatKobo(d.stats.paidKobo)]].map(([k, v]) => (
                <div key={k} className="rounded-md border p-3"><p className="eyebrow">{k}</p><p className="num mt-1 text-lg font-semibold">{v}</p></div>
              ))}
            </div>

            <div>
              <h3 className="mb-2 text-sm font-semibold">Recent invoices</h3>
              {d.invoices.length === 0 ? <p className="text-sm text-muted-foreground">No invoices yet.</p> : (
                <DataTable head={["Invoice", "For", "Amount", "Status", "Date"]}>{d.invoices.map((i) => <tr key={i.reference}><td className="font-mono text-xs">{i.reference}</td><td>{i.description}</td><td>{formatKobo(i.amount_kobo)}</td><td><StatusBadge status={TAX_STATUS_LABEL[i.status] ?? i.status} /></td><td>{day(i.created_at)}</td></tr>)}</DataTable>
              )}
            </div>
            <div>
              <h3 className="mb-2 text-sm font-semibold">Recent payments</h3>
              {d.payments.length === 0 ? <p className="text-sm text-muted-foreground">No payments yet.</p> : (
                <DataTable head={["Reference", "Receipt", "Amount", "Method", "Status", "Date"]}>{d.payments.map((x) => <tr key={x.reference}><td className="font-mono text-xs">{x.reference}</td><td className="font-mono text-xs">{x.receipt_no ?? "—"}</td><td>{formatKobo(x.amount_kobo)}</td><td className="capitalize">{x.method.replace("_", " ")}</td><td><StatusBadge status={TAX_STATUS_LABEL[x.status] ?? x.status} /></td><td>{dateTime(x.occurred_at)}</td></tr>)}</DataTable>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
