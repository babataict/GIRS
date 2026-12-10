import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PageHeader, Panel } from "@/components/shared";
import { pageMeta } from "@/lib/meta";
import { isDemoMode } from "@/lib/supabase";
import { RealSecurity } from "@/components/admin/RealSecurity";

export const Route = createFileRoute("/staff/security")({ head: pageMeta("Security settings", "Authentication and session policies."), component: () => (isDemoMode ? <Security /> : <RealSecurity />) });

function Security() {
  const [s, setS] = useState({ mfaStaff: true, mfaTaxpayer: false, upper: true, number: true, symbol: true, reuse: true, ipAllow: false, lockout: true });
  const Row = ({ k, label, desc }: { k: keyof typeof s; label: string; desc: string }) => (
    <div className="flex items-center justify-between gap-4 py-3"><Label htmlFor={k} className="font-normal"><span className="block text-sm font-medium">{label}</span><span className="text-xs text-muted-foreground">{desc}</span></Label><Switch id={k} checked={s[k]} onCheckedChange={(v) => setS({ ...s, [k]: v })} /></div>
  );
  return (
    <>
      <PageHeader title="Security settings" actions={<Button onClick={() => toast.success("Security settings saved")}>Save changes</Button>} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Multi-factor authentication"><div className="divide-y"><Row k="mfaStaff" label="Enforce MFA for all staff" desc="TOTP or hardware key required." /><Row k="mfaTaxpayer" label="Require MFA for taxpayers" desc="SMS OTP on every sign-in." /><Row k="lockout" label="Lock account after 5 failed attempts" desc="Unlocks after 30 minutes." /></div></Panel>
        <Panel title="Session">
          <div className="space-y-4">
            <div className="space-y-1.5"><Label htmlFor="to">Idle session timeout</Label><Select defaultValue="15"><SelectTrigger id="to"><SelectValue /></SelectTrigger><SelectContent>{["5", "15", "30", "60"].map((m) => <SelectItem key={m} value={m}>{m} minutes</SelectItem>)}</SelectContent></Select></div>
            <div className="divide-y"><Row k="ipAllow" label="Restrict staff portal to GIRS network" desc="IP allow-list for office ranges." /></div>
          </div>
        </Panel>
        <Panel title="Password policy" className="lg:col-span-2">
          <div className="space-y-1.5 pb-3"><Label htmlFor="len">Minimum length</Label><Select defaultValue="12"><SelectTrigger id="len" className="max-w-xs"><SelectValue /></SelectTrigger><SelectContent>{["8", "10", "12", "16"].map((n) => <SelectItem key={n} value={n}>{n} characters</SelectItem>)}</SelectContent></Select></div>
          <div className="grid divide-y sm:grid-cols-2 sm:gap-x-8"><Row k="upper" label="Require uppercase letter" desc="A–Z" /><Row k="number" label="Require number" desc="0–9" /><Row k="symbol" label="Require symbol" desc="!@#$…" /><Row k="reuse" label="Block last 5 passwords" desc="Prevents reuse" /></div>
        </Panel>
      </div>
    </>
  );
}
