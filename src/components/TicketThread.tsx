import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StatusBadge } from "@/components/shared";
import { cn } from "@/lib/utils";
import { replyToTicket, ROLE_LABEL, setTicketStatus, STATUS_LABEL, supportMessage, useTicketMessages } from "@/features/support";

type Ticket = { id: string; reference: string; subject: string; status: string; category: string };

/** A ticket's conversation with a reply box. `staff` adds the resolve / reopen control. */
export function TicketThread({ ticket, staff = false, who, onClose }: { ticket: Ticket | null; staff?: boolean; who?: string | undefined; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: messages, isLoading } = useTicketMessages(ticket?.id ?? null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["support"] }); };

  const send = async () => {
    if (!ticket || !text.trim()) return;
    setBusy(true);
    const r = await replyToTicket(ticket.id, text.trim());
    setBusy(false);
    if (!r.ok) return void toast.error(supportMessage(r.error));
    setText(""); refresh();
  };
  const toggle = async () => {
    if (!ticket) return;
    const next = ticket.status === "resolved" ? "open" : "resolved";
    const r = await setTicketStatus(ticket.id, next);
    if (!r.ok) return void toast.error(supportMessage(r.error));
    toast.success(next === "resolved" ? "Ticket marked resolved" : "Ticket reopened");
    refresh(); onClose();
  };

  return (
    <Dialog open={!!ticket} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">{ticket?.reference} <StatusBadge status={STATUS_LABEL[ticket?.status ?? ""] ?? ""} /></DialogTitle>
          <DialogDescription>{ticket?.subject}{who ? ` · ${who}` : ""}</DialogDescription>
        </DialogHeader>
        <ul className="space-y-3">
          {isLoading && <li className="text-sm text-muted-foreground">Loading…</li>}
          {(messages ?? []).map((m) => (
            <li key={m.id} className={cn("rounded-md border p-3 text-sm", m.author_role === "taxpayer" ? (staff ? "bg-muted/50" : "bg-accent/50") : (staff ? "bg-accent/50" : "bg-muted/50"))}>
              <p className="mb-1 flex justify-between text-xs text-muted-foreground"><span className="font-semibold text-foreground">{staff && m.author_role === "taxpayer" ? "Taxpayer" : staff ? "Staff" : ROLE_LABEL[m.author_role] ?? "GIRS"}</span><span>{m.created_at.slice(0, 16).replace("T", " ")}</span></p>
              <p className="whitespace-pre-wrap">{m.body}</p>
            </li>
          ))}
        </ul>
        <div className="space-y-2 border-t pt-3">
          <Textarea aria-label="Your reply" rows={3} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} placeholder={staff ? "Write a reply to the taxpayer" : "Write a reply"} />
          <p className="text-xs text-muted-foreground">Please do not include card details, passwords or ID numbers.</p>
          <div className="flex justify-between gap-2">
            {staff ? <Button type="button" variant="outline" onClick={() => void toggle()}>{ticket?.status === "resolved" ? "Reopen" : "Mark resolved"}</Button> : <span />}
            <Button disabled={busy || !text.trim()} onClick={() => void send()}>{busy ? "Sending…" : "Send reply"}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
