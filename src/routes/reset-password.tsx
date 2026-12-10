import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { PublicLayout } from "@/layouts/PublicLayout";
import { Button } from "@/components/ui/button";
import { PasswordInput, PasswordMatchHint } from "@/components/PasswordInput";
import { Label } from "@/components/ui/label";
import { signOut, updatePassword } from "@/lib/auth-actions";
import { useAuth } from "@/lib/auth-context";
import { passwordSchema } from "@/lib/password";
import { pageMeta } from "@/lib/meta";

export const Route = createFileRoute("/reset-password")({ head: pageMeta("Choose a new password", "Set a new password."), component: ResetPassword });

// The emailed link signs the user in with a short recovery session (handled by supabase-js).
function ResetPassword() {
  const auth = useAuth();
  const nav = useNavigate();
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = passwordSchema.safeParse(pw);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Password is too weak");
    if (pw !== confirm) return setError("Passwords do not match");
    setError(null);
    setBusy(true);
    const r = await updatePassword(pw);
    setBusy(false);
    if (!r.ok) return setError("We could not update your password. Request a new link and try again.");
    await signOut(); // force a fresh sign-in (and MFA for staff) with the new password
    toast.success("Password updated. Please sign in.");
    void nav({ to: "/login", search: {} });
  };

  return (
    <PublicLayout>
      <div className="mx-auto flex max-w-md flex-col px-4 py-16">
        <div className="card-soft p-7">
          <h1 className="font-display text-[26px] leading-tight">Choose a new password</h1>
          {auth.status === "authenticated" ? (
            <form className="mt-4 space-y-4" onSubmit={submit}>
              <div className="space-y-1.5"><Label htmlFor="np">New password</Label><PasswordInput id="np" autoComplete="new-password" required value={pw} onChange={(e) => setPw(e.target.value)} /><p className="text-xs text-muted-foreground">At least 10 characters with upper case, lower case and a digit.</p></div>
              <div className="space-y-1.5"><Label htmlFor="np2">Confirm password</Label><PasswordInput id="np2" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-invalid={!!confirm && pw !== confirm} /><PasswordMatchHint password={pw} confirm={confirm} /></div>
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              <Button type="submit" className="w-full" disabled={busy}>Update password</Button>
            </form>
          ) : (
            <p className="mt-4 text-sm text-muted-foreground">
              {auth.status === "loading" ? "Checking your reset link…" : <>This reset link is invalid or has expired. <Link to="/forgot-password" className="text-primary hover:underline">Request a new one</Link>.</>}
            </p>
          )}
        </div>
      </div>
    </PublicLayout>
  );
}
