import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Copy, KeyRound, Minus, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, PageHeader, Panel, StatusBadge } from "@/components/shared";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { adminAction, adminMessage, PERMISSIONS, ROLE_MATRIX, useStaffAccounts, type AdminRole, type StaffAccount } from "@/features/admin";
import { PermissionPicker, RolesPanel } from "@/components/admin/RolesPanel";
import { PERMISSION_KEYS } from "../../../supabase/functions/_shared/permissions.ts";
import { STAFF_ROLE_LABEL, type StaffRole } from "@/lib/roles";

const LGAS = ["Akko", "Balanga", "Billiri", "Dukku", "Funakaye", "Gombe", "Kaltungo", "Kwami", "Nafada", "Shongom", "Yamaltu/Deba"];
const ROLES = Object.keys(STAFF_ROLE_LABEL) as StaffRole[];
const label = (r: string | null) => (r && r in STAFF_ROLE_LABEL ? STAFF_ROLE_LABEL[r as StaffRole] : r ?? "—");
const STATUS: Record<string, string> = { active: "Active", pending: "Pending", suspended: "Withdrawn", deactivated: "Closed" };

type Form = { mode: "create" | "role" | "reactivate"; user?: StaffAccount; fullName: string; email: string; role: StaffRole; lgas: string[]; reason: string; roleKey: string; perms: string[] };

/** The permissions a role choice starts with: everything for System Admin, the saved list for a custom role. */
const defaultPerms = (key: string, roles: AdminRole[]) => (key.startsWith("custom:") ? (roles.find((r) => `custom:${r.id}` === key)?.permissions ?? []) : PERMISSION_KEYS);
const isAdminKey = (key: string) => key === "system_admin" || key.startsWith("custom:");

/** Real-mode staff accounts. A system admin acts directly; every change is audited [FR-ADM-01, FR-ADM-02]. */
export function RealUsers() {
  const qc = useQueryClient();
  const { data, isLoading } = useStaffAccounts();
  const roles = data?.roles ?? [];
  const held = data?.held ?? [];
  const canRoles = held.includes("*") || held.includes("roles.manage");
  const allowedPerms = held.includes("*") ? PERMISSION_KEYS : held;
  const [form, setForm] = useState<Form | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  // One-time temporary password, shown once after creating an account or resetting a password; never stored.
  const [issued, setIssued] = useState<{ email: string; password: string; created: boolean } | null>(null);
  const [toDelete, setToDelete] = useState<StaffAccount | null>(null);
  const remove = async () => {
    if (!toDelete) return;
    const u = toDelete;
    setToDelete(null);
    done(await adminAction("delete", { userId: u.id }), `${u.name ?? "Account"} deleted`);
  };
  const refresh = () => void qc.invalidateQueries({ queryKey: ["admin-real"] });
  const done = (r: { ok: boolean; error?: string; [k: string]: unknown }, msg: string) => {
    if (r.ok) { toast.success(msg); refresh(); return true; }
    if (r.error === "validation" && r["fields"]) setErrors(r["fields"] as Record<string, string>); else toast.error(adminMessage(r.error ?? ""));
    return false;
  };

  const submit = async () => {
    if (!form) return;
    setBusy(true);
    const role = isAdminKey(form.roleKey) ? "system_admin" : form.roleKey;
    const customId = form.roleKey.startsWith("custom:") ? form.roleKey.slice(7) : null;
    const base = customId ? (roles.find((x) => x.id === customId)?.permissions ?? []) : PERMISSION_KEYS;
    const sameAsBase = form.perms.length === base.length && form.perms.every((x) => base.includes(x));
    const access = role === "system_admin" ? { ...(customId ? { adminRoleId: customId } : {}), ...(sameAsBase ? {} : { permissions: form.perms }) } : {};
    const r = form.mode === "create"
      ? await adminAction("create", { fullName: form.fullName, email: form.email, role, lgas: form.lgas, reason: form.reason, ...access })
      : form.mode === "role"
        ? await adminAction("request-role", { userId: form.user!.id, role, lgas: form.lgas, reason: form.reason, ...access })
        : await adminAction("reactivate", { userId: form.user!.id, reason: form.reason });
    setBusy(false);
    const msg = form.mode === "create" ? "Staff account created" : form.mode === "role" ? "Role updated" : "Access restored";
    if (done(r, msg)) {
      const pw = (r as { temporaryPassword?: unknown }).temporaryPassword;
      if (form.mode === "create" && typeof pw === "string") setIssued({ email: form.email.trim().toLowerCase(), password: pw, created: true });
      setForm(null);
    }
  };
  const resetPassword = async (u: StaffAccount) => {
    const r = await adminAction<{ temporaryPassword: string }>("reset-password", { userId: u.id });
    if (done(r, "New temporary password issued") && r.ok) setIssued({ email: u.email ?? "", password: r.temporaryPassword, created: false });
  };
  const status = async (u: StaffAccount, s: "suspended" | "deactivated") => { done(await adminAction("set-status", { userId: u.id, status: s }), `${u.name ?? "Account"} ${s}; signed out now`); };
  const open = (mode: Form["mode"], user?: StaffAccount) => {
    setErrors({});
    const role = (user?.role as StaffRole) ?? "tax_officer";
    const roleKey = role === "system_admin" ? (user?.adminRoleId ? `custom:${user.adminRoleId}` : "system_admin") : role;
    setForm({ mode, ...(user ? { user } : {}), fullName: "", email: "", role, lgas: user?.lgas ?? [], reason: "", roleKey, perms: role === "system_admin" ? (user?.permissions ?? defaultPerms(roleKey, roles)) : [] });
  };
  const accessLabel = (u: StaffAccount) => {
    if (u.role !== "system_admin") return label(u.role);
    const r = roles.find((x) => x.id === u.adminRoleId);
    return r ? `${r.name}${u.permissions ? " (adjusted)" : ""}` : u.permissions ? `System Admin (${u.permissions.length} permissions)` : "System Admin";
  };

  return (
    <>
      <PageHeader title="Users & roles" desc="Least privilege. Every change is recorded in the audit log under your name." actions={<Button onClick={() => open("create")}><UserPlus className="h-4 w-4" /> Add staff</Button>} />
      <Panel title="Staff accounts" className="mt-5">
        {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : (
          <DataTable head={["Name", "Email", "Role", "LGAs", "MFA", "Last sign-in", "Status", ""]}>
            {(data?.staff ?? []).map((u) => (
              <tr key={u.id}><td className="font-medium">{u.name ?? "—"}{u.isMe && <span className="ml-1 text-xs text-muted-foreground">(you)</span>}</td><td className="text-muted-foreground">{u.email}</td><td>{accessLabel(u)}</td><td className="text-xs">{u.lgas.join(", ") || "—"}</td>
                <td><StatusBadge status={u.mfa ? "Active" : "Pending"} /></td><td className="text-xs">{u.last ? u.last.slice(0, 16).replace("T", " ") : "Never"}</td><td><StatusBadge status={STATUS[u.status] ?? u.status} /></td>
                <td className="whitespace-nowrap text-right">{!u.isMe && <>
                  {u.status === "active" && <><Button size="sm" variant="ghost" onClick={() => open("role", u)}>Change role</Button><Button size="sm" variant="ghost" onClick={() => void resetPassword(u)}>Reset password</Button><Button size="sm" variant="ghost" onClick={() => void status(u, "suspended")}>Suspend</Button><Button size="sm" variant="ghost" onClick={() => void status(u, "deactivated")}>Deactivate</Button></>}
                  {(u.status === "suspended" || u.status === "deactivated") && <Button size="sm" variant="outline" onClick={() => open("reactivate", u)}>Restore</Button>}
                  <Button size="icon" variant="ghost" aria-label={`Delete ${u.name ?? "account"}`} onClick={() => setToDelete(u)}><Trash2 className="h-4 w-4 text-destructive" /></Button></>}</td></tr>
            ))}
          </DataTable>
        )}
      </Panel>
      <RolesPanel roles={roles} held={held} canManage={canRoles} onChanged={refresh} />
      <Panel title="Permissions matrix" className="mt-5">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left text-xs uppercase text-muted-foreground"><th className="px-3 py-2.5">Role</th>{PERMISSIONS.map((p) => <th key={p} className="px-3 py-2.5 text-center font-medium">{p}</th>)}</tr></thead>
            <tbody>{Object.entries(ROLE_MATRIX).map(([r, perms]) => (
              <tr key={r} className="border-b last:border-0"><td className="px-3 py-3 font-medium whitespace-nowrap">{r}</td>{perms.map((ok, i) => <td key={i} className="px-3 py-3 text-center">{ok ? <Check className="mx-auto h-4 w-4 text-success" aria-label="Allowed" /> : <Minus className="mx-auto h-4 w-4 text-muted-foreground" aria-label="Denied" />}</td>)}</tr>
            ))}</tbody>
          </table>
        </div>
      </Panel>
      <Dialog open={!!form} onOpenChange={() => setForm(null)}>
        <DialogContent className="max-h-[90vh] overflow-auto">
          <DialogHeader><DialogTitle>{form?.mode === "create" ? "Add a staff account" : form?.mode === "role" ? `Change role — ${form.user?.name}` : `Restore access — ${form?.user?.name}`}</DialogTitle>
            <DialogDescription>{form?.mode === "create" ? "The account is created at once with a temporary password you hand to the staff member. Administrators must set up an authenticator app at first sign-in; for other staff it is optional." : "This takes effect immediately."}</DialogDescription></DialogHeader>
          {form && <div className="space-y-4">
            {form.mode === "create" && <>
              <div className="space-y-1.5"><Label htmlFor="u-name">Full name</Label><Input id="u-name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />{errors["fullName"] && <p className="text-xs text-destructive">{errors["fullName"]}</p>}</div>
              <div className="space-y-1.5"><Label htmlFor="u-email">Work email</Label><Input id="u-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />{errors["email"] && <p className="text-xs text-destructive">{errors["email"]}</p>}</div>
            </>}
            {form.mode !== "reactivate" && <>
              <div className="space-y-1.5"><Label htmlFor="u-role">Role</Label>
                <Select value={form.roleKey} onValueChange={(v) => setForm({ ...form, roleKey: v, role: isAdminKey(v) ? "system_admin" : (v as StaffRole), perms: isAdminKey(v) ? defaultPerms(v, roles) : [] })}>
                  <SelectTrigger id="u-role"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {canRoles && <SelectItem value="system_admin">System Admin (full access)</SelectItem>}
                    {canRoles && roles.map((r) => <SelectItem key={r.id} value={`custom:${r.id}`}>{r.name}</SelectItem>)}
                    <SelectItem value="tax_officer">Tax Officer</SelectItem>
                    <SelectItem value="dpo">Data Protection Officer</SelectItem>
                  </SelectContent>
                </Select></div>
              {isAdminKey(form.roleKey) && <div className="space-y-1.5">
                <div className="flex items-center justify-between"><Label>Permissions</Label>
                  <span className="flex gap-3 text-xs"><button type="button" className="text-primary hover:underline" onClick={() => setForm({ ...form, perms: allowedPerms })}>Select all</button><button type="button" className="text-primary hover:underline" onClick={() => setForm({ ...form, perms: [] })}>Clear</button></span></div>
                <p className="text-xs text-muted-foreground">Starts from the role. Tick or untick to give this person more or less. Changing the role itself is done under “Roles and permissions”.</p>
                <PermissionPicker value={form.perms} allowed={allowedPerms} onChange={(v) => setForm({ ...form, perms: v })} />
                {errors["permissions"] && <p role="alert" className="text-xs text-destructive">{errors["permissions"]}</p>}</div>}
              {form.roleKey === "tax_officer" && <fieldset><legend className="mb-2 text-sm font-medium">LGAs</legend><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{LGAS.map((l) => <label key={l} className="flex items-center gap-2 text-sm"><Checkbox checked={form.lgas.includes(l)} onCheckedChange={(v) => setForm({ ...form, lgas: v ? [...form.lgas, l] : form.lgas.filter((x) => x !== l) })} />{l}</label>)}</div>{errors["lgas"] && <p className="text-xs text-destructive">{errors["lgas"]}</p>}</fieldset>}
            </>}
            <div className="space-y-1.5"><Label htmlFor="u-reason">Reason</Label><Textarea id="u-reason" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} maxLength={500} />{errors["reason"] && <p className="text-xs text-destructive">{errors["reason"]}</p>}</div>
          </div>}
          <DialogFooter><Button disabled={busy} onClick={() => void submit()}>{form?.mode === "create" ? "Create account" : form?.mode === "role" ? "Save role" : "Restore access"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!issued} onOpenChange={() => setIssued(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{issued?.created ? "Account created" : "Password reset"}</DialogTitle>
            <DialogDescription>Give this temporary password to the staff member through a secure channel. It is shown only once and is not stored. They should change it with "Forgot password" after their first sign-in.</DialogDescription></DialogHeader>
          <dl className="space-y-3 text-sm">
            <div><dt className="text-xs text-muted-foreground">Email</dt><dd className="font-medium">{issued?.email}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Temporary password</dt>
              <dd className="mt-1 flex items-center gap-2"><code className="rounded-[3px] border bg-muted px-2 py-1 font-mono text-base">{issued?.password}</code>
                <Button size="sm" variant="outline" onClick={() => { if (issued) void navigator.clipboard?.writeText(issued.password).then(() => toast.success("Copied")); }}><Copy className="h-3.5 w-3.5" /> Copy</Button></dd></div>
          </dl>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><KeyRound className="h-3.5 w-3.5" aria-hidden /> Administrators must set up an authenticator app at first sign-in; for other staff it is optional.</p>
          <DialogFooter><Button onClick={() => setIssued(null)}>Done</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <AlertDialog open={!!toDelete} onOpenChange={(o) => { if (!o) setToDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {toDelete?.name ?? "this account"}?</AlertDialogTitle>
            <AlertDialogDescription>{toDelete?.email} will lose access permanently and disappear from this list. Records they created or decided (assessments, approvals) are kept, and the deletion is recorded in the audit log. This cannot be undone; to pause access instead, use Suspend.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => void remove()}>Delete account</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
