import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Building, CreditCard, Download, Hash, Lock, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, EncryptedBadge, Logo, PageHeader, Panel, StatusBadge, TableSkeleton, useFakeLoading } from "@/components/shared";
import { formatNaira } from "@/lib/format";
import { useAssessments } from "@/features/assessments";
import { usePayments, type Payment } from "@/features/payments";
import { useTaxpayerProfile } from "@/features/taxpayer";
import { pageMeta } from "@/lib/meta";
import { isDemoMode } from "@/lib/supabase";
import { RealPayments } from "@/components/RealPayments";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/portal/payments")({ head: pageMeta("Payments", "Pay assessments and view receipts."), component: () => (isDemoMode ? <Payments /> : <RealPayments />) });

type Pay = Payment;

function Payments() {
  const { data: assessments } = useAssessments();
  const { data: payments } = usePayments();
  const { data: taxpayer } = useTaxpayerProfile();
  const loading = useFakeLoading();
  const open = assessments.filter((a) => a.status !== "Settled");
  const [asm, setAsm] = useState(open[0]!.id);
  const [method, setMethod] = useState<"card" | "bank" | "ussd">("card");
  const [receipt, setReceipt] = useState<Pay | null>(null);
  const sel = open.find((a) => a.id === asm)!;
  const methods = [["card", CreditCard, "Card"], ["bank", Building, "Bank transfer"], ["ussd", Hash, "USSD"]] as const;

  return (
    <>
      <PageHeader title="Payments" desc="Pay outstanding assessments securely." />
      <div className="grid gap-5 lg:grid-cols-5">
        <Panel title="Make a payment" className="lg:col-span-3" actions={<EncryptedBadge label="PCI-DSS secured" />}>
          <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); toast.success(`Payment of ${formatNaira(sel.amount)} initiated`, { description: "Demo only — no money was charged." }); }}>
            <div className="space-y-1.5"><Label htmlFor="asm">Assessment</Label>
              <Select value={asm} onValueChange={setAsm}><SelectTrigger id="asm"><SelectValue>{sel.id} · {sel.type} · {formatNaira(sel.amount)}</SelectValue></SelectTrigger><SelectContent>{open.map((a) => <SelectItem key={a.id} value={a.id}>{a.id} · {a.type} · {formatNaira(a.amount)}</SelectItem>)}</SelectContent></Select>
            </div>
            <fieldset><legend className="mb-2 text-sm font-medium">Payment method</legend>
              <div className="grid grid-cols-3 gap-3">{methods.map(([k, Icon, l]) => (
                <button type="button" key={k} aria-pressed={method === k} onClick={() => setMethod(k)} className={cn("flex flex-col items-center gap-2 rounded-md border p-4 text-sm", method === k && "border-primary bg-accent text-accent-foreground")}><Icon className="h-5 w-5" />{l}</button>
              ))}</div>
            </fieldset>
            {method === "card" && <div className="grid gap-3 sm:grid-cols-3"><div className="space-y-1.5 sm:col-span-3"><Label htmlFor="cn">Card number</Label><Input id="cn" placeholder="5399 •••• •••• ••••" /></div><div className="space-y-1.5"><Label htmlFor="ex">Expiry</Label><Input id="ex" placeholder="MM/YY" /></div><div className="space-y-1.5"><Label htmlFor="cvv">CVV</Label><Input id="cvv" type="password" maxLength={3} /></div></div>}
            {method === "bank" && <div className="rounded-md bg-muted p-4 text-sm"><p>Transfer exactly <b>{formatNaira(sel.amount)}</b> to:</p><p className="mt-2 font-mono">GIRS Collection · Zenith Bank · 1012 883 445</p><p className="mt-1 text-xs text-muted-foreground">Narration: {sel.id}</p></div>}
            {method === "ussd" && <div className="rounded-md bg-muted p-4 text-sm">Dial <b className="font-mono">*966*000*{sel.id.slice(-5)}#</b> from your registered line.</div>}
            <div className="flex items-center justify-between border-t pt-4"><div><p className="text-xs text-muted-foreground">Total</p><p className="text-2xl font-bold">{formatNaira(sel.amount)}</p></div><Button type="submit" size="lg"><Lock className="h-4 w-4" /> Pay now</Button></div>
          </form>
        </Panel>
        <Panel title="Payment history" className="lg:col-span-2">
          {loading ? <TableSkeleton /> : (
            <ul className="divide-y">
              {payments.map((p) => (
                <li key={p.ref} className="flex items-center gap-3 py-3">
                  <div className="flex-1"><p className="text-sm font-medium">{p.type}</p><p className="text-xs text-muted-foreground">{p.date} · {p.method}</p></div>
                  <div className="text-right"><p className="text-sm font-semibold">{formatNaira(p.amount)}</p><StatusBadge status={p.status} /></div>
                  <Button variant="ghost" size="icon" disabled={p.status !== "Paid"} onClick={() => setReceipt(p)} aria-label={`Receipt ${p.ref}`}><Download className="h-4 w-4" /></Button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <Panel title="All transactions" className="mt-5">
        <DataTable head={["Reference", "Date", "Tax type", "Method", "Amount", "Status"]}>
          {payments.map((p) => <tr key={p.ref}><td className="font-mono text-xs">{p.ref}</td><td>{p.date}</td><td>{p.type}</td><td>{p.method}</td><td>{formatNaira(p.amount)}</td><td><StatusBadge status={p.status} /></td></tr>)}
        </DataTable>
      </Panel>
      <Dialog open={!!receipt} onOpenChange={() => setReceipt(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Payment receipt</DialogTitle></DialogHeader>
          {receipt && (
            <div className="rounded-md border p-5">
              <div className="flex items-center justify-between border-b pb-4"><Logo /><ShieldCheck className="h-8 w-8 text-gold" /></div>
              <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                {[["Receipt no.", receipt.ref], ["Date", receipt.date], ["Taxpayer", taxpayer.name], ["TIN", taxpayer.tin], ["Tax type", receipt.type], ["Method", receipt.method]].map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="font-medium">{v}</dd></div>)}
              </dl>
              <div className="mt-4 flex items-center justify-between rounded-lg bg-accent p-3"><span className="text-sm">Amount paid</span><span className="text-xl font-bold text-primary">{formatNaira(receipt.amount)}</span></div>
              <p className="mt-3 text-center text-[10px] text-muted-foreground">Verify at girs.gm.gov.ng/verify · QR code placeholder</p>
            </div>
          )}
          <Button onClick={() => toast.success("Receipt downloaded (demo)")}><Download className="h-4 w-4" /> Download PDF</Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
