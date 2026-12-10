import { afterFailure, lockedForSeconds, NO_ATTEMPTS, type AttemptState } from "./lockout.ts";

export type Session = { access_token: string; refresh_token: string };

export type LoginResult =
  | { kind: "ok"; session: Session }
  | { kind: "invalid" }
  | { kind: "locked"; retryAfterSeconds: number };

export type LoginDeps = {
  getAttempts: (key: string) => Promise<AttemptState>;
  putAttempts: (key: string, state: AttemptState) => Promise<void>;
  clearAttempts: (key: string) => Promise<void>;
  passwordSignIn: (email: string, password: string) => Promise<Session | null>;
  now?: () => Date;
};

/**
 * Password sign-in with server-side lockout. Unknown emails take the same path as wrong
 * passwords, so the response never reveals whether an account exists.
 */
export async function loginWithPassword(
  key: string,
  email: string,
  password: string,
  deps: LoginDeps,
): Promise<LoginResult> {
  const now = (deps.now ?? (() => new Date()))();
  const state = (await deps.getAttempts(key)) ?? NO_ATTEMPTS;

  const wait = lockedForSeconds(state, now);
  if (wait > 0) return { kind: "locked", retryAfterSeconds: wait };

  const session = await deps.passwordSignIn(email, password);
  if (session) {
    await deps.clearAttempts(key);
    return { kind: "ok", session };
  }

  const next = afterFailure(state, now);
  await deps.putAttempts(key, next);
  const nextWait = lockedForSeconds(next, now);
  return nextWait > 0 ? { kind: "locked", retryAfterSeconds: nextWait } : { kind: "invalid" };
}
