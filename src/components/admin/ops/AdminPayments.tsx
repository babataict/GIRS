import { useState } from "react";
import { Download, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, EmptyState, PageHeader, Panel, StatusBadge } from "@/components/shared";
import { formatKobo } from "@/lib/format";
import { savePdf } from "@/lib/download";
import { useDebounced } from "@/lib/use-debounced";
import { adminReceipt, opsMessage, TAX_STATUS_LABEL, useAdminPayments } from "@/features/admin-ops";
import { Pager } from "./common";
import { dateTime } from "./format";

/** Every payment attempt and its outcome: who paid, how much, the reference and what it was for. */
export function AdminPayments() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(0);
  const q = useDebounced(search.trim(), 300);
  const { data, isLoading, isError } = useAdminPayments({ search: q, status, from, to, page });
  const filter = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(0); };

  const receipt = async (paymentId: string) => {
    const r = await adminReceipt(paymentId);
    if (!r.ok) return void toast.error(opsMessage(r.error));
    savePdf(r.filename, r.pdfBase64);
  };

  return (
    <>
      <PageHeader eyebrow="System administration" title="Payments" desc="The full payment log: taxpayer, amount, payment reference and what was paid for." />
      <Panel>
        <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_9rem_9.5rem_9.5rem]">
          <div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden /><Input aria-label="Search payments" className="pl-9" placeholder="Reference, receipt, name, TIN or invoice" value={search} onChange={(e) => filter(setSearch)(e.target.value)} maxLength={60} /></div>
          <Select value={status} onValueChange={filter(setStatus)}><SelectTrigger aria-label="Status"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem><SelectItem value="paid">Paid</SelectItem><SelectItem value="pending">Pending</SelectItem><SelectItem value="failed">Failed</SelectItem></SelectContent></Select>
          <Input aria-label="From date" type="date" value={from} max={to || undefined} onChange={(e) => filter(setFrom)(e.target.value)} />
          <Input aria-label="To date" type="date" value={to} min={from || undefined} onChange={(e) => filter(setTo)(e.target.value)} />
        </div>
        {isError ? <EmptyState title="The log is unavailable" desc="Please try again in a moment." /> : isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : !data || data.rows.length === 0 ? <EmptyState title="No payments found" desc="Payments appear here as soon as a checkout is started." /> : (
          <>
            <DataTable head={["Date", "Payment ref", "Receipt", "Taxpayer", "Paid for", "MDA", "Amount", "Method", "Status", ""]}>
              {data.rows.map((p) => (
                <tr key={p.id}><td className="whitespace-nowrap">{dateTime(p.paid_at ?? p.created_at)}</td><td className="font-mono text-xs">{p.reference}</td><td className="font-mono text-xs">{p.receipt_no ?? "—"}</td>
                  <td><span className="font-medium">{p.taxpayer_name}</span><span className="block font-mono text-[11px] text-muted-foreground">{p.tin}</span></td>
                  <td className="max-w-[16rem]">{p.item}<span className="block font-mono text-[11px] text-muted-foreground">{p.invoice_ref}</span></td><td className="max-w-[10rem] text-muted-foreground">{p.mda_name}</td>
                  <td className="font-medium">{formatKobo(p.amount_kobo)}</td><td className="capitalize">{p.method.replace("_", " ")}</td>
                  <td><StatusBadge status={TAX_STATUS_LABEL[p.status] ?? p.status} />{p.needs_refund && <span className="mt-1 block text-[11px] text-destructive">Needs refund</span>}</td>
                  <td className="text-right">{p.status === "paid" && p.receipt_no && <Button size="icon" variant="ghost" aria-label={`Download receipt ${p.receipt_no}`} onClick={() => void receipt(p.id)}><Download className="h-4 w-4" /></Button>}</td></tr>
              ))}
            </DataTable>
            <Pager page={page} total={data.total} onPage={setPage} />
          </>
        )}
      </Panel>
    </>
  );
}
