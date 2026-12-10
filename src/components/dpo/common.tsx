import { useEffect, useState } from "react";
import { Timer } from "lucide-react";
import { cn } from "@/lib/utils";

export const FieldError = ({ msg }: { msg?: string | undefined }) => (msg ? <p role="alert" className="text-xs text-destructive">{msg}</p> : null);

/** Live 72-hour countdown from detection [FR-DPO-03]. */
export function NdpcCountdown({ detected, status }: { detected: string; status: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (status === "notified") return <span className="text-xs text-muted-foreground">NDPC notified</span>;
  if (status === "closed") return <span className="text-xs text-muted-foreground">Closed</span>;
  if (now === null) return <span className="text-xs">…</span>;
  const left = Date.parse(detected) + 72 * 3600e3 - now;
  if (left <= 0) return <span className="text-xs font-semibold text-destructive">Deadline passed</span>;
  const h = Math.floor(left / 3600e3), m = Math.floor((left % 3600e3) / 60e3), s = Math.floor((left % 60e3) / 1000);
  return <span className={cn("inline-flex items-center gap-1 font-mono text-xs font-semibold", h < 24 ? "text-destructive" : "text-warning-foreground dark:text-warning")}><Timer className="h-3.5 w-3.5" />{String(h).padStart(2, "0")}:{String(m).padStart(2, "0")}:{String(s).padStart(2, "0")}</span>;
}

/** Days left against the statutory deadline (or the one extension) [FR-DPO-02]. */
export function SlaBar({ due, done }: { due: string; done: boolean }) {
  if (done) return <span className="text-xs text-muted-foreground">—</span>;
  const days = Math.ceil((Date.parse(due) - Date.now()) / 86400e3);
  const pct = Math.max(0, Math.min(100, (days / 30) * 100));
  return (
    <div className="w-32">
      <p className={cn("text-xs font-semibold", days < 0 ? "text-destructive" : days <= 7 ? "text-warning-foreground dark:text-warning" : "text-success")}>{days < 0 ? `${-days}d overdue` : `${days}d left`}</p>
      <div className="mt-1 h-1.5 rounded-full bg-muted"><div className={cn("h-full rounded-full", days < 0 ? "bg-destructive" : days <= 7 ? "bg-warning" : "bg-success")} style={{ width: `${days < 0 ? 100 : 100 - pct}%` }} /></div>
    </div>
  );
}
