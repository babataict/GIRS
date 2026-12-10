import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Check, Minus, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { DataTable, PageHeader, Panel, StatusBadge } from "@/components/shared";
import { PERMISSIONS, ROLE_MATRIX, useStaffUsers } from "@/features/admin";
import { pageMeta } from "@/lib/meta";
import { isDemoMode } from "@/lib/supabase";
import { RealUsers } from "@/components/admin/RealUsers";

export const Route = createFileRoute("/staff/users")({ head: pageMeta("Users & roles", "Manage staff accounts and permissions."), component: () => (isDemoMode ? <Users /> : <RealUsers />) });

function Users() {
  const { data: staffUsers } = useStaffUsers();
  const [users, setUsers] = useState(staffUsers);
  return (
    <>
      <PageHeader title="Users & roles" desc="Role-based access control with least privilege." actions={<Button onClick={() => toast("Invite sent (demo)")}><UserPlus className="h-4 w-4" /> Invite user</Button>} />
      <Panel title="Staff accounts">
        <DataTable head={["Name", "Email", "Role", "MFA", "Last login", "Active"]}>
          {users.map((u, i) => (
            <tr key={u.email}><td className="font-medium">{u.name}</td><td className="text-muted-foreground">{u.email}</td><td>{u.role}</td><td><StatusBadge status={u.mfa ? "Active" : "Disputed"} /></td><td>{u.last}</td>
              <td><Switch aria-label={`Active ${u.name}`} checked={u.active} onCheckedChange={(v) => { setUsers(users.map((x, j) => j === i ? { ...x, active: v } : x)); toast.success(`${u.name} ${v ? "activated" : "deactivated"}`); }} /></td></tr>
          ))}
        </DataTable>
      </Panel>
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
    </>
  );
}
