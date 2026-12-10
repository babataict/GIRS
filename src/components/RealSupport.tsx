import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Mail, Phone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, EmptyState, PageHeader, Panel, StatusBadge } from "@/components/shared";
import { TicketThread } from "@/components/TicketThread";
import { CATEGORY_LABEL, createTicket, HANDLER, STATUS_LABEL, SUPPORT_CATEGORIES, supportMessage, useTickets, type SupportCategory } from "@/features/support";

/** Real-mode support: tickets go to the tax office for the taxpayer's LGA, or to the DPO for privacy concerns. */
export function RealSupport() {
  const qc = useQueryClient();
  const { data: tickets } = useTickets();
  const [category, setCategory] = useState<SupportCategory | "">("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const ticket = tickets?.find((t) => t.id === open) ?? null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!category) return void setErrors({ category: "Choose a category" });
    setBusy(true); setErrors({});
    const r = await createTicket(category, subject.trim(), message.trim());
    setBusy(false);
    if (!r.ok) {
      if (r.error === "validation" && r["fields"]) return void setErrors(r["fields"] as Record<string, string>);
      return void toast.error(supportMessage(r.error));
    }
    toast.success(`Ticket ${r.ticket.reference} created`, { description: `Sent to ${HANDLER[category]}.` });
    setCategory(""); setSubject(""); setMessage("");
    void qc.invalidateQueries({ queryKey: ["support"] });
  };
  const err = (k: string) => (errors[k] ? <p role="alert" className="text-xs text-destructive">{errors[k]}</p> : null);

  return (
    <>
      <PageHeader title="Support" desc="Open a ticket and the right team will reply here. You will get a notification when they do." />
      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title="New ticket" className="lg:col-span-2">
          <form className="space-y-4" onSubmit={(e) => void submit(e)} noValidate>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5"><Label htmlFor="cat">Category</Label>
                <Select value={category} onValueChange={(v) => setCategory(v as SupportCategory)}><SelectTrigger id="cat"><SelectValue placeholder="Select" /></SelectTrigger><SelectContent>{SUPPORT_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{CATEGORY_LABEL[c]}</SelectItem>)}</SelectContent></Select>
                {category ? <p className="text-xs text-muted-foreground">This goes to {HANDLER[category]}.</p> : null}{err("category")}</div>
              <div className="space-y-1.5"><Label htmlFor="sub">Subject</Label><Input id="sub" maxLength={150} value={subject} onChange={(e) => setSubject(e.target.value)} />{err("subject")}</div>
            </div>
            <div className="space-y-1.5"><Label htmlFor="msg">Message</Label><Textarea id="msg" rows={5} maxLength={4000} value={message} onChange={(e) => setMessage(e.target.value)} /><p className="text-xs text-muted-foreground">Please don't include card details, passwords or ID numbers.</p>{err("message")}</div>
            <Button type="submit" disabled={busy}>{busy ? "Sending…" : "Submit ticket"}</Button>
          </form>
        </Panel>
        <Panel title="Contact">
          <ul className="space-y-3 text-sm"><li className="flex gap-2"><Phone className="h-4 w-4 text-primary" /> 0800-GIRS-HELP</li><li className="flex gap-2"><Mail className="h-4 w-4 text-primary" /> support@girs.gm.gov.ng</li><li className="flex gap-2"><Mail className="h-4 w-4 text-primary" /> dpo@girs.gm.gov.ng (privacy)</li></ul>
        </Panel>
      </div>
      <Panel title="My tickets" className="mt-5">
        {!tickets || tickets.length === 0 ? <EmptyState title="No tickets yet" desc="Tickets you open appear here with the replies." /> : (
          <DataTable head={["Ticket", "Subject", "Category", "Last update", "Status", ""]}>
            {tickets.map((t) => (
              <tr key={t.id}><td className="font-mono text-xs">{t.reference}</td><td className="font-medium">{t.subject}</td><td>{CATEGORY_LABEL[t.category as SupportCategory] ?? t.category}</td><td>{t.updated_at.slice(0, 10)}</td><td><StatusBadge status={STATUS_LABEL[t.status] ?? t.status} /></td>
                <td className="text-right"><Button size="sm" variant="outline" onClick={() => setOpen(t.id)}>{t.status === "answered" ? "Read reply" : "Open"}</Button></td></tr>
            ))}
          </DataTable>
        )}
      </Panel>
      <TicketThread ticket={ticket} onClose={() => setOpen(null)} />
    </>
  );
}
