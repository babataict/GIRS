import { useState } from "react";
import { Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Panel } from "@/components/shared";
import { adminAction, adminMessage, type AdminRole } from "@/features/admin";
import { PERMISSIONS, PERMISSION_KEYS } from "../../../supabase/functions/_shared/permissions.ts";

const LABEL = Object.fromEntries(PERMISSIONS.map((p) => [p.key, p.label]));
const GROUPS = [...new Set(PERMISSIONS.map((p) => p.group))];

/** Tick-box list of every permission, grouped. `allowed` limits what the person editing may hand out. */
export function PermissionPicker({ value, onChange, allowed, disabled }: { value: string[]; onChange: (v: string[]) => void; allowed: string[]; disabled?: boolean }) {
  const toggle = (k: string, on: boolean) => onChange(PERMISSION_KEYS.filter((x) => (x === k ? on : value.includes(x))));
  return (
    <div className="space-y-4">
      {GROUPS.map((g) => {
        const items = PERMISSIONS.filter((p) => p.group === g);
        const usable = items.filter((p) => allowed.includes(p.key));
        const all = usable.length > 0 && usable.every((p) => value.includes(p.key));
        return (
          <fieldset key={g} className="rounded-md border p-3">
            <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g}</legend>
            {!disabled && usable.length > 1 && (
              <button type="button" className="mb-2 text-xs text-primary hover:underline" onClick={() => onChange(PERMISSION_KEYS.filter((x) => (usable.some((u) => u.key === x) ? !all : value.includes(x))))}>{all ? "Clear group" : "Select group"}</button>
            )}
            <ul className="space-y-2">
              {items.map((p) => (
                <li key={p.key}>
                  <label className="flex items-start gap-2.5 text-sm">
                    <Checkbox className="mt-0.5" checked={value.includes(p.key)} disabled={disabled || !allowed.includes(p.key)} onCheckedChange={(v) => toggle(p.key, v === true)} />
                    <span><span className="font-medium">{p.label}</span><span className="block text-xs text-muted-foreground">{p.desc}</span></span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        );
      })}
    </div>
  );
}

/** Built-in and custom roles, with create, edit and delete for people allowed to manage roles. */
export function RolesPanel({ roles, held, canManage, onChanged }: { roles: AdminRole[]; held: string[]; canManage: boolean; onChanged: () => void }) {
  const allowed = held.includes("*") ? PERMISSION_KEYS : held;
  const [editing, setEditing] = useState<{ id: string | null; name: string; description: string; permissions: string[] } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [toDelete, setToDelete] = useState<AdminRole | null>(null);

  const save = async () => {
    if (!editing) return;
    setBusy(true); setErrors({});
    const r = await adminAction("role-save", { ...(editing.id ? { id: editing.id } : {}), name: editing.name, description: editing.description, permissions: editing.permissions });
    setBusy(false);
    if (!r.ok) {
      if (r.error === "validation" && r["fields"]) return void setErrors(r["fields"] as Record<string, string>);
      return void toast.error(adminMessage(r.error));
    }
    toast.success(editing.id ? "Role updated" : "Role created"); setEditing(null); onChanged();
  };
  const remove = async () => {
    if (!toDelete) return;
    const r = await adminAction("role-delete", { id: toDelete.id });
    setToDelete(null);
    if (!r.ok) return void toast.error(adminMessage(r.error));
    toast.success("Role deleted"); onChanged();
  };
  const chips = (perms: string[]) => (
    <div className="mt-2 flex flex-wrap gap-1.5">{perms.map((p) => <span key={p} className="rounded-[3px] border bg-muted px-1.5 py-0.5 text-[11px]">{LABEL[p] ?? p}</span>)}</div>
  );

  return (
    <Panel title="Roles and permissions" desc="Create roles for the administration console and choose exactly what each can do." className="mt-5"
      actions={canManage ? <Button size="sm" onClick={() => { setErrors({}); setEditing({ id: null, name: "", description: "", permissions: [] }); }}><Plus className="h-4 w-4" /> Create role</Button> : undefined}>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-md border p-4"><p className="flex items-center gap-2 font-medium"><ShieldCheck className="h-4 w-4 text-primary" aria-hidden /> System Admin <span className="text-xs font-normal text-muted-foreground">built in</span></p>
          <p className="mt-1 text-sm text-muted-foreground">Every permission, including managing staff and roles.</p></div>
        <div className="rounded-md border p-4"><p className="font-medium">Tax Officer and Data Protection Officer <span className="text-xs font-normal text-muted-foreground">built in</span></p>
          <p className="mt-1 text-sm text-muted-foreground">Fixed duties in their own workspaces. Their access cannot be changed here.</p></div>
        {roles.map((r) => (
          <div key={r.id} className="rounded-md border p-4">
            <div className="flex items-start justify-between gap-2">
              <div><p className="font-medium">{r.name}</p><p className="text-xs text-muted-foreground">{r.holders} {r.holders === 1 ? "person" : "people"} · {r.permissions.length} permissions</p></div>
              {canManage && <div className="flex shrink-0 gap-1">
                <Button size="icon" variant="ghost" aria-label={`Edit ${r.name}`} onClick={() => { setErrors({}); setEditing({ id: r.id, name: r.name, description: r.description ?? "", permissions: r.permissions }); }}><Pencil className="h-4 w-4" /></Button>
                <Button size="icon" variant="ghost" aria-label={`Delete ${r.name}`} onClick={() => setToDelete(r)}><Trash2 className="h-4 w-4 text-destructive" /></Button></div>}
            </div>
            {r.description && <p className="mt-1 text-sm text-muted-foreground">{r.description}</p>}
            {chips(r.permissions)}
          </div>
        ))}
      </div>
      {roles.length === 0 && <p className="mt-3 text-sm text-muted-foreground">No custom roles yet. Create one, for example “Records officer” with only the taxpayer permissions.</p>}

      <Dialog open={!!editing} onOpenChange={(o) => { if (!o) setEditing(null); }}>
        <DialogContent className="max-h-[90vh] max-w-xl overflow-auto">
          <DialogHeader><DialogTitle>{editing?.id ? "Edit role" : "Create role"}</DialogTitle><DialogDescription>People with this role can do only what is ticked. Changes apply to everyone holding it, at once.</DialogDescription></DialogHeader>
          {editing && <div className="space-y-4">
            <div className="space-y-1.5"><Label htmlFor="role-name">Role name</Label><Input id="role-name" value={editing.name} maxLength={40} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />{errors["name"] && <p role="alert" className="text-xs text-destructive">{errors["name"]}</p>}</div>
            <div className="space-y-1.5"><Label htmlFor="role-desc">Description (optional)</Label><Textarea id="role-desc" rows={2} maxLength={200} value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Permissions</Label><PermissionPicker value={editing.permissions} allowed={allowed} onChange={(v) => setEditing({ ...editing, permissions: v })} />{errors["permissions"] && <p role="alert" className="text-xs text-destructive">{errors["permissions"]}</p>}</div>
          </div>}
          <DialogFooter><Button disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save role"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <AlertDialog open={!!toDelete} onOpenChange={(o) => { if (!o) setToDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Delete the role “{toDelete?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>This cannot be undone. A role that people still hold cannot be deleted; change their role first.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => void remove()}>Delete role</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Panel>
  );
}
