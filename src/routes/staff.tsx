import { createFileRoute, Navigate, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import {
  Activity, Banknote, BarChart3, CheckSquare, ClipboardList, Contact, Database, FileBarChart, FileSearch, FileWarning, Gauge, LifeBuoy,
  KeyRound, Landmark, LayoutDashboard, ListChecks, Percent, Receipt, ScanSearch, ScrollText, Search, ShieldAlert, Timer, Users,
} from "lucide-react";
import { PortalShell, type NavGroup } from "@/layouts/PortalShell";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RoleProvider, ROLES, useRole, type Role } from "@/components/staff/role";
import { RequireAuth } from "@/components/RequireAuth";
import { useAuth } from "@/lib/auth-context";
import { STAFF_ROLE_LABEL, isStaffRole } from "@/lib/roles";
import { useCan, useMyPermissions } from "@/features/admin-ops";
import type { PermissionKey } from "../../supabase/functions/_shared/permissions.ts";

export const Route = createFileRoute("/staff")({ component: StaffRoot });

function StaffRoot() {
  const auth = useAuth();
  const initialRole = isStaffRole(auth.role) ? STAFF_ROLE_LABEL[auth.role] : "Tax Officer";
  return (
    <RequireAuth rule="staff-portal">
      {/* key: a different account must never inherit the previous role state */}
      <RoleProvider key={auth.userId ?? "demo"} initialRole={initialRole}>
        <StaffLayout />
      </RoleProvider>
    </RequireAuth>
  );
}

const NAV: Record<Role, NavGroup[]> = {
  "Tax Officer": [{ label: "Tax Officer", items: [
    { title: "Overview", to: "/staff", icon: LayoutDashboard },
    { title: "Taxpayer search", to: "/staff/search", icon: Search },
    { title: "Review returns", to: "/staff/review", icon: ClipboardList },
    { title: "Verify receipt", to: "/verify", icon: ScanSearch },
    { title: "Support tickets", to: "/staff/support", icon: LifeBuoy },
  ] }],
  "Data Protection Officer": [{ label: "Data Protection", items: [
    { title: "DPO dashboard", to: "/staff/dpo", icon: Gauge },
    { title: "Rights requests", to: "/staff/dsr", icon: Timer },
    { title: "Support tickets", to: "/staff/support", icon: LifeBuoy },
    { title: "Breach management", to: "/staff/breaches", icon: ShieldAlert },
    { title: "DPIA register", to: "/staff/dpia", icon: FileWarning },
    { title: "Retention schedule", to: "/staff/retention", icon: Database },
    { title: "ROPA", to: "/staff/ropa", icon: ListChecks },
    { title: "Compliance report", to: "/staff/report", icon: FileBarChart },
  ] }],
  "System Admin": [
    { label: "Platform", items: [
      { title: "Overview", to: "/staff", icon: Activity },
      { title: "Taxpayers", to: "/staff/taxpayers", icon: Contact },
      { title: "Invoices", to: "/staff/invoices", icon: Receipt },
      { title: "Payments", to: "/staff/payments", icon: Banknote },
      { title: "Verify receipt", to: "/verify", icon: ScanSearch },
    ] },
    { label: "Revenue", items: [
      { title: "Manage MDAs", to: "/staff/mdas", icon: Landmark },
      { title: "Approvals queue", to: "/staff/approvals", icon: CheckSquare },
      { title: "Revenue analytics", to: "/staff/analytics", icon: BarChart3 },
      { title: "Collection reports", to: "/staff/reports", icon: FileBarChart },
      { title: "Tax rules", to: "/staff/tax-rules", icon: Percent },
    ] },
    { label: "Administration", items: [
      { title: "Users & roles", to: "/staff/users", icon: Users },
      { title: "Audit logs", to: "/staff/audit", icon: ScrollText },
      { title: "Security settings", to: "/staff/security", icon: KeyRound },
    ] },
  ],
};

/** Admin pages that need a permission. Anything not listed is open to every System Admin. */
const PAGE_PERMISSION: Record<string, PermissionKey> = {
  "/staff/taxpayers": "taxpayers.view", "/staff/invoices": "invoices.view", "/staff/payments": "payments.view", "/staff/mdas": "mdas.manage",
  "/staff/analytics": "analytics.view", "/staff/reports": "reports.view", "/staff/users": "users.manage",
};

const HOME: Record<Role, "/staff" | "/staff/dpo"> = { "Tax Officer": "/staff", "Data Protection Officer": "/staff/dpo", "System Admin": "/staff" };

function StaffLayout() {
  const { role, setRole } = useRole();
  const auth = useAuth();
  const nav = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });
  // Demo only: deep links pick the matching demo role so the sidebar fits the page.
  useEffect(() => {
    if (!auth.demo) return;
    const owner = (Object.keys(NAV) as Role[]).find((r) => NAV[r].some((g) => g.items.some((i) => i.to === path && i.to !== "/staff")));
    if (owner && owner !== role) setRole(owner);
  }, [path]);
  // Real sessions: the role comes from the signed token, and pages outside it bounce home.
  const can = useCan();
  const loaded = useMyPermissions().isSuccess;
  const usersOrRoles = can("users.manage") || can("roles.manage");
  const permitted = (to: string) => auth.demo || !loaded || role !== "System Admin" || !(to in PAGE_PERMISSION) || (to === "/staff/users" ? usersOrRoles : can(PAGE_PERMISSION[to]!));
  const groups = NAV[role].map((g) => ({ ...g, items: g.items.filter((i) => permitted(i.to)) })).filter((g) => g.items.length > 0);
  const allowed = groups.some((g) => g.items.some((i) => i.to === path));
  if (!auth.demo && !allowed) return <Navigate to={HOME[role]} replace />;
  return (
    <PortalShell
      label="Staff Portal"
      groups={groups}
      headerRight={
        auth.demo ? (
        <div className="flex items-center gap-2">
          <span className="hidden text-xs text-muted-foreground lg:inline"><FileSearch className="mr-1 inline h-3 w-3" />Demo role</span>
          <Select value={role} onValueChange={(v) => { setRole(v as Role); nav({ to: HOME[v as Role] }); }}>
            <SelectTrigger className="h-9 w-[170px] sm:w-[210px]" aria-label="Switch demo role"><SelectValue>{role}</SelectValue></SelectTrigger>
            <SelectContent>{ROLES.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        ) : (
          <span className="text-sm font-medium">{role}</span>
        )
      }
    />
  );
}
