import { createFileRoute, Link, Navigate, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Lock } from "lucide-react";
import { PublicLayout } from "@/layouts/PublicLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/PasswordInput";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { EncryptedBadge } from "@/components/shared";
import { sendSignInOtp, signInWithPassword, verifySignInOtp } from "@/lib/auth-actions";
import { homePathFor, safeRedirect } from "@/lib/roles";
import { useAuth } from "@/lib/auth-context";
import { isAuthConfigured, isDemoMode } from "@/lib/supabase";

export const Route = createFileRoute("/login")({
  validateSearch: (s: Record<string, unknown>): { redirect?: string; reason?: "idle" } => {
    const redirect = safeRedirect(s["redirect"]);
    return { ...(redirect ? { redirect } : {}), ...(s["reason"] === "idle" ? { reason: "idle" as const } : {}) };
  },
  head: () => ({
    meta: [
      { title: "Sign in — GIRS e-Tax" },
      { name: "description", content: "Sign in to your Gombe State taxpayer or staff account." },
      { property: "og:title", content: "Sign in — GIRS e-Tax" },
      { property: "og:description", content: "Secure access to GIRS e-Tax." },
    ],
  }),
  component: Login,
});

type Kind = "taxpayer" | "staff";

function Login() {
  const { reason, redirect } = Route.useSearch();
  const auth = useAuth();
  // Already signed in: go back to the dashboard (or where they were heading) instead of showing the form.
  if (!auth.demo && auth.status === "authenticated") return <Navigate to={redirect ?? homePathFor(auth.role)} replace />;
  return (
    <PublicLayout>
      <div className="mx-auto grid max-w-[1040px] gap-12 px-4 py-14 sm:px-6 lg:grid-cols-[1fr_440px] lg:py-20">
        <aside className="hidden lg:block">
          <p className="eyebrow">GIRS e-Tax</p>
          <p className="font-display mt-3 text-[34px] leading-[1.15]">Your tax account, held to the standard of the Nigeria Data Protection Act.</p>
          <ul className="mt-8 divide-y border-y text-sm">
            {[
              ["Taxpayers", "File returns, pay assessments, download receipts and request a Tax Clearance Certificate."],
              ["GIRS staff", "Sign in with your work email. Administrators need an authenticator app; for other staff it is optional."],
              ["Security", "Accounts lock for 15 minutes after five failed attempts. Sessions end after inactivity."],
            ].map(([t, d]) => <li key={t} className="grid grid-cols-[7rem_1fr] gap-4 py-4"><span className="font-semibold">{t}</span><span className="text-muted-foreground">{d}</span></li>)}
          </ul>
        </aside>
        <div className="card-soft rule-brass self-start p-7">
          <div className="flex items-center justify-between"><h1 className="font-display text-[26px] leading-tight">Sign in</h1><EncryptedBadge /></div>
          {reason === "idle" && <p role="status" className="mt-3 rounded-lg bg-accent p-3 text-sm text-accent-foreground">You were signed out after a period of inactivity.</p>}
          {!isDemoMode && !isAuthConfigured && <p role="alert" className="mt-3 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">Sign-in is not available right now.</p>}
          <Tabs defaultValue="taxpayer" className="mt-6">
            <TabsList className="grid w-full grid-cols-2"><TabsTrigger value="taxpayer">Taxpayer</TabsTrigger><TabsTrigger value="staff">GIRS Staff</TabsTrigger></TabsList>
            {(["taxpayer", "staff"] as const).map((k) => (
              <TabsContent key={k} value={k}><LoginForm kind={k} /></TabsContent>
            ))}
          </Tabs>
          <p className="mt-6 text-center text-sm text-muted-foreground">New taxpayer? <Link to="/register" className="font-medium text-primary hover:underline">Register for a TIN</Link></p>
        </div>
      </div>
    </PublicLayout>
  );
}

const ERRORS = {
  invalid_credentials: "Incorrect email or password.",
  not_configured: "Sign-in is not available right now.",
  server_error: "Something went wrong. Please try again.",
} as const;

function LoginForm({ kind }: { kind: Kind }) {
  const nav = useNavigate();
  const { redirect } = Route.useSearch();
  const [mode, setMode] = useState<"password" | "otp-send" | "otp-verify">("password");
  const [email, setEmail] = useState("");
  const [secret, setSecret] = useState(""); // password or one-time code
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dest = redirect ?? (kind === "taxpayer" ? "/portal" : "/staff");
  const goHome = () => void nav({ to: dest });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (isDemoMode) return goHome();
    setBusy(true);
    try {
      if (mode === "password") {
        const r = await signInWithPassword(email.trim(), secret);
        if (r.ok) return goHome();
        setError(r.error === "locked" ? `Too many attempts. Try again in ${Math.ceil((r.retryAfterSeconds ?? 900) / 60)} minutes.` : ERRORS[r.error]);
      } else if (mode === "otp-send") {
        await sendSignInOtp({ email: email.trim() });
        setSecret("");
        setMode("otp-verify"); // same message whether or not the account exists
      } else {
        const r = await verifySignInOtp({ email: email.trim() }, secret.trim());
        if (r.ok) return goHome();
        setError("That code is invalid or has expired.");
      }
    } finally {
      setBusy(false);
    }
  };

  const id = (s: string) => `${kind}-${s}`;
  return (
    <form className="mt-4 space-y-4" onSubmit={submit}>
      <div className="space-y-1.5">
        <Label htmlFor={id("id")}>{kind === "taxpayer" ? "Email" : "Staff email"}</Label>
        <Input id={id("id")} type="email" autoComplete="username" required={!isDemoMode} placeholder={kind === "taxpayer" ? "name@example.com" : "name@girs.gm.gov.ng"} value={email} onChange={(e) => setEmail(e.target.value)} disabled={mode === "otp-verify"} />
      </div>
      {mode !== "otp-send" && (
        <div className="space-y-1.5">
          <Label htmlFor={id("pw")}>{mode === "password" ? "Password" : "One-time code"}</Label>
          {mode === "password"
            ? <PasswordInput id={id("pw")} autoComplete="current-password" required={!isDemoMode} value={secret} onChange={(e) => setSecret(e.target.value)} />
            : <Input id={id("pw")} type="text" inputMode="numeric" autoComplete="one-time-code" required={!isDemoMode} value={secret} onChange={(e) => setSecret(e.target.value)} />}
        </div>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {mode === "otp-verify" && <p role="status" className="text-xs text-muted-foreground">If an account exists for this email, a code has been sent.</p>}
      <Button type="submit" className="w-full" disabled={busy}><Lock className="h-4 w-4" /> {mode === "password" ? "Sign in" : mode === "otp-send" ? "Send me a code" : "Verify code"}</Button>
      {!isDemoMode && (
        <div className="flex items-center justify-between text-xs">
          <button type="button" className="text-primary hover:underline" onClick={() => { setError(null); setSecret(""); setMode(mode === "password" ? "otp-send" : "password"); }}>
            {mode === "password" ? "Use a one-time code instead" : "Use my password instead"}
          </button>
          <Link to="/forgot-password" className="text-primary hover:underline">Forgot password?</Link>
        </div>
      )}
      {kind === "staff" && <p className="text-xs text-muted-foreground">Multi-factor authentication is enforced for all staff accounts.</p>}
    </form>
  );
}
