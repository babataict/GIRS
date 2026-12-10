import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Lock, PencilLine } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EncryptedBadge, PageHeader, Panel } from "@/components/shared";
import { RevealValue } from "@/components/RevealValue";
import { useTaxpayerProfile } from "@/features/taxpayer";
import { pageMeta } from "@/lib/meta";

export const Route = createFileRoute("/portal/profile")({ head: pageMeta("My Profile", "Your registered taxpayer details."), component: Profile });

function Profile() {
  const { data: t } = useTaxpayerProfile();
  const [open, setOpen] = useState(false);
  const rows: [string, React.ReactNode][] = [
    ["Full name", t.name], ["TIN", <span className="font-mono">{t.tin}</span>], ["Taxpayer type", t.type],
    ["NIN", <RevealValue masked={t.nin} field="nin" />], ["BVN", <RevealValue masked={t.bvn} field="bvn" />],
    ["Date of birth", <RevealValue masked={t.dob} field="dob" />], ["Phone", <RevealValue masked={t.phone} field="phone" />],
    ["Email", <RevealValue masked={t.email} field="email" />], ["Address", <RevealValue masked={t.address} field="address" />], ["LGA", t.lga],
    ...(t.occupation ? [["Occupation", t.occupation] as [string, React.ReactNode]] : []), ["Registered", t.registered],
  ];
  return (
    <>
      <PageHeader title="My Profile" desc="Sensitive fields are masked. Click the eye icon to reveal on this device only. Each reveal is recorded in your access history." actions={<Button onClick={() => setOpen(true)}><PencilLine className="h-4 w-4" /> Request edit</Button>} />
      <Panel title="Personal information" actions={<EncryptedBadge />}>
        <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
          {rows.map(([k, v]) => <div key={k}><dt className="text-xs uppercase tracking-wide text-muted-foreground">{k}</dt><dd className="mt-1 text-sm font-medium">{v}</dd></div>)}
        </dl>
        <p className="mt-6 flex items-center gap-1.5 text-xs text-muted-foreground"><Lock className="h-3.5 w-3.5" /> Identity fields verified with NIMC cannot be changed directly; changes are reviewed under your right to rectification.</p>
      </Panel>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Request a profile change</DialogTitle><DialogDescription>An officer will review within 5 working days.</DialogDescription></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5"><Label htmlFor="fld">Field</Label><Select><SelectTrigger id="fld"><SelectValue placeholder="Select field" /></SelectTrigger><SelectContent>{["Address", "Phone", "Email", "Occupation", "Name"].map((f) => <SelectItem key={f} value={f}>{f}</SelectItem>)}</SelectContent></Select></div>
            <div className="space-y-1.5"><Label htmlFor="why">Correct value & reason</Label><Textarea id="why" /></div>
          </div>
          <DialogFooter><Button onClick={() => { setOpen(false); toast.success("Edit request submitted", { description: "Reference DSR-2026-0151" }); }}>Submit request</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
