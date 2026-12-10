import { createFileRoute, Navigate, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { PublicLayout } from "@/layouts/PublicLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getTotpStatus, signOut, startTotpEnrolment, verifyTotp } from "@/lib/auth-actions";
import { useAuth } from "@/lib/auth-context";
import { homePathFor, safeRedirect } from "@/lib/roles";
import { pageMeta } from "@/lib/meta";

export const Route = createFileRoute("/mfa")({
  validateSearch: (s: Record<string, unknown>): { redirect?: string } => {
    const redirect = safeRedirect(s["redirect"]);
    return redirect ? { redirect } : {};
  },
  head: pageMeta("Two-step verification", "Verify your sign-in with an authenticator app."),
  component: Mfa,
});

type Step = { kind: "loading" } | { kind: "challenge"; factorId: string } | { kind: "enrol"; factorId: string; qrCode: string; secret: string } | { kind: "error" };

function Mfa() {
  const auth = useAuth();
  const nav = useNavigate();
  const { redirect } = Route.useSearch();
  const [step, setStep] = useState<Step>({ kind: "loading" });
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const signedIn = auth.status === "authenticated";

  useEffect(() => {
    if (!signedIn || auth.aal === "aal2") return;
    let cancelled = false;
    void (async () => {
      const { verifiedFactorId } = await getTotpStatus();
      if (cancelled) return;
      if (verifiedFactorId) return setStep({ kind: "challenge", factorId: verifiedFactorId });
      const enrol = await startTotpEnrolment();
      if (cancelled) return;
      setStep(enrol ? { kind: "enrol", ...enrol } : { kind: "error" });
    })();
    return () => { cancelled = true; };
  }, [signedIn, auth.aal]);

  if (auth.demo) return <Navigate to="/staff" replace />;
  if (auth.status === "loading") return <PublicLayout><p className="p-16 text-center text-sm text-muted-foreground">Loading…</p></PublicLayout>;
  if (!signedIn) return <Navigate to="/login" search={redirect ? { redirect } : {}} replace />;
  if (auth.aal === "aal2") return <Navigate to={redirect ?? homePathFor(auth.role)} replace />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step.kind !== "challenge" && step.kind !== "enrol") return;
    setBusy(true);
    setError(null);
    const r = await verifyTotp(step.factorId, code.trim());
    setBusy(false);
    if (r.ok) void nav({ to: redirect ?? homePathFor(auth.role) });
    else setError("That code is incorrect or has expired.");
  };

  return (
    <PublicLayout>
      <div className="mx-auto flex max-w-md flex-col px-4 py-16">
        <div className="card-soft p-7">
          <div className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-primary" aria-hidden /><h1 className="font-display text-[26px] leading-tight">Two-step verification</h1></div>
          {step.kind === "loading" && <p className="mt-4 text-sm text-muted-foreground">Preparing…</p>}
          {step.kind === "error" && <p role="alert" className="mt-4 text-sm text-destructive">We could not start verification. Please sign in again.</p>}
          {(step.kind === "challenge" || step.kind === "enrol") && (
            <form className="mt-4 space-y-4" onSubmit={submit}>
              {step.kind === "enrol" ? (
                <>
                  <p className="text-sm text-muted-foreground">{auth.role === "system_admin" ? "Administrator accounts need an authenticator app." : "Two-step verification is optional for your role but recommended."} Scan this QR code with Google Authenticator, Microsoft Authenticator or similar, then enter the 6-digit code.</p>
                  <img src={step.qrCode} alt="QR code for your authenticator app" className="mx-auto h-44 w-44 rounded-lg border bg-white p-2" />
                  <p className="text-center text-xs text-muted-foreground">Can't scan? Enter this key manually: <span className="select-all font-mono">{step.secret}</span></p>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">Enter the 6-digit code from your authenticator app.</p>
              )}
              <div className="space-y-1.5"><Label htmlFor="totp">Authenticator code</Label><Input id="totp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" required value={code} onChange={(e) => setCode(e.target.value)} /></div>
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              <Button type="submit" className="w-full" disabled={busy}>Verify</Button>
              {step.kind === "enrol" && auth.role !== "system_admin" && (
                <Button type="button" variant="ghost" className="w-full" onClick={() => void nav({ to: redirect ?? homePathFor(auth.role) })}>Skip for now</Button>
              )}
            </form>
          )}
          <button type="button" className="mt-6 w-full text-center text-sm text-primary hover:underline" onClick={() => void signOut().then(() => nav({ to: "/login", search: {} }))}>Sign out</button>
        </div>
      </div>
    </PublicLayout>
  );
}
