import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { PublicLayout } from "@/layouts/PublicLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requestPasswordReset } from "@/lib/auth-actions";
import { isAuthConfigured } from "@/lib/supabase";
import { pageMeta } from "@/lib/meta";

export const Route = createFileRoute("/forgot-password")({ head: pageMeta("Reset password", "Request a password reset link."), component: ForgotPassword });

function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <PublicLayout>
      <div className="mx-auto flex max-w-md flex-col px-4 py-16">
        <div className="card-soft p-7">
          <h1 className="font-display text-[26px] leading-tight">Reset your password</h1>
          {sent ? (
            <p role="status" className="mt-4 text-sm text-muted-foreground">If an account exists for that email, we have sent a reset link. It expires shortly.</p>
          ) : (
            <form className="mt-4 space-y-4" onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try { if (isAuthConfigured) await requestPasswordReset(email.trim()); } finally { setBusy(false); setSent(true); }
            }}>
              <div className="space-y-1.5"><Label htmlFor="fp-email">Email</Label><Input id="fp-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
              <Button type="submit" className="w-full" disabled={busy}>Send reset link</Button>
            </form>
          )}
          <p className="mt-6 text-center text-sm"><Link to="/login" className="text-primary hover:underline">Back to sign in</Link></p>
        </div>
      </div>
    </PublicLayout>
  );
}
