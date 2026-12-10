import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Panel } from "@/components/shared";
import { formatKobo } from "@/lib/format";
import { nairaToKobo } from "../../../supabase/functions/_shared/filing.ts";
import { caseMessage, saveApprovalThreshold, useApprovalThreshold } from "@/features/casework";

/** Admin setting: assessments at or above this amount need an administrator's approval [FR-ASMT-02]. */
export function ApprovalThresholdPanel() {
  const { data } = useApprovalThreshold();
  const qc = useQueryClient();
  const [v, setV] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const kobo = nairaToKobo(v);
    if (kobo === null) return void setErr("Enter a valid amount");
    setErr(""); setBusy(true);
    const r = await saveApprovalThreshold(kobo);
    setBusy(false);
    if (!r.ok) return void toast.error(caseMessage(r.error));
    toast.success("Approval threshold saved");
    setV("");
    void qc.invalidateQueries({ queryKey: ["casework", "threshold"] });
  };

  return (
    <Panel title="Approval threshold" desc="An assessment at or above this amount waits for an administrator to approve it." className="mt-5">
      <p className="mb-3 text-sm">Current: <strong>{data?.value_kobo != null ? formatKobo(data.value_kobo) : "—"}</strong>{data?.is_template && <span className="ml-2 text-xs text-muted-foreground">template placeholder, replace with the official value</span>}</p>
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => void save(e)} noValidate>
        <div className="space-y-1.5"><Label htmlFor="thr">New threshold (₦)</Label><Input id="thr" inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} />{err && <p role="alert" className="text-xs text-destructive">{err}</p>}</div>
        <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save threshold"}</Button>
      </form>
    </Panel>
  );
}
