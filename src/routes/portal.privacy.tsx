import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Ban, Download, Eraser, FileJson, FileSearch, FileText, Hand, PenLine, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, EncryptedBadge, PageHeader, Panel, StatusBadge } from "@/components/shared";
import { useAccessLog, useConsents, useRightsRequests } from "@/features/privacy";
import { pageMeta } from "@/lib/meta";
import { isDemoMode } from "@/lib/supabase";
import { RealPrivacy } from "@/components/RealPrivacy";

export const Route = createFileRoute("/portal/privacy")({ head: pageMeta("Privacy Center", "Manage consents and exercise your NDPA rights."), component: () => (isDemoMode ? <PrivacyCenter /> : <RealPrivacy />) });

const RIGHTS = [
  { k: "Access my data", icon: FileSearch, d: "Get a copy of all personal data we hold about you." },
  { k: "Rectify data", icon: PenLine, d: "Correct inaccurate or incomplete data." },
  { k: "Erase data", icon: Eraser, d: "Delete data not required by tax law." },
  { k: "Data portability", icon: Download, d: "Receive your data in a machine-readable format." },
  { k: "Object to processing", icon: Hand, d: "Object to processing based on legitimate interest." },
  { k: "Restrict processing", icon: Ban, d: "Limit how we use your data while a dispute is resolved." },
];

const today = "28 Oct 2026";

function PrivacyCenter() {
  const { data: accessLog } = useAccessLog();
  const { data: initial } = useConsents();
  const { data: rightsRequests } = useRightsRequests();
  const [consents, setConsents] = useState(initial);
  const [reqs, setReqs] = useState(rightsRequests);
  const [right, setRight] = useState<string | null>(null);

  const toggle = (id: string, v: boolean) => {
    setConsents((cs) => cs.map((c) => c.id === id ? { ...c, granted: v, given: v ? today : c.given, withdrawn: v ? null : today } : c));
    toast.success(v ? "Consent given" : "Consent withdrawn", { description: `Recorded on ${today}` });
  };

  return (
    <>
      <PageHeader title="Privacy Center" desc="You are in control of your personal data under the NDPA 2023." actions={<EncryptedBadge />} />
      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title="Consent management" desc="Required consents can't be withdrawn while your tax account is active." className="lg:col-span-2">
          <ul className="divide-y">
            {consents.map((c) => (
              <li key={c.id} className="flex items-start gap-4 py-4">
                <div className="flex-1">
                  <Label htmlFor={c.id} className="text-sm font-medium leading-snug">{c.label}</Label>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {c.required && <span className="mr-2 font-medium text-primary">Legal obligation</span>}
                    {c.given && <>Given {c.given}</>}{c.withdrawn && <> · Withdrawn {c.withdrawn}</>}{!c.given && !c.withdrawn && "Never given"}
                  </p>
                </div>
                <Switch id={c.id} checked={c.granted} disabled={c.required} onCheckedChange={(v) => toggle(c.id, v)} />
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Download my data">
          <ShieldCheck className="h-10 w-10 text-primary" />
          <p className="mt-3 text-sm text-muted-foreground">Export everything we hold about you. The file is encrypted and the link expires in 24 hours.</p>
          <div className="mt-5 grid gap-2">
            <Button variant="outline" onClick={() => toast.success("Preparing JSON export…", { description: "We'll notify you when it's ready." })}><FileJson className="h-4 w-4" /> Download JSON</Button>
            <Button variant="outline" onClick={() => toast.success("Preparing PDF report…")}><FileText className="h-4 w-4" /> Download PDF</Button>
          </div>
        </Panel>
      </div>

      <Panel title="Exercise your rights" desc="We respond within 30 days, as required by NDPA 2023." className="mt-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {RIGHTS.map((r) => (
            <button key={r.k} onClick={() => setRight(r.k)} className="flex items-start gap-3 rounded-md border p-4 text-left transition hover:border-primary hover:bg-accent/50 focus-visible:outline-2 focus-visible:outline-ring">
              <r.icon className="mt-0.5 h-5 w-5 text-primary" /><div><p className="text-sm font-semibold">{r.k}</p><p className="mt-0.5 text-xs text-muted-foreground">{r.d}</p></div>
            </button>
          ))}
        </div>
        <div className="mt-6"><DataTable head={["Request ID", "Type", "Submitted", "Response due", "Status"]}>
          {reqs.map((r) => <tr key={r.id}><td className="font-mono text-xs">{r.id}</td><td>{r.type}</td><td>{r.submitted}</td><td>{r.deadline}</td><td><StatusBadge status={r.status} /></td></tr>)}
        </DataTable></div>
      </Panel>

      <Panel title="Who accessed my data" desc="Every staff access is logged with a stated purpose." className="mt-5">
        <DataTable head={["Role", "Officer", "Purpose", "Timestamp"]}>
          {accessLog.map((a, i) => <tr key={i}><td className="font-medium">{a.role}</td><td>{a.officer}</td><td>{a.purpose}</td><td className="whitespace-nowrap text-muted-foreground">{a.ts}</td></tr>)}
        </DataTable>
      </Panel>

      <Dialog open={!!right} onOpenChange={() => setRight(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{right}</DialogTitle><DialogDescription>Tell us about your request. We may contact you to verify your identity.</DialogDescription></DialogHeader>
          <div className="space-y-1.5"><Label htmlFor="det">Details</Label><Textarea id="det" placeholder="Describe the data or processing concerned" /></div>
          <DialogFooter><Button onClick={() => {
            const id = `DSR-2026-0${150 + reqs.length}`;
            setReqs([{ id, type: right!, submitted: today, deadline: "27 Nov 2026", status: "Pending" }, ...reqs]);
            setRight(null); toast.success("Request submitted", { description: `${id} · response due 27 Nov 2026` });
          }}>Submit request</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
