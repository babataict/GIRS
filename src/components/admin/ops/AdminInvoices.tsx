import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Download, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, EmptyState, PageHeader, Panel, StatusBadge } from "@/components/shared";
import { formatKobo } from "@/lib/format";
import { savePdf } from "@/lib/download";
import { useDebounced } from "@/lib/use-debounced";
import { nairaToKobo } from "../../../../supabase/functions/_shared/filing.ts";
import {
  adminPay, adminReceipt, adminRevenue, adminVerify, opsMessage, TAX_STATUS_LABEL, useAdminInvoices, useAdminTaxpayers, useCan, useMdaTree, type Subhead,
} from "@/features/admin-ops";
import type { Method } from "@/features/payments";
import { Pager } from "./common";
import { day, dateTime } from "./format";

type Row = NonNullable<ReturnType<typeof useAdminInvoices>["data"]>["rows"][number];
const METHODS: [Method, string][] = [["card", "Card"], ["bank_transfer", "Bank transfer"], ["ussd", "USSD"]];

/** Every invoice (assessments and MDA fees): search, filter by paid or unpaid, view, pay and download receipts. */
export function AdminInvoices() {
  const qc = useQueryClient();
  const can = useCan();
  const [tab, setTab] = useState<"all" | "unpaid" | "paid">("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<Row | null>(null);
  const [creating, setCreating] = useState(false);
  const [payFor, setPayFor] = useState<NewInvoice | null>(null);
  const q = useDebounced(search.trim(), 300);
  const { data, isLoading, isError } = useAdminInvoices({ status: tab, search: q, page });
  const refresh = () => void qc.invalidateQueries({ queryKey: ["admin-ops"] });

  // Back from Paystack: the URL names the payment and the server asks Paystack. The URL proves nothing by itself.
  useEffect(() => {
    const ref = new URLSearchParams(window.location.search).get("reference");
    if (!ref || !/^GIRS-PAY-\d{8}$/.test(ref)) return;
    window.history.replaceState({}, "", window.location.pathname);
    void (async () => {
      const r = await adminVerify(ref);
      if (!r.ok) return void toast.error(opsMessage(r.error));
      if (r.status === "paid") toast.success("Payment received", { description: "The invoice is now marked paid and its receipt is available." });
      else if (r.status === "failed") toast.error("The payment did not go through.");
      else toast("Waiting for confirmation", { description: "Refresh in a minute to check again." });
      void qc.invalidateQueries({ queryKey: ["admin-ops"] });
    })();
  }, [qc]);

  return (
    <>
      <PageHeader eyebrow="System administration" title="Invoices" desc="Every invoice raised: assessments issued to taxpayers and fees from the MDA catalogue."
        actions={can("invoices.create") ? <Button onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> Create invoice</Button> : undefined} />
      <Panel>
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Tabs value={tab} onValueChange={(v) => { setTab(v as typeof tab); setPage(0); }}>
            <TabsList><TabsTrigger value="all">All</TabsTrigger><TabsTrigger value="unpaid">Unpaid</TabsTrigger><TabsTrigger value="paid">Paid</TabsTrigger></TabsList>
          </Tabs>
          <div className="relative sm:w-80"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden /><Input aria-label="Search invoices" className="pl-9" placeholder="Invoice no., taxpayer, TIN or item" value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} maxLength={60} /></div>
        </div>
        {isError ? <EmptyState title="Invoices are unavailable" desc="Please try again in a moment." /> : isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : !data || data.rows.length === 0 ? <EmptyState title="No invoices found" desc={tab === "all" ? "Create one, or wait for assessments to be issued." : "Nothing matches this filter."} /> : (
          <>
            <DataTable head={["Invoice", "Taxpayer", "For", "Amount", "Due", "Status", ""]}>
              {data.rows.map((r) => (
                <tr key={`${r.kind}-${r.id}`}><td className="font-mono text-xs">{r.reference}</td>
                  <td><span className="font-medium">{r.taxpayer_name}</span><span className="block font-mono text-[11px] text-muted-foreground">{r.tin}</span></td>
                  <td className="max-w-[18rem]">{r.description}</td><td className="font-medium">{formatKobo(r.amount_kobo)}</td><td>{day(r.due_date)}</td>
                  <td><StatusBadge status={TAX_STATUS_LABEL[r.status] ?? r.status} /></td>
                  <td className="whitespace-nowrap text-right"><Button size="sm" variant="outline" onClick={() => setOpen(r)}>View</Button></td></tr>
              ))}
            </DataTable>
            <Pager page={page} total={data.total} onPage={setPage} />
          </>
        )}
      </Panel>
      <InvoiceDialog row={open} onClose={() => setOpen(null)} onChanged={() => { refresh(); setOpen(null); }} />
      <CreateInvoiceDialog open={creating} onClose={() => setCreating(false)} onCreated={(inv) => { setCreating(false); refresh(); setPayFor(inv); }} />
      <PayNowDialog invoice={payFor} onClose={() => setPayFor(null)} />
    </>
  );
}

function InvoiceDialog({ row, onClose, onChanged }: { row: Row | null; onClose: () => void; onChanged: () => void }) {
  const can = useCan();
  const [method, setMethod] = useState<Method>("card");
  const [busy, setBusy] = useState(false);
  const pay = async () => {
    if (!row) return;
    setBusy(true);
    const r = await adminPay(row.kind === "assessment" ? "assessment" : "revenue", row.id, method);
    if (!r.ok) { setBusy(false); return void toast.error(opsMessage(r.error)); }
    window.location.assign(r.authorizationUrl); // hosted checkout: card details never reach this site
  };
  const receipt = async () => {
    if (!row?.payment_id) return;
    const r = await adminReceipt(row.payment_id);
    if (!r.ok) return void toast.error(opsMessage(r.error));
    savePdf(r.filename, r.pdfBase64);
  };
  const cancel = async () => {
    if (!row) return;
    const r = await adminRevenue("invoice-cancel", { invoiceId: row.id });
    if (!r.ok) return void toast.error(opsMessage(r.error));
    toast.success("Invoice cancelled"); onChanged();
  };
  const unpaid = row?.status === "unpaid";
  return (
    <Dialog open={!!row} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">Invoice {row?.reference} {row && <StatusBadge status={TAX_STATUS_LABEL[row.status] ?? row.status} />}</DialogTitle>
          <DialogDescription>{row?.description}</DialogDescription>
        </DialogHeader>
        {row && (
          <>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
              <div><dt className="text-xs text-muted-foreground">Taxpayer</dt><dd className="font-medium">{row.taxpayer_name}</dd></div>
              <div><dt className="text-xs text-muted-foreground">TIN</dt><dd className="font-mono">{row.tin}</dd></div>
              <div><dt className="text-xs text-muted-foreground">MDA</dt><dd>{row.mda_name}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Revenue head / sub-head</dt><dd>{row.head_name} › {row.subhead_name}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Amount</dt><dd className="num text-lg font-semibold">{formatKobo(row.amount_kobo)}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Due</dt><dd>{day(row.due_date)}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Raised</dt><dd>{day(row.created_at)}</dd></div>
              {row.paid_at && <div><dt className="text-xs text-muted-foreground">Paid</dt><dd>{dateTime(row.paid_at)}</dd></div>}
              {row.receipt_no && <div><dt className="text-xs text-muted-foreground">Receipt</dt><dd className="font-mono">{row.receipt_no}</dd></div>}
              {row.payment_ref && <div><dt className="text-xs text-muted-foreground">Payment reference</dt><dd className="font-mono">{row.payment_ref}</dd></div>}
              {row.note && <div className="col-span-2"><dt className="text-xs text-muted-foreground">Note</dt><dd className="whitespace-pre-wrap">{row.note}</dd></div>}
            </dl>
            {unpaid && !row.payable && <p role="status" className="rounded-md bg-muted p-3 text-sm text-muted-foreground">This assessment is under objection and cannot be paid until the objection is decided.</p>}
            <DialogFooter className="items-center gap-2 sm:justify-between">
              <div>{row.kind === "revenue" && unpaid && can("invoices.cancel") && <Button variant="ghost" onClick={() => void cancel()}>Cancel invoice</Button>}</div>
              <div className="flex flex-wrap items-center gap-2">
                {row.status === "paid" && row.payment_id && <Button variant="outline" onClick={() => void receipt()}><Download className="h-4 w-4" /> Download receipt</Button>}
                {unpaid && row.payable && can("invoices.pay") && <>
                  <Select value={method} onValueChange={(v) => setMethod(v as Method)}><SelectTrigger aria-label="Payment method" className="w-40"><SelectValue /></SelectTrigger><SelectContent>{METHODS.map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select>
                  <Button disabled={busy} onClick={() => void pay()}>{busy ? "Opening…" : "Pay now"}</Button></>}
              </div>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

type NewInvoice = { id: string; reference: string; amountKobo: number; taxpayerName: string; description: string };

/** Shown right after an invoice is created: go straight to payment, or leave it unpaid. */
function PayNowDialog({ invoice, onClose }: { invoice: NewInvoice | null; onClose: () => void }) {
  const [method, setMethod] = useState<Method>("card");
  const [busy, setBusy] = useState(false);
  const pay = async () => {
    if (!invoice) return;
    setBusy(true);
    const r = await adminPay("revenue", invoice.id, method);
    if (!r.ok) { setBusy(false); return void toast.error(opsMessage(r.error)); }
    window.location.assign(r.authorizationUrl); // hosted checkout: card details never reach this site
  };
  return (
    <Dialog open={!!invoice} onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Complete payment</DialogTitle>
          <DialogDescription>Invoice {invoice?.reference} has been created for {invoice?.taxpayerName}. Pay it now, or cancel to leave it unpaid.</DialogDescription>
        </DialogHeader>
        {invoice && (
          <div className="space-y-4">
            <div className="rounded-md bg-muted px-4 py-3"><p className="text-sm">{invoice.description}</p><p className="num mt-1 text-2xl font-semibold">{formatKobo(invoice.amountKobo)}</p></div>
            <div className="space-y-1.5"><Label htmlFor="pn-method">Payment method</Label>
              <Select value={method} onValueChange={(v) => setMethod(v as Method)}><SelectTrigger id="pn-method"><SelectValue /></SelectTrigger><SelectContent>{METHODS.map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select></div>
          </div>
        )}
        <DialogFooter className="gap-2">
          <Button variant="ghost" disabled={busy} onClick={onClose}>Cancel</Button>
          <Button disabled={busy} onClick={() => void pay()}>{busy ? "Opening…" : "Pay now"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CreateInvoiceDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (inv: NewInvoice) => void }) {
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim(), 300);
  const { data: found } = useAdminTaxpayers({ search: q, type: "all", status: "active", page: 0 });
  const { data: tree } = useMdaTree();
  const [taxpayer, setTaxpayer] = useState<{ id: string; name: string; tin: string } | null>(null);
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
  const sub: Subhead | undefined = subs.find((s) => s.id === subId);
  const reset = () => { setSearch(""); setTaxpayer(null); setMdaId(""); setHeadId(""); setSubId(""); setAmount(""); setNote(""); setDue(""); setErrors({}); };

  const submit = async () => {
    const e: Record<string, string> = {};
    if (!taxpayer) e["taxpayerId"] = "Choose a taxpayer";
    if (!sub) e["subheadId"] = "Choose what the invoice is for";
    let kobo: number | null = null;
    if (sub?.amount_type === "variable") { kobo = amount.trim() ? nairaToKobo(amount) : null; if (!kobo) e["amountKobo"] = "Enter the amount"; }
    if (Object.keys(e).length) return void setErrors(e);
    setBusy(true); setErrors({});
    const r = await adminRevenue<{ invoice: { id: string; reference: string } }>("invoice-create", { taxpayerId: taxpayer!.id, subheadId: sub!.id, ...(kobo ? { amountKobo: kobo } : {}), note: note.trim(), ...(due ? { dueDate: due } : {}) });
    setBusy(false);
    if (!r.ok) {
      if (r.error === "validation" && r["fields"]) return void setErrors(r["fields"] as Record<string, string>);
      return void toast.error(opsMessage(r.error));
    }
    toast.success(`Invoice ${r.invoice.reference} created`);
    const inv: NewInvoice = { id: r.invoice.id, reference: r.invoice.reference, amountKobo: sub!.amount_type === "fixed" ? (sub!.fixed_amount_kobo ?? 0) : (kobo ?? 0), taxpayerName: taxpayer!.name, description: `${sub!.name} · ${heads.find((h) => h.id === headId)?.name ?? ""}` };
    reset(); onCreated(inv);
  };
  const err = (k: string) => (errors[k] ? <p role="alert" className="text-xs text-destructive">{errors[k]}</p> : null);
  const range = sub && sub.amount_type === "variable" && (sub.min_amount_kobo != null || sub.max_amount_kobo != null)
    ? `Allowed: ${sub.min_amount_kobo != null ? formatKobo(sub.min_amount_kobo) : "any"} to ${sub.max_amount_kobo != null ? formatKobo(sub.max_amount_kobo) : "any"}` : null;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { reset(); onClose(); } }}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-auto">
        <DialogHeader><DialogTitle>Create invoice</DialogTitle><DialogDescription>Raise an invoice for a taxpayer from the MDA catalogue. The taxpayer is told about it.</DialogDescription></DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="inv-tp">Taxpayer</Label>
            {taxpayer ? (
              <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm"><span><b>{taxpayer.name}</b> <span className="ml-1 font-mono text-xs text-muted-foreground">{taxpayer.tin}</span></span><Button size="sm" variant="ghost" onClick={() => setTaxpayer(null)}>Change</Button></div>
            ) : (
              <>
                <Input id="inv-tp" placeholder="Search by name or TIN" value={search} onChange={(e) => setSearch(e.target.value)} maxLength={60} />
                {q && <ul className="max-h-40 divide-y overflow-auto rounded-md border text-sm">{(found?.rows ?? []).length === 0 ? <li className="px-3 py-2 text-muted-foreground">No active taxpayer found</li> : found!.rows.slice(0, 8).map((t) => (
                  <li key={t.id}><button type="button" className="flex w-full items-center justify-between px-3 py-2 text-left hover:bg-muted" onClick={() => setTaxpayer({ id: t.id, name: t.display_name, tin: t.tin })}><span className="font-medium">{t.display_name}</span><span className="font-mono text-xs text-muted-foreground">{t.tin}</span></button></li>))}</ul>}
              </>
            )}
            {err("taxpayerId")}
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5"><Label htmlFor="inv-mda">MDA</Label><Select value={mdaId} onValueChange={(v) => { setMdaId(v); setHeadId(""); setSubId(""); }}><SelectTrigger id="inv-mda"><SelectValue placeholder="Select" /></SelectTrigger><SelectContent>{mdas.map((m) => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}</SelectContent></Select></div>
            <div className="space-y-1.5"><Label htmlFor="inv-head">Revenue head</Label><Select value={headId} disabled={!mdaId} onValueChange={(v) => { setHeadId(v); setSubId(""); }}><SelectTrigger id="inv-head"><SelectValue placeholder="Select" /></SelectTrigger><SelectContent>{heads.map((h) => <SelectItem key={h.id} value={h.id}>{h.name}</SelectItem>)}</SelectContent></Select></div>
            <div className="space-y-1.5"><Label htmlFor="inv-sub">Sub-head</Label><Select value={subId} disabled={!headId} onValueChange={setSubId}><SelectTrigger id="inv-sub"><SelectValue placeholder="Select" /></SelectTrigger><SelectContent>{subs.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent></Select></div>
          </div>
          {err("subheadId")}
          {sub && (sub.amount_type === "fixed"
            ? <p className="rounded-md bg-muted px-3 py-2 text-sm">Fixed amount: <b className="num">{formatKobo(sub.fixed_amount_kobo ?? 0)}</b></p>
            : <div className="space-y-1.5"><Label htmlFor="inv-amt">Amount (₦)</Label><Input id="inv-amt" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />{range && <p className="text-xs text-muted-foreground">{range}</p>}{err("amountKobo")}</div>)}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="inv-due">Due date (optional)</Label><Input id="inv-due" type="date" value={due} onChange={(e) => setDue(e.target.value)} />{err("dueDate")}<p className="text-xs text-muted-foreground">Defaults to 30 days from today.</p></div>
            <div className="space-y-1.5"><Label htmlFor="inv-note">Note (optional)</Label><Textarea id="inv-note" rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          </div>
        </div>
        <DialogFooter><Button disabled={busy} onClick={() => void submit()}>{busy ? "Creating…" : "Create invoice"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
