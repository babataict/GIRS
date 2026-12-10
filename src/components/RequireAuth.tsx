import { Navigate, useRouterState } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useAuth } from "@/lib/auth-context";
import { decideAccess, type AccessRule } from "@/lib/roles";
import { Skeleton } from "@/components/ui/skeleton";

/** Route guard for the portals. Navigation aid only: RLS and the API enforce access. */
export function RequireAuth({ rule, children }: { rule: AccessRule; children: ReactNode }) {
  const auth = useAuth();
  const path = useRouterState({ select: (s) => s.location.pathname });
  if (auth.demo) return <>{children}</>;

  if (auth.status === "loading") {
    return (
      <div className="p-8" role="status" aria-label="Checking your session">
        <Skeleton className="h-10 w-64" />
      </div>
    );
  }

  // Staff without a verified session: wait until we know whether they enrolled an authenticator.
  if (auth.status === "authenticated" && auth.aal !== "aal2" && auth.mfaEnrolled === null && auth.role !== "taxpayer" && auth.role !== "business_agent") {
    return <div className="p-8" role="status" aria-label="Checking your session"><Skeleton className="h-10 w-64" /></div>;
  }
  const decision = decideAccess(rule, { signedIn: auth.status === "authenticated", role: auth.role, aal: auth.aal, mfaEnrolled: auth.mfaEnrolled });
  switch (decision.kind) {
    case "allow":
      return <>{children}</>;
    case "login":
      return <Navigate to="/login" search={{ redirect: path }} replace />;
    case "mfa":
      return <Navigate to="/mfa" search={{ redirect: path }} replace />;
    case "redirect":
      return <Navigate to={decision.to} replace />;
    case "no-role":
      return (
        <div className="mx-auto max-w-md p-8 text-center" role="alert">
          <h1 className="text-xl font-semibold">No access assigned</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Your account has no role yet. Contact GIRS support.
          </p>
        </div>
      );
  }
}
