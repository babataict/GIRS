import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type { Session } from "@supabase/supabase-js";
import { toast } from "sonner";
import { AuthContext, anonymousState, type AuthState } from "@/lib/auth-context";
import { signOut } from "@/lib/auth-actions";
import { useIdleTimeout } from "@/lib/idle";
import { readClaims } from "@/lib/jwt";
import { idleMinutesFor, isAppRole, type AppRole } from "@/lib/roles";
import { getSupabase, isAuthConfigured, isDemoMode } from "@/lib/supabase";

type RoleLookup = { userId: string; role: AppRole | null; lgaIds: string[] };

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  // undefined = still reading the stored session.
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [lookup, setLookup] = useState<RoleLookup | null>(null);

  useEffect(() => {
    if (!isAuthConfigured) return;
    const auth = getSupabase().auth;
    void auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = auth.onAuthStateChange((event, next) => {
      setSession(next);
      if (event === "SIGNED_OUT") queryClient.clear(); // no cached data survives a sign-out
    });
    return () => data.subscription.unsubscribe();
  }, [queryClient]);

  const claims = useMemo(() => (session ? readClaims(session.access_token) : null), [session]);

  // Whether the user has enrolled an authenticator: nextLevel "aal2" means a verified factor exists.
  const [mfa, setMfa] = useState<{ token: string; enrolled: boolean } | null>(null);
  const accessToken = session?.access_token;
  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    void getSupabase().auth.mfa.getAuthenticatorAssuranceLevel().then(({ data }) => {
      if (!cancelled) setMfa({ token: accessToken, enrolled: data?.nextLevel === "aal2" });
    });
    return () => { cancelled = true; };
  }, [accessToken]);

  // Fallback when the access-token hook is not enabled yet: read own role rows (RLS-protected).
  const needsLookup = Boolean(session && claims && claims.appRole === undefined);
  const userId = session?.user.id;
  useEffect(() => {
    if (!needsLookup || !userId) return;
    let cancelled = false;
    const sb = getSupabase();
    void Promise.all([
      sb.from("user_roles").select("role").eq("user_id", userId).maybeSingle(),
      sb.from("staff_assignments").select("lga").eq("user_id", userId),
    ]).then(([roles, lgas]) => {
      if (cancelled) return;
      const role = roles.data?.role;
      setLookup({ userId, role: isAppRole(role) ? role : null, lgaIds: (lgas.data ?? []).map((r) => r.lga) });
    });
    return () => {
      cancelled = true;
    };
  }, [needsLookup, userId]);

  const state: AuthState = useMemo(() => {
    if (isDemoMode) return anonymousState;
    if (!isAuthConfigured) return { ...anonymousState, demo: false };
    if (session === undefined) return { ...anonymousState, demo: false, status: "loading" };
    if (!session || !claims) return { ...anonymousState, demo: false };
    const fromLookup = lookup && lookup.userId === session.user.id ? lookup : null;
    if (claims.appRole === undefined && !fromLookup) return { ...anonymousState, demo: false, status: "loading" };
    return {
      demo: false,
      status: "authenticated",
      userId: session.user.id,
      email: session.user.email ?? null,
      role: claims.appRole !== undefined ? claims.appRole : (fromLookup?.role ?? null),
      lgaIds: claims.appRole !== undefined ? claims.lgaIds : (fromLookup?.lgaIds ?? []),
      aal: claims.aal,
      mfaEnrolled: mfa && mfa.token === session.access_token ? mfa.enrolled : null,
    };
  }, [session, claims, lookup, mfa]);

  // Idle limits set by an administrator (security_settings); the built-in defaults apply until they load [SR-11, FR-ADM-04].
  const [idleSettings, setIdleSettings] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    if (state.status !== "authenticated") return;
    let cancelled = false;
    void getSupabase().from("security_settings").select("key, value").then(({ data }) => {
      if (!cancelled && data) setIdleSettings(Object.fromEntries(data.map((r) => [r.key, r.value])));
    });
    return () => { cancelled = true; };
  }, [state.status, state.userId]);

  useIdleTimeout(state.status === "authenticated", idleMinutesFor(state.role, idleSettings), () => {
    void signOut().then(() => {
      toast.info("Signed out due to inactivity");
      void navigate({ to: "/login", search: { reason: "idle" } });
    });
  });

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}
