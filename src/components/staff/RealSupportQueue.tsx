import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataTable, EmptyState, PageHeader, Panel, StatusBadge } from "@/components/shared";
import { TicketThread } from "@/components/TicketThread";
import { CATEGORY_LABEL, STATUS_LABEL, useTickets, type SupportCategory } from "@/features/support";

const FILTERS = [["open", "Needs reply"], ["answered", "Answered"], ["resolved", "Closed"], ["all", "All"]] as const;

/** Real-mode staff queue: only the tickets this role and these LGAs cover (privacy tickets go to the DPO). */
export function RealSupportQueue() {
  const { data: tickets, isLoading } = useTickets();
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("open");
  const [open, setOpen] = useState<string | null>(null);
  const rows = (tickets ?? []).filter((t) => filter === "all" || t.status === filter);
  const ticket = tickets?.find((t) => t.id === open) ?? null;
  const count = (s: string) => (tickets ?? []).filter((t) => t.status === s).length;
  return (
    <>
      <PageHeader eyebrow="Staff workspace" title="Support tickets" desc="Questions from taxpayers in your scope. Reply here; the taxpayer is notified." />
      <Panel>
        <Tabs value={filter} onValueChange={(v) => setFilter(v as typeof filter)} className="mb-4">
          <TabsList>{FILTERS.map(([k, l]) => <TabsTrigger key={k} value={k}>{l}{k !== "all" && tickets ? ` (${count(k)})` : ""}</TabsTrigger>)}</TabsList>
        </Tabs>
        {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : rows.length === 0 ? <EmptyState title="No tickets here" desc="New tickets from taxpayers appear in this list." /> : (
          <DataTable head={["Ticket", "Taxpayer", "Category", "Subject", "Opened", "Status", ""]}>
            {rows.map((t) => (
              <tr key={t.id}><td className="font-mono text-xs">{t.reference}</td><td className="font-medium">{t.taxpayers?.display_name}</td><td>{CATEGORY_LABEL[t.category as SupportCategory] ?? t.category}</td><td>{t.subject}</td><td>{t.created_at.slice(0, 10)}</td><td><StatusBadge status={STATUS_LABEL[t.status] ?? t.status} /></td>
                <td className="text-right"><Button size="sm" onClick={() => setOpen(t.id)}>{t.status === "open" ? "Reply" : "View"}</Button></td></tr>
            ))}
          </DataTable>
        )}
      </Panel>
      <TicketThread ticket={ticket} staff who={ticket ? `${ticket.taxpayers?.display_name ?? ""}` : undefined} onClose={() => setOpen(null)} />
    </>
  );
}
