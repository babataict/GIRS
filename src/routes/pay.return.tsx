import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CheckCircle2, Clock, Download, XCircle } from "lucide-react";
import { toast } from "sonner";
import { PublicLayout } from "@/layouts/PublicLayout";
import { Button } from "@/components/ui/button";
import { savePdf } from "@/lib/download";
import { payMessage, payReceipt, payStatus, recallClaim } from "@/features/public-pay";

export const Route = createFileRoute("/pay/return")({
  validateSearch: (s: Record<string, unknown>): { reference?: string } => (typeof s["reference"] === "string" ? { reference: s["reference"] } : {}),
  head: () => ({ meta: [{ title: "Payment status — GIRS e-Tax" }, { name: "robots", content: "noindex" }] }),
  component: PayReturn,
});

type State = "checking" | "paid" | "pending" | "failed" | "unknown";

/** Where the payment processor sends the payer back. The status is asked of the server, never read from the URL. */
function PayReturn() {
  const { reference } = Route.useSearch();
  const claim = reference ? recallClaim(reference) : null;
  const [state, setState] = useState<State>(reference && claim ? "checking" : "unknown");
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (!reference || !claim) return;
    let off = false;
    void (async () => {
      const r = await payStatus(reference, claim);
      if (off) return;
      if (!r.ok) return setState("unknown");
      setState(r.status);
      if (r.status === "pending" && tries < 6) setTimeout(() => !off && setTries((n) => n + 1), 3000);
    })();
    return () => { off = true; };
  }, [reference, claim, tries]);

  const receipt = async () => {
    if (!reference || !claim) return;
    const r = await payReceipt(reference, claim);
    if (!r.ok) return void toast.error(payMessage(r.error));
    savePdf(r.filename, r.pdfBase64);
  };

  return (
    <PublicLayout>
      <div className="mx-auto max-w-xl px-4 py-12">
        <h1 className="font-display text-[26px] leading-tight">Payment status</h1>
        <div className="card-soft mt-6 p-6" role="status" aria-live="polite">
          {state === "checking" && <p className="text-sm text-muted-foreground">Confirming your payment…</p>}
          {state === "paid" && (
            <div className="flex gap-3"><CheckCircle2 className="h-6 w-6 shrink-0 text-success" aria-hidden />
              <div><p className="font-semibold">Payment received</p><p className="mt-1 text-sm text-muted-foreground">Reference {reference}. Download your receipt now; it carries a QR code anyone can use to verify it.</p>
                <Button className="mt-4" onClick={() => void receipt()}><Download className="h-4 w-4" /> Download receipt</Button></div></div>
          )}
          {state === "pending" && (
            <div className="flex gap-3"><Clock className="h-6 w-6 shrink-0 text-muted-foreground" aria-hidden />
              <div><p className="font-semibold">Waiting for confirmation</p><p className="mt-1 text-sm text-muted-foreground">Reference {reference}. We have not heard back from the payment processor yet.</p>
                <Button className="mt-4" variant="outline" onClick={() => setTries((n) => n + 1)}>Check again</Button></div></div>
          )}
          {state === "failed" && (
            <div className="flex gap-3"><XCircle className="h-6 w-6 shrink-0 text-destructive" aria-hidden />
              <div><p className="font-semibold">Payment not completed</p><p className="mt-1 text-sm text-muted-foreground">You have not been charged. You can try again.</p>
                <Button asChild className="mt-4"><Link to="/pay">Try again</Link></Button></div></div>
          )}
          {state === "unknown" && (
            <div><p className="font-semibold">We cannot show this payment here</p><p className="mt-1 text-sm text-muted-foreground">Payment status is only shown in the browser that made the payment. If you paid, your bank or the processor will have confirmed it.</p>
              <Button asChild className="mt-4" variant="outline"><Link to="/pay">Back to Pay tax</Link></Button></div>
          )}
        </div>
      </div>
    </PublicLayout>
  );
}
