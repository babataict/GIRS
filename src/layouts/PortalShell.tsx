import { Link, Outlet, useRouterState, type LinkProps } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { Bell, Lock, LogOut, ShieldCheck } from "lucide-react";
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger, SidebarFooter,
} from "@/components/ui/sidebar";
import { Logo } from "@/components/shared";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useAuth } from "@/lib/auth-context";
import { signOut } from "@/lib/auth-actions";
import { NotificationBellBadge } from "@/components/RealNotifications";

export type NavItem = { title: string; to: NonNullable<LinkProps["to"]>; icon: React.ElementType };
export type NavGroup = { label: string; items: NavItem[] };

export function PortalShell({ groups, headerRight, footer, label }: { groups: NavGroup[]; headerRight?: ReactNode; footer?: ReactNode; label: string }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const auth = useAuth();
  const [confirmOut, setConfirmOut] = useState(false);
  const isStaff = auth.role !== null && auth.role !== "taxpayer" && auth.role !== "business_agent";
  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full">
        <Sidebar collapsible="icon">
          <SidebarHeader className="border-b border-sidebar-border px-3 py-4"><Logo short /></SidebarHeader>
          <SidebarContent>
            {groups.map((g) => (
              <SidebarGroup key={g.label}>
                <SidebarGroupLabel className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">{g.label}</SidebarGroupLabel>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {g.items.map((it) => (
                      <SidebarMenuItem key={it.title}>
                        <SidebarMenuButton asChild isActive={path === it.to} tooltip={it.title} className="relative rounded-[3px] data-[active=true]:font-semibold data-[active=true]:before:absolute data-[active=true]:before:inset-y-1.5 data-[active=true]:before:left-0 data-[active=true]:before:w-[3px] data-[active=true]:before:bg-primary">
                          <Link to={it.to}><it.icon className="h-4 w-4" /><span>{it.title}</span></Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            ))}
          </SidebarContent>
          {footer && <SidebarFooter>{footer}</SidebarFooter>}
        </Sidebar>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="rule-brass sticky top-0 z-20 flex h-14 items-center gap-3 border-b bg-card px-3 sm:px-6">
            <SidebarTrigger aria-label="Toggle sidebar" />
            <span className="hidden h-5 w-px bg-border sm:block" aria-hidden />
            <span className="hidden text-sm font-semibold sm:inline">{label}</span>
            <span className="hidden items-center gap-1.5 text-xs text-muted-foreground md:inline-flex"><Lock className="h-3 w-3" /> Encrypted session</span>
            <div className="ml-auto flex items-center gap-2">
              {!auth.demo && isStaff && auth.aal !== "aal2" && auth.mfaEnrolled === false && (
                <Link to="/mfa" className="hidden items-center gap-1.5 text-xs text-primary hover:underline lg:inline-flex"><ShieldCheck className="h-3.5 w-3.5" aria-hidden /> Turn on two-step verification</Link>
              )}
              {headerRight}
              <ThemeToggle />
              {auth.status === "authenticated" && (
                <button type="button" onClick={() => setConfirmOut(true)} className="rounded-[3px] p-2 hover:bg-muted" aria-label="Sign out">
                  <LogOut className="h-4 w-4" />
                </button>
              )}
              <Link to="/portal/notifications" className="relative rounded-[3px] p-2 hover:bg-muted" aria-label="Notifications"><Bell className="h-4 w-4" />{!auth.demo && (auth.role === "taxpayer" || auth.role === "business_agent") && <NotificationBellBadge />}</Link>
            </div>
          </header>
          <main className="mx-auto w-full max-w-[1240px] flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8"><Outlet /></main>
        </div>
      </div>
      <AlertDialog open={confirmOut} onOpenChange={setConfirmOut}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sign out?</AlertDialogTitle>
            <AlertDialogDescription>You will need your password{isStaff ? " (and authenticator code, if enabled)" : ""} to sign in again.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Stay signed in</AlertDialogCancel>
            <AlertDialogAction onClick={() => void signOut()}>Sign out</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SidebarProvider>
  );
}
