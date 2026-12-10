import { expect, type Page } from "@playwright/test";
// Service-role helpers shared with the live verification scripts (Node only; never bundled into the app).
// @ts-expect-error -- plain ESM module without type declarations
import * as live from "../scripts/lib/live.mjs";

type Taxpayer = { email: string; password: string; taxpayerId: string; token: string; tin: string; nin: string; firstName: string; lastName: string };
export const lib = live as {
  admin: import("@supabase/supabase-js").SupabaseClient;
  password: string;
  makeTaxpayer: (tag: string, extra?: Record<string, unknown>) => Promise<Taxpayer>;
  sweepFilers: () => Promise<void>;
  callFn: (fn: string, body: unknown, token?: string) => Promise<{ status: number; body: Record<string, unknown> }>;
  totp: (secret: string) => string;
  claims: (jwt: string) => Record<string, unknown>;
  login: (email: string) => Promise<{ status: number; body: { session: { access_token: string } } }>;
};

export async function signInTaxpayer(page: Page, email: string, password = lib.password) {
  await page.goto("/login");
  const panel = page.getByRole("tabpanel");
  await panel.getByLabel("Email").fill(email);
  await panel.getByLabel("Password", { exact: true }).fill(password);
  await panel.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/portal/);
}

const secrets = new Map<string, string>();

/** Staff sign-in with TOTP: enrols on first use (the key is read from the page) and answers the challenge later. */
export async function signInStaff(page: Page, email: string) {
  await page.goto("/login");
  await page.getByRole("tab", { name: "GIRS Staff" }).click();
  const panel = page.getByRole("tabpanel");
  await panel.getByLabel("Staff email").fill(email);
  await panel.getByLabel("Password", { exact: true }).fill(lib.password);
  await panel.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/mfa/);
  const key = page.locator("span.font-mono.select-all");
  const challenge = page.getByText("Enter the 6-digit code from your authenticator app.");
  await expect(key.or(challenge)).toBeVisible();
  if (await key.isVisible()) secrets.set(email, (await key.textContent())!.trim());
  const secret = secrets.get(email);
  if (!secret) throw new Error(`No TOTP secret known for ${email}; run resetStaffFactors() first`);
  await page.getByLabel("Authenticator code").fill(lib.totp(secret));
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page).toHaveURL(/\/staff/);
}

/** Removes every MFA factor of the demo staff accounts so later runs (and the manual demo) start clean. */
export async function resetStaffFactors() {
  const { data } = await lib.admin.auth.admin.listUsers({ perPage: 200 });
  for (const u of data?.users ?? []) {
    if (!/@demo\.girs\.example$/.test(u.email ?? "") || /^(fil-|reg-)/.test(u.email ?? "")) continue;
    const { data: fs } = await lib.admin.auth.admin.mfa.listFactors({ userId: u.id });
    for (const f of fs?.factors ?? []) await lib.admin.auth.admin.mfa.deleteFactor({ userId: u.id, id: f.id });
  }
}

export const unique = () => String(Date.now()).slice(-6);
