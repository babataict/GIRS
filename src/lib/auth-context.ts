import { createContext, useContext } from "react";
import { isDemoMode } from "@/lib/supabase";
import type { AppRole } from "@/lib/roles";

export type AuthState = {
  /** Demo mode: prototype behaviour, no real sign-in (development builds without keys only). */
  demo: boolean;
  status: "loading" | "anonymous" | "authenticated";
  userId: string | null;
  email: string | null;
  role: AppRole | null;
  lgaIds: string[];
  aal: string | null;
  /** Has a verified authenticator (TOTP) factor; null while unknown. */
  mfaEnrolled: boolean | null;
};

export const anonymousState: AuthState = {
  demo: isDemoMode,
  status: "anonymous",
  userId: null,
  email: null,
  role: null,
  lgaIds: [],
  aal: null,
  mfaEnrolled: null,
};

export const AuthContext = createContext<AuthState>(anonymousState);
export const useAuth = () => useContext(AuthContext);
