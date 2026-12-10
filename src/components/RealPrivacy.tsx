import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Ban, Download, Eraser, FileJson, FileSearch, FileText, Hand, History, PenLine, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, EmptyState, EncryptedBadge, PageHeader, Panel, StatusBadge } from "@/components/shared";
import {
  DSR_LABEL, exportMyData, privacyMessage, requestCode, setConsent, submitDsr, useConsentHistory, useMyAccessLog, useMyConsents, useMyDsrs,
  type DsrType,
} from "@/features/privacy";

const RIGHTS: { type: DsrType; icon: typeof FileSearch; d: string }[] = [
  { type: "access", icon: FileSearch, d: "Get a copy of all personal data we hold about you." },
  { type: "rectification", icon: PenLine, d: "Correct inaccurate or incomplete data." },
  { type: "erasure", icon: Eraser, d: "Delete data not required by tax law." },
  { type: "portability", icon: Download, d: "Receive your data in a machine-readable format." },
  { type: "objection", icon: Hand, d: "Object to processing based on legitimate interest." },
  { type: "restriction", icon: Ban, d: "Limit how we use your data while a dispute is resolved." },
];
const STATUS: Record<string, string> = { pending: "Pending", in_review: "In Review", completed: "Completed", rejected: "Rejected" };
const day = (iso: string | null) => (iso ? iso.slice(0, 10) : "—");

type Step = { kind: "dsr"; type: DsrType } | { kind: "export"; format: "json" | "pdf" };

/** Real-mode Privacy Center: consents with history, rights requests behind a one-time code, export, access history [UC-07]. */
export function RealPrivacy() {
  const qc = useQueryClient();
  const { data: consents } = useMyConsents();
  const { data: dsrs } = useMyDsrs();
  const { data: access } = useMyAccessLog();
  const [showHistory, setShowHistory] = useState(false);
  const { data: history } = useConsentHistory(showHistory);
  const [step, setStep] = useState<Step | null>(null);
  const [details, setDetails] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState<{ sentTo: string | null; devCode?: string | undefined } | null>(null);
  const [busy, setBusy] = useState(false);

  const labelOf = (key: string) => consents?.find((c) => c.purpose === key)?.label ?? key;
  const refresh = () => void qc.invalidateQueries({ queryKey: ["privacy"] });
  const close = () => { setStep(null); setDetails(""); setCode(""); setSent(null); };

  const toggle = async (purpose: string, granted: boolean) => {
    const r = await setConsent(purpose, granted);
    if (!r.ok) return void toast.error(privacyMessage(r.error));
    toast.success(granted ? "Consent given" : "Consent withdrawn", { description: "Recorded and in effect now." });
    refresh();
  };

  const sendCode = async () => {
    if (!step) return;
    setBusy(true);
    const r = await requestCode(step.kind === "dsr" ? "dsr" : "export");
    setBusy(false);
    if (!r.ok) return void toast.error(privacyMessage(r.error));
    setSent({ sentTo: r.sentTo, devCode: r.devCode });
  };

  const confirm = async () => {
    if (!step) return;
    setBusy(true);
    if (step.kind === "dsr") {
      const r = await submitDsr(step.type, details.trim(), code.trim());
      setBusy(false);
      if (!r.ok) return void toast.error(privacyMessage(r.error));
      toast.success("Request submitted", { description: `${r.request.reference} · response due ${day(r.request.dueAt)}` });
      refresh(); close();
      return;
    }
    const r = await exportMyData(step.format, code.trim());
    setBusy(false);
    if (!r.ok) return void toast.error(privacyMessage(r.error));
    toast.success("Your export is ready", { description: `The link works for ${Math.round(r.expiresInSeconds / 60)} minutes.` });
    window.location.assign(r.url);
    refresh(); close();
  };

  return (
    <>
      <PageHeader title="Privacy Center" desc="You are in control of your personal data under the NDPA 2023." actions={<EncryptedBadge />} />
      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title="Consent management" desc="Required consents can't be withdrawn while your tax account is active." className="lg:col-span-2"
          actions={<Button size="sm" variant="ghost" onClick={() => setShowHistory(true)}><History className="h-3.5 w-3.5" /> History</Button>}>
          <ul className="divide-y">
            {(consents ?? []).map((c) => (
              <li key={c.purpose} className="flex items-start gap-4 py-4">
                <div className="flex-1">
                  <Label htmlFor={c.purpose} className="text-sm font-medium leading-snug">{c.label}</Label>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {c.required && <span className="mr-2 font-medium text-primary">Legal obligation</span>}
                    {c.given_at && <>Given {day(c.given_at)}</>}{c.withdrawn_at && <> · Withdrawn {day(c.withdrawn_at)}</>}{!c.given_at && !c.withdrawn_at && "Never given"}
                  </p>
                </div>
                <Switch id={c.purpose} checked={c.granted} disabled={c.required} onCheckedChange={(v) => void toggle(c.purpose, v)} />
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Download my data">
          <ShieldCheck className="h-10 w-10 text-primary" />
          <p className="mt-3 text-sm text-muted-foreground">Export everything we hold about you. We confirm it is you with a one-time code, and the download link expires in 10 minutes.</p>
          <div className="mt-5 grid gap-2">
            <Button variant="outline" onClick={() => setStep({ kind: "export", format: "json" })}><FileJson className="h-4 w-4" /> Download JSON</Button>
            <Button variant="outline" onClick={() => setStep({ kind: "export", format: "pdf" })}><FileText className="h-4 w-4" /> Download PDF</Button>
          </div>
        </Panel>
      </div>

      <Panel title="Exercise your rights" desc="We respond within 30 days, as required by NDPA 2023." className="mt-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {RIGHTS.map((r) => (
            <button key={r.type} onClick={() => setStep({ kind: "dsr", type: r.type })} className="flex items-start gap-3 rounded-md border p-4 text-left transition hover:border-primary hover:bg-accent/50 focus-visible:outline-2 focus-visible:outline-ring">
              <r.icon className="mt-0.5 h-5 w-5 text-primary" /><div><p className="text-sm font-semibold">{DSR_LABEL[r.type]}</p><p className="mt-0.5 text-xs text-muted-foreground">{r.d}</p></div>
            </button>
          ))}
        </div>
        <div className="mt-6">
          {!dsrs || dsrs.length === 0 ? <EmptyState title="No requests yet" /> : (
            <DataTable head={["Request ID", "Type", "Submitted", "Response due", "Status"]}>
              {dsrs.map((r) => (
                <tr key={r.id}><td className="font-mono text-xs">{r.reference}</td><td>{DSR_LABEL[r.request_type as DsrType] ?? r.request_type}</td><td>{day(r.submitted_at)}</td><td>{day(r.due_at)}</td>
                  <td><StatusBadge status={STATUS[r.status] ?? r.status} />{r.response_note && <p className="mt-1 max-w-xs text-xs text-muted-foreground">{r.response_note}</p>}</td></tr>
              ))}
            </DataTable>
          )}
        </div>
      </Panel>

      <Panel title="Who accessed my data" desc="Every staff access to your full details is logged with a stated purpose." className="mt-5">
        {!access || access.length === 0 ? <EmptyState title="No staff have viewed your full details" /> : (
          <DataTable head={["Role", "Purpose", "Date"]}>
            {access.map((a) => <tr key={a.id}><td className="font-medium capitalize">{a.actor_role.replace("_", " ")}</td><td>{a.purpose}</td><td className="whitespace-nowrap text-muted-foreground">{a.created_at.slice(0, 16).replace("T", " ")}</td></tr>)}
          </DataTable>
        )}
      </Panel>

      <Dialog open={showHistory} onOpenChange={setShowHistory}>
        <DialogContent>
          <DialogHeader><DialogTitle>Consent history</DialogTitle><DialogDescription>Every time a consent was given or withdrawn, newest first.</DialogDescription></DialogHeader>
          <ul className="max-h-80 divide-y overflow-auto text-sm">
            {(history ?? []).map((h) => <li key={h.id} className="flex justify-between gap-3 py-2"><span>{labelOf(h.purpose)}</span><span className="whitespace-nowrap text-muted-foreground">{h.granted ? "Given" : "Withdrawn"} · {day(h.created_at)}</span></li>)}
          </ul>
        </DialogContent>
      </Dialog>

      <Dialog open={!!step} onOpenChange={close}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{step?.kind === "dsr" ? DSR_LABEL[step.type] : `Download my data (${step?.format.toUpperCase()})`}</DialogTitle>
            <DialogDescription>For your security we confirm it is you with a one-time code sent to your registered phone.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {step?.kind === "dsr" && <div className="space-y-1.5"><Label htmlFor="det">Details</Label><Textarea id="det" value={details} onChange={(e) => setDetails(e.target.value)} maxLength={2000} placeholder="Describe the data or processing concerned. Please do not include ID numbers." /></div>}
            {!sent ? <Button type="button" variant="outline" disabled={busy} onClick={() => void sendCode()}>Send me a code</Button> : (
              <div className="space-y-1.5">
                <p className="text-sm text-muted-foreground">Code sent to {sent.sentTo ?? "your phone"}.</p>
                {sent.devCode && <p role="status" className="rounded-lg bg-warning/18 px-3 py-2 text-xs">Development mode: SMS is not connected. Your code is <b className="font-mono">{sent.devCode}</b>.</p>}
                <Label htmlFor="otp">6-digit code</Label>
                <Input id="otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
              </div>
            )}
          </div>
          <DialogFooter><Button disabled={busy || !sent || code.length !== 6} onClick={() => void confirm()}>{step?.kind === "dsr" ? "Submit request" : "Download"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
