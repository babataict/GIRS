import { createFileRoute } from "@tanstack/react-router";
import { Bell, CreditCard, FileCheck2, FileText, ReceiptText, ScanSearch, LayoutDashboard, LifeBuoy, Receipt, ShieldCheck, User } from "lucide-react";
import { PortalShell, type NavGroup } from "@/layouts/PortalShell";
import { RequireAuth } from "@/components/RequireAuth";
import { useAuth } from "@/lib/auth-context";
import { useTaxpayerProfile } from "@/features/taxpayer";

export const Route = createFileRoute("/portal")({ component: PortalLayout });

const groups: NavGroup[] = [
  { label: "Taxes", items: [
    { title: "Dashboard", to: "/portal", icon: LayoutDashboard },
    { title: "File Returns", to: "/portal/returns", icon: FileText },
    { title: "Assessments", to: "/portal/assessments", icon: Receipt },
    { title: "Invoices", to: "/portal/invoices", icon: ReceiptText },
    { title: "Payments", to: "/portal/payments", icon: CreditCard },
    { title: "Tax Clearance", to: "/portal/clearance", icon: FileCheck2 },
    { title: "Verify receipt", to: "/verify", icon: ScanSearch },
  ] },
  { label: "Account", items: [
    { title: "My Profile", to: "/portal/profile", icon: User },
    { title: "Privacy Center", to: "/portal/privacy", icon: ShieldCheck },
    { title: "Notifications", to: "/portal/notifications", icon: Bell },
    { title: "Support", to: "/portal/support", icon: LifeBuoy },
  ] },
];

function PortalLayout() {
  const { data: taxpayer } = useTaxpayerProfile();
  const auth = useAuth();
  // Real accounts show their own identity; the mock profile name is for demo mode only.
  const shortName = auth.demo ? (taxpayer.name.split(" ")[0] ?? "") : (auth.email?.split("@")[0] ?? "Account");
  return (
    <RequireAuth rule="taxpayer-portal">
    <PortalShell
      label="Taxpayer Portal"
      groups={groups}
      headerRight={<div className="hidden items-center gap-2 sm:flex"><div className="grid h-8 w-8 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{shortName.slice(0, 2).toUpperCase()}</div><span className="text-sm font-medium">{shortName}</span></div>}
    />
    </RequireAuth>
  );
}
