import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { BadgeCheck, ShieldAlert } from "lucide-react";
import { PublicLayout } from "@/layouts/PublicLayout";
import { formatKobo } from "@/lib/format";
import { isDemoMode } from "@/lib/supabase";
import type { PublicDocument } from "../../supabase/functions/_shared/docsign.ts";

export const Route = createFileRoute("/verify/$code")({
  validateSearch: (s: Record<string, unknown>): { s?: string } => (typeof s["s"] === "string" ? { s: s["s"] } : {}),
  head: () => ({ meta: [{ title: "Verify a document — GIRS e-Tax" }, { name: "description", content: "Check a GIRS receipt or Tax Clearance Certificate." }, { name: "robots", content: "noindex" }] }),
  component: Verify,
});

type State = { phase: "loading" } | { phase: "unavailable" } | { phase: "limited" } | { phase: "notfound" } | { phase: "found"; doc: PublicDocument };

/** Public check of a receipt or certificate from its QR code. Shows the minimum: no sign-in, no full TIN. */
function Verify() {
  const { code } = Route.useParams();
  const { s } = Route.useSearch();
  const [state, setState] = useState<State>({ phase: "loading" });

  useEffect(() => {
    if (isDemoMode) return setState({ phase: "unavailable" });
    let cancelled = false;
    setState({ phase: "loading" });
    void (async () => {
      try {
        const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/verify-document`, {
          method: "POST",
          headers: { "content-type": "application/json", apikey: import.meta.env.VITE_SUPABASE_ANON_KEY ?? "" },
          body: JSON.stringify({ code, sig: s }),
        });
        const j = (await res.json().catch(() => ({}))) as { ok?: boolean; found?: boolean; document?: PublicDocument };
        if (cancelled) return;
        if (res.status === 429) return setState({ phase: "limited" });
        setState(res.ok && j.ok && j.found && j.document ? { phase: "found", doc: j.document } : res.ok && j.ok ? { phase: "notfound" } : { phase: "unavailable" });
      } catch {
        if (!cancelled) setState({ phase: "unavailable" });
      }
    })();
    return () => { cancelled = true; };
  }, [code, s]);

  return (
    <PublicLayout>
      <div className="mx-auto max-w-xl px-4 py-12">
        <h1 className="font-display text-[26px] leading-tight">Verify a document</h1>
        <div className="card-soft mt-6 p-6" role="status" aria-live="polite">
          {state.phase === "loading" && <p className="text-sm text-muted-foreground">Checking…</p>}
          {state.phase === "unavailable" && <p className="text-sm">Verification is not available right now. Please try again later.</p>}
          {state.phase === "limited" && <p className="text-sm">Too many checks from this connection. Please wait a few minutes and try again.</p>}
          {state.phase === "notfound" && (
            <div className="flex gap-3"><ShieldAlert className="h-6 w-6 shrink-0 text-destructive" aria-hidden /><div><p className="font-semibold">We could not verify this document</p><p className="mt-1 text-sm text-muted-foreground">The code or signature does not match our records. Treat the document as unverified.</p></div></div>
          )}
          {state.phase === "found" && <Result doc={state.doc} />}
        </div>
        <p className="mt-4 text-sm"><Link to="/verify" className="text-primary underline">Verify another document</Link></p>
      </div>
    </PublicLayout>
  );
}

function Result({ doc }: { doc: PublicDocument }) {
  const ok = doc.valid;
  const rows: [string, string][] = doc.kind === "tcc"
    ? [["Certificate", doc.certificateNo], ["Holder", doc.name], ["TIN", doc.tin], ["Valid until", doc.validUntil ?? "—"]]
    : [["Receipt", doc.receiptNo], ["TIN", doc.tin], ["Tax type", doc.taxType], ["Amount", formatKobo(doc.amountKobo)], ["Paid on", doc.paidOn]];
  const headline = ok ? (doc.kind === "tcc" ? "Valid Tax Clearance Certificate" : "Genuine payment receipt") : doc.kind === "tcc" && doc.status === "expired" ? "This certificate has expired" : "This document is not valid";
  return (
    <div>
      <div className="flex items-center gap-3">{ok ? <BadgeCheck className="h-7 w-7 text-success" aria-hidden /> : <ShieldAlert className="h-7 w-7 text-destructive" aria-hidden />}<p className="text-lg font-semibold">{headline}</p></div>
      <dl className="mt-5 grid grid-cols-2 gap-4 text-sm">{rows.map(([k, v]) => <div key={k}><dt className="text-xs uppercase text-muted-foreground">{k}</dt><dd className="font-medium">{v}</dd></div>)}</dl>
    </div>
  );
}
