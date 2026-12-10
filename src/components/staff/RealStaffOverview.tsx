import { Link } from "@tanstack/react-router";
import { ClipboardList, FileCheck2, LifeBuoy, MessageSquareWarning } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader, StatCard } from "@/components/shared";
import { useAuth } from "@/lib/auth-context";
import { reviewState, useObjectionQueue, useReviewQueue } from "@/features/casework";
import { useTccQueue } from "@/features/clearance";
import { useTickets } from "@/features/support";

const greeting = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };

/** Real-mode overview for tax officers: counts from their own queues (RLS-scoped to their LGAs and assigned cases). */
export function RealStaffOverview() {
  const auth = useAuth();
  const { data: queue } = useReviewQueue();
  const { data: objections } = useObjectionQueue();
  const { data: tccs } = useTccQueue();
  const { data: tickets } = useTickets();
  const n = (x: unknown[] | undefined) => (x ? String(x.length) : "…");
  const waiting = queue?.filter((r) => reviewState(r).actionable);
  const mine = waiting?.filter((r) => r.assigned_officer === auth.userId);
  const scope = auth.lgaIds.length ? auth.lgaIds.join(", ") : "assigned cases";
  return (
    <>
      <PageHeader eyebrow="Staff workspace" title={greeting()} desc={`Signed in as Tax Officer · ${scope}. Every reveal of personal data is purpose-logged.`} />
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label="Returns waiting" value={n(waiting)} hint="Submitted or in review, in your scope" icon={ClipboardList} />
        <StatCard label="Assigned to you" value={n(mine)} hint="Returns you have taken" icon={ClipboardList} />
        <StatCard label="Open objections" value={n(objections)} hint="Sent back for review" icon={MessageSquareWarning} />
        <StatCard label="Clearance requests" value={n(tccs)} hint="Waiting for a decision" icon={FileCheck2} />
        <StatCard label="Support tickets" value={tickets ? String(tickets.filter((t) => t.status === "open").length) : "…"} hint="Waiting for a reply" icon={LifeBuoy} />
      </div>
      <div className="mt-6 flex flex-wrap gap-3">
        <Button asChild><Link to="/staff/review">Review returns</Link></Button>
        <Button asChild variant="outline"><Link to="/staff/search">Search taxpayers</Link></Button>
        <Button asChild variant="outline"><Link to="/staff/support">Support tickets</Link></Button>
      </div>
    </>
  );
}
