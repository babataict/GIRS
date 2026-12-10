import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PAGE_SIZE } from "@/features/admin-ops";

export function Pager({ page, total, onPage }: { page: number; total: number; onPage: (p: number) => void }) {
  if (total <= PAGE_SIZE) return total ? <p className="mt-3 text-xs text-muted-foreground">{total} record{total === 1 ? "" : "s"}</p> : null;
  const last = Math.ceil(total / PAGE_SIZE) - 1;
  const from = page * PAGE_SIZE + 1, to = Math.min(total, (page + 1) * PAGE_SIZE);
  return (
    <div className="mt-4 flex items-center justify-between text-xs text-muted-foreground">
      <span>{from}–{to} of {total}</span>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={page <= 0} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft className="h-3.5 w-3.5" /> Previous</Button>
        <Button size="sm" variant="outline" disabled={page >= last} onClick={() => onPage(page + 1)} aria-label="Next page">Next <ChevronRight className="h-3.5 w-3.5" /></Button>
      </div>
    </div>
  );
}
