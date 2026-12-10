import { useState, useEffect, type ReactNode } from "react";
import { cva } from "class-variance-authority";
import { Eye, EyeOff, Lock, ShieldCheck, Info, Inbox } from "lucide-react";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import type { Status } from "@/features/types";

/** Brand lockup: title and subtitle only, no icon. `short` uses the abbreviated subtitle for the narrow sidebar. */
export function Logo({ light = false, short = false }: { light?: boolean; short?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <img src="/logo.jpeg" alt="" width={40} height={40} className="h-10 w-10 shrink-0 rounded-full" />
      <div className="leading-tight">
        <div className={cn("font-display text-[17px]", light ? "text-navy-foreground" : "text-foreground")}>
          GIRS <span className="font-sans text-[14px] font-medium tracking-wide">e-Tax</span>
        </div>
        <div className={cn("hidden text-[10.5px] tracking-wide sm:block", light ? "text-navy-foreground/70" : "text-muted-foreground")}>
          {short ? "Gombe State IRS" : "Gombe State Internal Revenue Service"}
        </div>
      </div>
    </div>
  );
}

const statusVariants = cva("inline-flex items-center gap-1.5 rounded-[3px] border px-1.5 py-px text-[11.5px] font-medium whitespace-nowrap", {
  variants: {
    tone: {
      success: "border-success/25 bg-success/8 text-success",
      warning: "border-warning/40 bg-warning/12 text-warning-foreground dark:text-warning",
      danger: "border-destructive/25 bg-destructive/8 text-destructive",
      info: "border-info/25 bg-info/8 text-info",
      neutral: "border-border bg-muted text-muted-foreground",
    },
  },
});

const TONE: Record<string, "success" | "warning" | "danger" | "info" | "neutral"> = {
  Settled: "success", Paid: "success", Approved: "success", Issued: "success", Completed: "success", Active: "success", Success: "success", Closed: "neutral", Notified: "info",
  Pending: "warning", "In Review": "info", Assessed: "info", "Awaiting approval": "warning", Queried: "neutral",
  Unpaid: "warning", Cancelled: "neutral", Restricted: "warning", Open: "warning", Investigating: "warning", Contained: "info", Draft: "neutral",
  Disputed: "danger", Failed: "danger", Rejected: "danger", Overdue: "danger", Withdrawn: "neutral",
  Low: "neutral", Medium: "warning", High: "danger", Critical: "danger",
};

export function StatusBadge({ status }: { status: Status | string }) {
  return <span className={statusVariants({ tone: TONE[status] ?? "neutral" })}><span className="h-1.5 w-1.5 rounded-[1px] bg-current" aria-hidden />{status}</span>;
}

export function EncryptedBadge({ label = "Data encrypted" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
      <Lock className="h-3 w-3 text-primary" aria-hidden /> {label}
    </span>
  );
}

export function MaskedValue({ masked, full, onReveal }: { masked: string; full: string; onReveal?: () => boolean }) {
  const [shown, setShown] = useState(false);
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-sm">
      {shown ? full : masked}
      <button
        type="button"
        onClick={() => { if (!shown && onReveal && !onReveal()) return; setShown((s) => !s); }}
        className="rounded p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        aria-label={shown ? "Hide value" : "Reveal value"}
      >
        {shown ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
      </button>
    </span>
  );
}

export function WhyTip({ text }: { text: string }) {
  return (
    <TooltipProvider delayDuration={100}>
      <Tooltip>
        <TooltipTrigger type="button" className="inline-flex items-center gap-1 text-xs text-primary hover:underline" aria-label="Why we need this">
          <Info className="h-3.5 w-3.5" /> Why we need this
        </TooltipTrigger>
        <TooltipContent className="max-w-xs">{text}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

export function PageHeader({ title, desc, actions, eyebrow }: { title: string; desc?: string; actions?: ReactNode; eyebrow?: string }) {
  return (
    <div className="mb-7 flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow mb-1.5">{eyebrow}</p>}
        <h1 className="font-display text-[28px] leading-tight sm:text-[32px]">{title}</h1>
        {desc && <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">{desc}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** A key figure: label, tabular value, footnote. The icon stays small and quiet. */
export function StatCard({ label, value, hint, icon: Icon, tone = "primary" }: { label: string; value: string; hint?: string; icon: React.ElementType; tone?: "primary" | "gold" | "navy" | "danger" }) {
  return (
    <div className="card-soft px-5 pb-4 pt-5">
      <div className="flex items-center justify-between gap-2">
        <p className="eyebrow">{label}</p>
        <Icon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
      </div>
      <p className={cn("num mt-2 text-[26px] font-semibold leading-none tracking-tight", tone === "danger" && "text-destructive")}>{value}</p>
      {hint && <p className="mt-2 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function Panel({ title, desc, actions, children, className }: { title?: string; desc?: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("card-soft", className)}>
      {title && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3.5">
          <div>
            <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
            {desc && <p className="mt-0.5 text-xs text-muted-foreground">{desc}</p>}
          </div>
          {actions}
        </div>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

export function EmptyState({ title, desc }: { title: string; desc?: string }) {
  return (
    <div className="flex flex-col items-start justify-center rounded-[var(--radius)] border border-dashed bg-muted/40 px-5 py-6">
      <Inbox className="h-5 w-5 text-muted-foreground" aria-hidden />
      <p className="mt-2 text-sm font-medium">{title}</p>
      {desc && <p className="mt-0.5 text-sm text-muted-foreground">{desc}</p>}
    </div>
  );
}

/** Simulates a short network load so skeletons are visible with mock data. */
export function useFakeLoading(ms = 600) {
  const [loading, setLoading] = useState(true);
  useEffect(() => { const t = setTimeout(() => setLoading(false), ms); return () => clearTimeout(t); }, [ms]);
  return loading;
}

export function TableSkeleton({ rows = 4 }: { rows?: number }) {
  return <div className="space-y-2">{Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>;
}

export function DataTable({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="-mx-5 overflow-x-auto first:-mt-5 last:-mb-5">
      <table className="num w-full text-sm">
        <thead>
          <tr className="border-y bg-muted/60 text-left text-[11px] uppercase tracking-[0.06em] text-muted-foreground">
            {head.map((h, i) => <th key={`${h}-${i}`} scope="col" className="px-5 py-2 font-semibold whitespace-nowrap">{h}</th>)}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-b [&>tr:last-child]:border-0 [&>tr:hover]:bg-muted/40 [&_td]:px-5 [&_td]:py-2.5">{children}</tbody>
      </table>
    </div>
  );
}
