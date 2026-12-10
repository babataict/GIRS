import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DataTable, PageHeader, Panel } from "@/components/shared";
import { adminAction, adminMessage, useSecuritySettings } from "@/features/admin";
import { STAFF_ROLE_LABEL, type StaffRole } from "@/lib/roles";

/** Real-mode security settings. Timeouts are editable; MFA, lockout and password rules are shown as enforced [FR-ADM-04]. */
export function RealSecurity() {
  const qc = useQueryClient();
  const { data } = useSecuritySettings();
  const [edit, setEdit] = useState<Record<string, string>>({});
  const save = async (key: string) => {
    const r = await adminAction("security-setting", { key, value: Number(edit[key]) });
    if (!r.ok) return void toast.error(r.error === "validation" ? String(Object.values((r["fields"] as Record<string, string>) ?? {})[0] ?? "Invalid value") : adminMessage(r.error));
    toast.success("Saved; applies at the next sign-in or page load");
    setEdit((p) => { const n = { ...p }; delete n[key]; return n; });
    void qc.invalidateQueries({ queryKey: ["admin-real", "security"] });
  };
  return (
    <>
      <PageHeader title="Security settings" desc="Changes are audited to the acting administrator." />
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Session timeouts">
          <div className="space-y-4">
            {(data?.settings ?? []).map((s) => (
              <div key={s.key} className="flex items-end gap-3">
                <div className="flex-1 space-y-1.5"><Label htmlFor={s.key}>{s.description}</Label><Input id={s.key} type="number" min={s.min_value} max={s.max_value} value={edit[s.key] ?? String(s.value)} onChange={(e) => setEdit((p) => ({ ...p, [s.key]: e.target.value }))} /><p className="text-xs text-muted-foreground">{s.min_value}–{s.max_value} minutes</p></div>
                <Button disabled={edit[s.key] === undefined || edit[s.key] === String(s.value)} onClick={() => void save(s.key)}>Save</Button>
              </div>
            ))}
          </div>
        </Panel>
        <Panel title="Multi-factor authentication" desc="An authenticator app (TOTP) is required for system admins and optional for other staff. Once enrolled, it is required at sign-in.">
          <DataTable head={["Role", "Accounts", "With MFA"]}>
            {(data?.mfa ?? []).map((m) => <tr key={m.role}><td>{STAFF_ROLE_LABEL[m.role as StaffRole] ?? m.role}</td><td>{m.total}</td><td className={m.with_mfa < m.total ? "text-warning-foreground dark:text-warning" : "text-success"}>{m.with_mfa}</td></tr>)}
          </DataTable>
        </Panel>
        <Panel title="Sign-in protection" className="lg:col-span-2">
          <ul className="grid gap-2 text-sm sm:grid-cols-2">
            <li>Account locked for 15 minutes after 5 failed sign-ins (`auth-login`).</li>
            <li>Passwords: at least 10 characters with upper case, lower case and a digit (Supabase Auth; `supabase/config.toml`).</li>
            <li>Suspended and deactivated accounts are banned in Supabase Auth: sign-in and token refresh stop at once.</li>
            <li>Password policy changes are made in the Supabase project settings and recorded in the change log.</li>
          </ul>
        </Panel>
      </div>
    </>
  );
}
