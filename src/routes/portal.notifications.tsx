import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader, Panel } from "@/components/shared";
import { useNotifications } from "@/features/notifications";
import { pageMeta } from "@/lib/meta";
import { isDemoMode } from "@/lib/supabase";
import { RealNotifications } from "@/components/RealNotifications";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/portal/notifications")({ head: pageMeta("Notifications", "Your alerts and messages."), component: () => (isDemoMode ? <Notifications /> : <RealNotifications />) });

function Notifications() {
  const { data: notifications } = useNotifications();
  const [list, setList] = useState(notifications);
  return (
    <>
      <PageHeader title="Notifications" actions={<><Button variant="outline" onClick={() => setList(list.map((n) => ({ ...n, read: true })))}>Mark all read</Button><Button variant="ghost" onClick={() => setList([])}>Clear</Button></>} />
      <Panel>
        {list.length === 0 ? <EmptyState title="You're all caught up" desc="New notifications will appear here." /> : (
          <ul className="divide-y">
            {list.map((n) => (
              <li key={n.id} className="flex gap-3 py-4">
                <div className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-full", n.read ? "bg-muted text-muted-foreground" : "bg-accent text-primary")}><Bell className="h-4 w-4" /></div>
                <div className="flex-1"><p className={cn("text-sm", !n.read && "font-semibold")}>{n.title}</p><p className="text-sm text-muted-foreground">{n.body}</p></div>
                <span className="text-xs text-muted-foreground">{n.time}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
