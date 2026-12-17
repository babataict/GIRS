import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { ShieldCheck } from "lucide-react";
import { PublicLayout } from "@/layouts/PublicLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { pageMeta } from "@/lib/meta";
import { parseTypedDocument } from "../../supabase/functions/_shared/docsign.ts";

export const Route = createFileRoute("/verify/")({
  head: pageMeta("Verify a receipt", "Check that a GIRS payment receipt or Tax Clearance Certificate is genuine."),
  component: VerifyForm,
});

/** Public check by typing the number and signature printed on the document. The number alone is guessable, so both are needed [FR-PAY-04, FR-TCC-04]. */
function VerifyForm() {
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [sig, setSig] = useState("");
  const [error, setError] = useState(false);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const doc = parseTypedDocument(code, sig);
    setError(!doc);
    if (doc) void navigate({ to: "/verify/$code", params: { code: doc.code }, search: { s: doc.sig } });
  };

  return (
    <PublicLayout>
      <div className="mx-auto max-w-xl px-4 py-12">
        <h1 className="font-display text-[26px] leading-tight">Verify a receipt</h1>
        <p className="mt-2 text-sm text-muted-foreground">Check that a GIRS payment receipt or Tax Clearance Certificate is genuine. You can also scan the QR code on the document.</p>
        <form className="card-soft mt-6 space-y-4 p-6" onSubmit={submit} noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="v-code">Receipt or certificate number</Label>
            <Input id="v-code" className="font-mono" placeholder="RCT-26-100001" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={40} value={code} onChange={(e) => setCode(e.target.value)} aria-invalid={error} aria-describedby={error ? "v-error" : undefined} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="v-sig">Digital signature</Label>
            <Input id="v-sig" className="font-mono" placeholder="16 letters and digits" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={40} value={sig} onChange={(e) => setSig(e.target.value)} aria-invalid={error} aria-describedby={error ? "v-hint v-error" : "v-hint"} />
            <p id="v-hint" className="text-xs text-muted-foreground">Printed at the bottom of the document.</p>
          </div>
          {error && <p id="v-error" role="alert" className="text-sm text-destructive">Check both entries. The number looks like RCT-26-100001, and the signature has 16 characters (0 to 9 and a to f).</p>}
          <Button type="submit"><ShieldCheck className="h-4 w-4" /> Verify</Button>
        </form>
      </div>
    </PublicLayout>
  );
}
