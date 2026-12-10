import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { Mail, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, PageHeader, Panel, StatusBadge } from "@/components/shared";
import { pageMeta } from "@/lib/meta";
import { isDemoMode } from "@/lib/supabase";
import { RealSupport } from "@/components/RealSupport";

export const Route = createFileRoute("/portal/support")({ head: pageMeta("Support", "Get help from GIRS."), component: () => (isDemoMode ? <Support /> : <RealSupport />) });

function Support() {
  return (
    <>
      <PageHeader title="Support" desc="Open a ticket and our team will respond within 2 working days." />
      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title="New ticket" className="lg:col-span-2">
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); toast.success("Ticket #4502 created"); (e.target as HTMLFormElement).reset(); }}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5"><Label htmlFor="cat">Category</Label><Select><SelectTrigger id="cat"><SelectValue placeholder="Select" /></SelectTrigger><SelectContent>{["Payment issue", "Assessment query", "TIN / registration", "Privacy concern", "Technical problem"].map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select></div>
              <div className="space-y-1.5"><Label htmlFor="sub">Subject</Label><Input id="sub" required /></div>
            </div>
            <div className="space-y-1.5"><Label htmlFor="msg">Message</Label><Textarea id="msg" rows={5} required /><p className="text-xs text-muted-foreground">Please don't include card details or passwords.</p></div>
            <Button type="submit">Submit ticket</Button>
          </form>
        </Panel>
        <Panel title="Contact">
          <ul className="space-y-3 text-sm"><li className="flex gap-2"><Phone className="h-4 w-4 text-primary" /> 0800-GIRS-HELP</li><li className="flex gap-2"><Mail className="h-4 w-4 text-primary" /> support@girs.gm.gov.ng</li><li className="flex gap-2"><Mail className="h-4 w-4 text-primary" /> dpo@girs.gm.gov.ng (privacy)</li></ul>
        </Panel>
      </div>
      <Panel title="My tickets" className="mt-5">
        <DataTable head={["Ticket", "Subject", "Opened", "Status"]}>
          <tr><td className="font-mono text-xs">#4471</td><td>Payment not reflecting</td><td>18 Sep 2026</td><td><StatusBadge status="Closed" /></td></tr>
          <tr><td className="font-mono text-xs">#4498</td><td>Query on DA computation</td><td>25 Oct 2026</td><td><StatusBadge status="Open" /></td></tr>
        </DataTable>
      </Panel>
    </>
  );
}
