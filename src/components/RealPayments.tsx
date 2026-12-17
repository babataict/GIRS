import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Building, CreditCard, Download, Hash, Lock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, EmptyState, EncryptedBadge, PageHeader, Panel, StatusBadge } from "@/components/shared";
import { formatKobo } from "@/lib/format";
import { savePdf } from "@/lib/download";
import { cn } from "@/lib/utils";
import { useMyAssessments } from "@/features/casework";
import { fetchReceipt, paymentMessage, startPayment, useMyPayments, verifyPayment, type Method } from "@/features/payments";

const TAX_NAME: Record<string, string> = { paye: "PAYE", da: "Direct Assessment", wht: "Withholding Tax", dl: "Development Levy", bpl: "Business Premises Levy" };
const METHODS = [["card", CreditCard, "Card"], ["bank_transfer", Building, "Bank transfer"], ["ussd", Hash, "USSD"]] as const;
const LABEL: Record<string, string> = { paid: "Paid", pending: "Pending", failed: "Failed" };

/** Real-mode payments: Paystack hosted checkout, server-side confirmation, receipts [FR-PAY-01..04, UC-05]. */
export function RealPayments() {
  const qc = useQueryClient();
  const { data: assessments } = useMyAssessments();
  const { data: payments } = useMyPayments();
  const open = (assessments ?? []).filter((a) => a.status === "assessed" && a.amount_kobo > 0);
  const [asm, setAsm] = useState("");
  const [method, setMethod] = useState<Method>("card");
  const [busy, setBusy] = useState(false);
  const sel = open.find((a) => a.id === asm) ?? open[0];

  // Back from Paystack: the URL says which payment to check, and the server asks Paystack. The URL proves nothing.
  useEffect(() => {
    const ref = new URLSearchParams(window.location.search).get("reference");
    if (!ref || !/^GIRS-PAY-\d{8}$/.test(ref)) return;
    window.history.replaceState({}, "", window.location.pathname);
    void (async () => {
      const r = await verifyPayment(ref);
      if (!r.ok) return void toast.error(paymentMessage(r.error));
      if (r.status === "paid") toast.success("Payment received", { description: "Your receipt is in the list below." });
      else if (r.status === "failed") toast.error("The payment did not go through. You have not been charged.");
      else toast("Waiting for confirmation", { description: "This can take a minute. Refresh to check again." });
      void qc.invalidateQueries({ queryKey: ["payments"] });
      void qc.invalidateQueries({ queryKey: ["casework", "my-assessments"] });
    })();
  }, [qc]);

  const pay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sel) return;
    setBusy(true);
    const r = await startPayment(sel.id, method);
    if (!r.ok) { setBusy(false); return void toast.error(paymentMessage(r.error)); }
    window.location.assign(r.authorizationUrl); // hosted checkout: card details never reach this site
  };

  const receipt = async (id: string) => {
    const r = await fetchReceipt(id);
    if (!r.ok) return void toast.error(paymentMessage(r.error));
    savePdf(r.filename, r.pdfBase64);
  };

  return (
    <>
      <PageHeader title="Payments" desc="Pay outstanding assessments securely." />
      <div className="grid gap-5 lg:grid-cols-5">
        <Panel title="Make a payment" className="lg:col-span-3" actions={<EncryptedBadge label="Secure checkout by Paystack" />}>
          {!sel ? <EmptyState title="Nothing to pay" desc="Assessments issued to you appear here when they are ready for payment." /> : (
            <form className="space-y-5" onSubmit={(e) => void pay(e)}>
              <div className="space-y-1.5"><Label htmlFor="asm">Assessment</Label>
                <Select value={sel.id} onValueChange={setAsm}><SelectTrigger id="asm"><SelectValue>{sel.reference} · {TAX_NAME[sel.tax_type_id] ?? sel.tax_type_id} · {formatKobo(sel.amount_kobo)}</SelectValue></SelectTrigger><SelectContent>{open.map((a) => <SelectItem key={a.id} value={a.id}>{a.reference} · {TAX_NAME[a.tax_type_id] ?? a.tax_type_id} · {formatKobo(a.amount_kobo)}</SelectItem>)}</SelectContent></Select>
              </div>
              <fieldset><legend className="mb-2 text-sm font-medium">Payment method</legend>
                <div className="grid grid-cols-3 gap-3">{METHODS.map(([k, Icon, l]) => (
                  <button type="button" key={k} aria-pressed={method === k} onClick={() => setMethod(k)} className={cn("flex flex-col items-center gap-2 rounded-md border p-4 text-sm", method === k && "border-primary bg-accent text-accent-foreground")}><Icon className="h-5 w-5" />{l}</button>
                ))}</div>
              </fieldset>
              <p className="text-xs text-muted-foreground">You will be taken to Paystack to complete the payment. We never see or store your card details.</p>
              <div className="flex items-center justify-between border-t pt-4"><div><p className="text-xs text-muted-foreground">Total</p><p className="text-2xl font-bold">{formatKobo(sel.amount_kobo)}</p></div><Button type="submit" size="lg" disabled={busy}><Lock className="h-4 w-4" /> {busy ? "Redirecting…" : "Pay now"}</Button></div>
            </form>
          )}
        </Panel>
        <Panel title="Payment history" className="lg:col-span-2">
          {!payments || payments.length === 0 ? <EmptyState title="No payments yet" /> : (
            <ul className="divide-y">
              {payments.map((p) => (
                <li key={p.id} className="flex items-center gap-3 py-3">
                  <div className="flex-1"><p className="text-sm font-medium">{TAX_NAME[p.assessments?.tax_type_id ?? ""] ?? p.revenue_invoices?.description ?? "Payment"}</p><p className="text-xs text-muted-foreground">{(p.paid_at ?? p.created_at).slice(0, 10)} · {p.method.replace("_", " ")}</p></div>
                  <div className="text-right"><p className="text-sm font-semibold">{formatKobo(p.amount_kobo)}</p><StatusBadge status={LABEL[p.status] ?? p.status} /></div>
                  <Button variant="ghost" size="icon" disabled={p.status !== "paid"} onClick={() => void receipt(p.id)} aria-label={`Receipt ${p.receipt_no ?? p.reference}`}><Download className="h-4 w-4" /></Button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <Panel title="All transactions" className="mt-5">
        <DataTable head={["Reference", "Date", "Tax type", "Method", "Amount", "Status"]}>
          {(payments ?? []).map((p) => <tr key={p.id}><td className="font-mono text-xs">{p.receipt_no ?? p.reference}</td><td>{(p.paid_at ?? p.created_at).slice(0, 10)}</td><td>{TAX_NAME[p.assessments?.tax_type_id ?? ""] ?? p.revenue_invoices?.description ?? "—"}</td><td className="capitalize">{p.method.replace("_", " ")}</td><td>{formatKobo(p.amount_kobo)}</td><td><StatusBadge status={LABEL[p.status] ?? p.status} /></td></tr>)}
        </DataTable>
      </Panel>
    </>
  );
}
