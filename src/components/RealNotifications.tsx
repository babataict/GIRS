import { useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { EmptyState, PageHeader, Panel } from "@/components/shared";
import { cn } from "@/lib/utils";
import {
  KIND_LABEL, markNoticesRead, NOTIFICATION_KINDS, saveNotificationPreferences, useMyNotices, useNotificationPreferences, type NotificationKind,
} from "@/features/notifications";

const ago = (iso: string) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 60) return `${Math.max(m, 1)} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
};

/** Real-mode notifications: in-app list, read state and email preferences [FR-NOT-01, FR-NOT-03]. SMS is not used. */
export function RealNotifications() {
  const qc = useQueryClient();
  const { data: list } = useMyNotices();
  const { data: prefs } = useNotificationPreferences();
  const refresh = () => void qc.invalidateQueries({ queryKey: ["notices"] });
  const readAll = async () => { if (await markNoticesRead()) refresh(); };
  const readOne = async (id: string) => { if (await markNoticesRead([id])) refresh(); };
  const save = async (emailEnabled: boolean, muted: NotificationKind[]) => {
    if (await saveNotificationPreferences(emailEnabled, muted)) { toast.success("Preferences saved"); refresh(); } else toast.error("Could not save your preferences");
  };
  return (
    <>
      <PageHeader title="Notifications" actions={<Button variant="outline" onClick={() => void readAll()}>Mark all read</Button>} />
      <div className="grid gap-5 lg:grid-cols-3">
        <Panel className="lg:col-span-2">
          {!list || list.length === 0 ? <EmptyState title="You're all caught up" desc="New notifications will appear here." /> : (
            <ul className="divide-y">
              {list.map((n) => (
                <li key={n.id} className="flex gap-3 py-4">
                  <div className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-full", n.read_at ? "bg-muted text-muted-foreground" : "bg-accent text-primary")}><Bell className="h-4 w-4" /></div>
                  <div className="flex-1"><p className={cn("text-sm", !n.read_at && "font-semibold")}>{n.title}</p><p className="text-sm text-muted-foreground">{n.body}</p>
                    {!n.read_at && <button type="button" className="mt-1 text-xs text-primary hover:underline" onClick={() => void readOne(n.id)}>Mark as read</button>}</div>
                  <span className="whitespace-nowrap text-xs text-muted-foreground">{ago(n.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Email preferences" desc="Notices always appear here. Choose which ones are also emailed to you.">
          {prefs && <div className="space-y-4">
            <div className="flex items-center justify-between gap-3"><Label htmlFor="email-all" className="font-medium">Email me notices</Label><Switch id="email-all" checked={prefs.emailEnabled} onCheckedChange={(v) => void save(v, prefs.muted)} /></div>
            <ul className={cn("space-y-3", !prefs.emailEnabled && "opacity-50")}>
              {NOTIFICATION_KINDS.map((k) => (
                <li key={k} className="flex items-center justify-between gap-3 text-sm"><Label htmlFor={`k-${k}`} className="font-normal">{KIND_LABEL[k]}</Label>
                  <Switch id={`k-${k}`} disabled={!prefs.emailEnabled} checked={!prefs.muted.includes(k)} onCheckedChange={(v) => void save(prefs.emailEnabled, v ? prefs.muted.filter((x) => x !== k) : [...prefs.muted, k])} /></li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">Emails never contain your ID numbers or amounts; sign in to see details. Deadline reminders also need your reminders consent in the Privacy Center.</p>
          </div>}
        </Panel>
      </div>
    </>
  );
}

/** Header bell with the unread count, for taxpayers in real mode. */
export function NotificationBellBadge() {
  const { data } = useMyNotices();
  const unread = (data ?? []).filter((n) => !n.read_at).length;
  if (!unread) return null;
  return <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground" aria-label={`${unread} unread`}>{unread > 9 ? "9+" : unread}</span>;
}
