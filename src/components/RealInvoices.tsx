import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Download, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, EmptyState, PageHeader, Panel, StatusBadge } from "@/components/shared";
import { Pager } from "@/components/admin/ops/common";
import { formatKobo } from "@/lib/format";
import { savePdf } from "@/lib/download";
import { useMdaTree } from "@/features/admin-ops";
import {
  createMyInvoice, fetchMyInvoice, invoiceMessage, payMyInvoice, settledPayment, useMyInvoices, type InvoiceFilter, type MyInvoice,
} from "@/features/invoices";
import { fetchReceipt, verifyPayment, type Method } from "@/features/payments";
import { nairaToKobo } from "../../supabase/functions/_shared/filing.ts";
import { issuerLabel } from "../../supabase/functions/_shared/revenue.ts";

const METHODS: [Method, string][] = [["card", "Card"], ["bank_transfer", "Bank transfer"], ["ussd", "USSD"]];
const STATUS: Record<string, string> = { unpaid: "Unpaid", paid: "Paid", cancelled: "Cancelled" };
const day = (iso: string) => iso.slice(0, 10);

/** The taxpayer's own invoices (individual or corporate): raise one from the MDA catalogue, pay it, download the receipt [FR-PAY-01..04, UC-05]. */
export function RealInvoices() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<InvoiceFilter>("all");
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<MyInvoice | null>(null);
  const [creating, setCreating] = useState(false);
  const { data, isLoading, isError } = useMyInvoices(tab, page);

  // Back from Paystack: the URL says which payment to check, and the server asks Paystack. The URL proves nothing.
  useEffect(() => {
    const ref = new URLSearchParams(window.location.search).get("reference");
    if (!ref || !/^GIRS-PAY-\d{8}$/.test(ref)) return;
    window.history.replaceState({}, "", window.location.pathname);
    void (async () => {
      const r = await verifyPayment(ref);
      if (!r.ok) return void toast.error(invoiceMessage(r.error));
      if (r.status === "paid") toast.success("Payment received", { description: "Open the invoice to download your receipt." });
      else if (r.status === "failed") toast.error("The payment did not go through. You have not been charged.");
      else toast("Waiting for confirmation", { description: "This can take a minute. Refresh to check again." });
      void qc.invalidateQueries({ queryKey: ["invoices"] });
      void qc.invalidateQueries({ queryKey: ["payments"] });
    })();
  }, [qc]);

  const created = async (id: string) => {
    setCreating(false); setTab("all"); setPage(0);
    void qc.invalidateQueries({ queryKey: ["invoices"] });
    setOpen(await fetchMyInvoice(id)); // straight to payment
  };

  return (
    <>
      <PageHeader title="Invoices" desc="Create an invoice for a government fee, pay it and download the receipt. Tax assessments are under Payments."
        actions={<Button onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> Create invoice</Button>} />
      <Panel>
        <Tabs value={tab} onValueChange={(v) => { setTab(v as InvoiceFilter); setPage(0); }}>
          <TabsList><TabsTrigger value="all">All</TabsTrigger><TabsTrigger value="unpaid">Unpaid</TabsTrigger><TabsTrigger value="paid">Paid</TabsTrigger></TabsList>
          <TabsContent value={tab} className="mt-4">
          {isError ? <EmptyState title="Invoices are unavailable" desc="Please try again in a moment." />
            : isLoading ? <p className="text-sm text-muted-foreground">Loading…</p>
            : !data || data.rows.length === 0 ? <EmptyState title="No invoices found" desc={tab === "all" ? "Create an invoice to pay a government fee." : "Nothing matches this filter."} />
            : (
              <>
                <DataTable head={["Invoice", "For", "Amount", "Due", "Status", ""]}>
                  {data.rows.map((r) => (
                    <tr key={r.id}><td className="font-mono text-xs">{r.reference}</td><td className="max-w-[20rem]">{r.description}</td><td className="font-medium">{formatKobo(r.amount_kobo)}</td><td>{day(r.due_date)}</td>
                      <td><StatusBadge status={STATUS[r.status] ?? r.status} /></td>
                      <td className="text-right"><Button size="sm" variant="outline" aria-label={`${r.status === "unpaid" ? "View or pay" : "View"} ${r.reference}`} onClick={() => setOpen(r)}>{r.status === "unpaid" ? "View / pay" : "View"}</Button></td></tr>
                  ))}
                </DataTable>
                <Pager page={page} total={data.total} onPage={setPage} />
              </>
            )}
          </TabsContent>
        </Tabs>
      </Panel>
      <InvoiceDialog invoice={open} onClose={() => setOpen(null)} />
      {creating && <CreateDialog onClose={() => setCreating(false)} onCreated={(id) => void created(id)} />}
    </>
  );
}

function InvoiceDialog({ invoice, onClose }: { invoice: MyInvoice | null; onClose: () => void }) {
  const [method, setMethod] = useState<Method>("card");
  const [busy, setBusy] = useState(false);
  const settled = invoice && settledPayment(invoice);

  const pay = async () => {
    if (!invoice) return;
    setBusy(true);
    const r = await payMyInvoice(invoice.id, method);
    if (!r.ok) { setBusy(false); return void toast.error(invoiceMessage(r.error)); }
    window.location.assign(r.authorizationUrl); // hosted checkout: card details never reach this site
  };
  const receipt = async () => {
    if (!settled) return;
    const r = await fetchReceipt(settled.id);
    if (!r.ok) return void toast.error(invoiceMessage(r.error));
    savePdf(r.filename, r.pdfBase64);
  };

  const rows: [string, string][] = invoice ? [
    ["MDA", invoice.mda_name], ["Revenue head / sub-head", `${invoice.head_name} › ${invoice.subhead_name}`],
    ["Issued by", issuerLabel({ source: invoice.source, savedName: invoice.issued_by_name })], ["Raised", day(invoice.created_at)],
    ["Due", day(invoice.due_date)], ...(settled?.receipt_no ? [["Receipt", settled.receipt_no] as [string, string]] : []),
  ] : [];

  return (
    <Dialog open={!!invoice} onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">Invoice {invoice?.reference} {invoice && <StatusBadge status={STATUS[invoice.status] ?? invoice.status} />}</DialogTitle>
          <DialogDescription>{invoice?.description}</DialogDescription>
        </DialogHeader>
        {invoice && (
          <>
            <p className="num text-2xl font-semibold">{formatKobo(invoice.amount_kobo)}</p>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
              {rows.map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="font-medium">{v}</dd></div>)}
              {invoice.note && <div className="col-span-2"><dt className="text-xs text-muted-foreground">Note</dt><dd className="whitespace-pre-wrap">{invoice.note}</dd></div>}
            </dl>
            <DialogFooter className="gap-2">
              {settled && <Button variant="outline" onClick={() => void receipt()}><Download className="h-4 w-4" /> Download receipt</Button>}
              {invoice.status === "unpaid" && <>
                <Select value={method} onValueChange={(v) => setMethod(v as Method)}><SelectTrigger aria-label="Payment method" className="sm:w-44"><SelectValue /></SelectTrigger><SelectContent>{METHODS.map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select>
                <Button disabled={busy} onClick={() => void pay()}>{busy ? "Redirecting…" : "Pay now"}</Button>
              </>}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function CreateDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const { data: tree, isError } = useMdaTree();
  const [mdaId, setMdaId] = useState("");
  const [headId, setHeadId] = useState("");
  const [subId, setSubId] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [due, setDue] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const mdas = (tree ?? []).filter((m) => m.active);
  const heads = mdas.find((m) => m.id === mdaId)?.heads.filter((h) => h.active) ?? [];
  const subs = heads.find((h) => h.id === headId)?.subheads.filter((s) => s.active) ?? [];
  const sub = subs.find((s) => s.id === subId);
  const limits = sub?.amount_type === "variable" ? [
    ...(sub.min_amount_kobo != null ? [`from ${formatKobo(sub.min_amount_kobo)}`] : []), ...(sub.max_amount_kobo != null ? [`up to ${formatKobo(sub.max_amount_kobo)}`] : []),
  ].join(" ") : "";

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const e: Record<string, string> = {};
    if (!sub) e["subheadId"] = "Choose what the invoice is for";
    const kobo = sub?.amount_type === "variable" && amount.trim() ? nairaToKobo(amount) : null;
    if (sub?.amount_type === "variable" && !kobo) e["amountKobo"] = "Enter the amount";
    if (!sub || Object.keys(e).length) return void setErrors(e);
    setBusy(true); setErrors({});
    const r = await createMyInvoice({ subheadId: sub.id, ...(kobo ? { amountKobo: kobo } : {}), ...(note.trim() ? { note: note.trim() } : {}), ...(due ? { dueDate: due } : {}) });
    setBusy(false);
    if (!r.ok) {
      if (r.error === "validation" && r["fields"]) return void setErrors(r["fields"] as Record<string, string>);
      if (r.error === "amount_out_of_range" || r.error === "invalid_amount") return void setErrors({ amountKobo: invoiceMessage(r.error) });
      return void toast.error(invoiceMessage(r.error));
    }
    toast.success(`Invoice ${r.invoice.reference} created`);
    onCreated(r.invoice.id);
  };
  const err = (k: string) => (errors[k] ? <p role="alert" className="text-xs text-destructive">{errors[k]}</p> : null);

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-auto">
        <DialogHeader><DialogTitle>Create invoice</DialogTitle><DialogDescription>Choose what you want to pay for. The invoice is raised in your name and you can pay it straight away.</DialogDescription></DialogHeader>
        <form className="space-y-4" onSubmit={(e) => void submit(e)}>
          {isError && <p role="alert" className="text-sm text-destructive">The list of fees could not be loaded. Please try again in a moment.</p>}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5"><Label htmlFor="ti-mda">MDA</Label><Select value={mdaId} onValueChange={(v) => { setMdaId(v); setHeadId(""); setSubId(""); }}><SelectTrigger id="ti-mda"><SelectValue placeholder="Select" /></SelectTrigger><SelectContent>{mdas.map((m) => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}</SelectContent></Select></div>
            <div className="space-y-1.5"><Label htmlFor="ti-head">Revenue head</Label><Select value={headId} disabled={!mdaId} onValueChange={(v) => { setHeadId(v); setSubId(""); }}><SelectTrigger id="ti-head"><SelectValue placeholder="Select" /></SelectTrigger><SelectContent>{heads.map((h) => <SelectItem key={h.id} value={h.id}>{h.name}</SelectItem>)}</SelectContent></Select></div>
            <div className="space-y-1.5"><Label htmlFor="ti-sub">Sub-head</Label><Select value={subId} disabled={!headId} onValueChange={setSubId}><SelectTrigger id="ti-sub"><SelectValue placeholder="Select" /></SelectTrigger><SelectContent>{subs.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent></Select></div>
          </div>
          {err("subheadId")}
          {sub && (sub.amount_type === "fixed"
            ? <p className="rounded-md bg-muted px-3 py-2 text-sm">Fixed amount: <b className="num">{formatKobo(sub.fixed_amount_kobo ?? 0)}</b></p>
            : <div className="space-y-1.5"><Label htmlFor="ti-amt">Amount (₦)</Label><Input id="ti-amt" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />{limits && <p className="text-xs text-muted-foreground">Allowed: {limits}</p>}{err("amountKobo")}</div>)}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="ti-due">Due date (optional)</Label><Input id="ti-due" type="date" value={due} onChange={(e) => setDue(e.target.value)} />{err("dueDate")}<p className="text-xs text-muted-foreground">Defaults to 30 days from today.</p></div>
            <div className="space-y-1.5"><Label htmlFor="ti-note">Note (optional)</Label><Textarea id="ti-note" rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          </div>
          <DialogFooter><Button type="submit" disabled={busy}>{busy ? "Creating…" : "Create invoice"}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
