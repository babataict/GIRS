// Account lockout policy [SR-10]: 5 failed sign-ins lock the account for 15 minutes.
export const MAX_FAILED_ATTEMPTS = 5;
export const LOCK_MINUTES = 15;

export type AttemptState = { failedCount: number; lockedUntil: Date | null };
export const NO_ATTEMPTS: AttemptState = { failedCount: 0, lockedUntil: null };

/** Seconds left on an active lock, or 0. */
export function lockedForSeconds(state: AttemptState, now: Date): number {
  if (!state.lockedUntil) return 0;
  return Math.max(0, Math.ceil((state.lockedUntil.getTime() - now.getTime()) / 1000));
}

export function afterFailure(state: AttemptState, now: Date): AttemptState {
  // A lock that has expired starts a fresh count.
  const base = state.lockedUntil && lockedForSeconds(state, now) === 0 ? NO_ATTEMPTS : state;
  const failedCount = base.failedCount + 1;
  return failedCount >= MAX_FAILED_ATTEMPTS
    ? { failedCount, lockedUntil: new Date(now.getTime() + LOCK_MINUTES * 60_000) }
    : { failedCount, lockedUntil: null };
}
