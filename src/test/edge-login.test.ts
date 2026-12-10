import { describe, expect, it } from "vitest";

import { afterFailure, LOCK_MINUTES, MAX_FAILED_ATTEMPTS, NO_ATTEMPTS, type AttemptState } from "../../supabase/functions/_shared/lockout.ts";
import { loginWithPassword, type LoginDeps } from "../../supabase/functions/_shared/login.ts";

const T0 = new Date("2026-10-29T10:00:00Z");

function fakeDeps(opts: { correct: string; now?: () => Date }) {
  const store = new Map<string, AttemptState>();
  const deps: LoginDeps = {
    getAttempts: async (k) => store.get(k) ?? NO_ATTEMPTS,
    putAttempts: async (k, s) => void store.set(k, s),
    clearAttempts: async (k) => void store.delete(k),
    passwordSignIn: async (_e, p) => (p === opts.correct ? { access_token: "a", refresh_token: "r" } : null),
    ...(opts.now ? { now: opts.now } : {}),
  };
  return { deps, store };
}

describe("account lockout [SR-10]", () => {
  it("locks after 5 failed attempts for 15 minutes", () => {
    let s = NO_ATTEMPTS;
    for (let i = 0; i < MAX_FAILED_ATTEMPTS - 1; i++) s = afterFailure(s, T0);
    expect(s.lockedUntil).toBeNull();
    s = afterFailure(s, T0);
    expect(s.lockedUntil?.getTime()).toBe(T0.getTime() + LOCK_MINUTES * 60_000);
  });

  it("rejects even the correct password while locked, then recovers after the lock expires", async () => {
    let now = T0;
    const { deps } = fakeDeps({ correct: "Right-Pass1", now: () => now });
    for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) await loginWithPassword("k", "a@x.test", "bad", deps);

    const locked = await loginWithPassword("k", "a@x.test", "Right-Pass1", deps);
    expect(locked).toEqual({ kind: "locked", retryAfterSeconds: LOCK_MINUTES * 60 });

    now = new Date(T0.getTime() + (LOCK_MINUTES * 60 + 1) * 1000);
    expect((await loginWithPassword("k", "a@x.test", "Right-Pass1", deps)).kind).toBe("ok");
  });

  it("reports the fifth failure as locked and earlier ones as invalid", async () => {
    const { deps } = fakeDeps({ correct: "x", now: () => T0 });
    for (let i = 0; i < MAX_FAILED_ATTEMPTS - 1; i++) {
      expect((await loginWithPassword("k", "a@x.test", "bad", deps)).kind).toBe("invalid");
    }
    expect((await loginWithPassword("k", "a@x.test", "bad", deps)).kind).toBe("locked");
  });

  it("clears the counter after a successful sign-in", async () => {
    const { deps, store } = fakeDeps({ correct: "Right-Pass1", now: () => T0 });
    await loginWithPassword("k", "a@x.test", "bad", deps);
    expect(store.get("k")?.failedCount).toBe(1);
    await loginWithPassword("k", "a@x.test", "Right-Pass1", deps);
    expect(store.has("k")).toBe(false);
  });

  it("counts attempts per identifier, so one account's lock does not affect another", async () => {
    const { deps } = fakeDeps({ correct: "Right-Pass1", now: () => T0 });
    for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) await loginWithPassword("k1", "a@x.test", "bad", deps);
    expect((await loginWithPassword("k2", "b@x.test", "Right-Pass1", deps)).kind).toBe("ok");
  });
});
