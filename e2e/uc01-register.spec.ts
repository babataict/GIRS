import { expect, test } from "@playwright/test";
import { lib, unique } from "./helpers";

// UC-01: a new individual registers, verifies the one-time code and lands in the portal with a TIN [FR-REG-01..08].
test.afterAll(async () => { await lib.sweepFilers(); });

test("UC-01 register, verify and see the TIN on the dashboard", async ({ page }) => {
  const n = unique();
  const email = `fil-e2e-${n}@demo.girs.example`;
  await page.goto("/register");
  await page.getByLabel("First name").fill("Test");
  await page.getByLabel("Surname").fill(`Filer E2E${n}`);
  await page.getByLabel("Phone number").fill(`0807${n}${n.slice(0, 1)}`);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Create a password").fill(lib.password);
  await page.getByLabel("Confirm password").fill(lib.password);
  await page.getByRole("button", { name: "Continue" }).click();

  await page.getByLabel("National Identification Number (NIN)").fill(`97${n}${n.slice(0, 3)}`);
  await page.getByLabel("Date of birth").fill("1988-04-12");
  await page.getByRole("button", { name: "Continue" }).click();

  await page.getByLabel("Street address").fill("7 Synthetic Close");
  await page.getByLabel("Local Government Area").click();
  await page.getByRole("option", { name: "Gombe", exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();

  await page.getByLabel(/I consent to GIRS processing my identity data/).check();
  await page.getByLabel(/Privacy Notice/).first().check();
  await page.getByRole("button", { name: "Send OTP" }).click();

  const code = page.getByRole("status").filter({ hasText: "Your code is" }).locator("span.font-mono");
  await expect(code).toBeVisible();
  await page.getByLabel("One-time code").fill((await code.textContent())!.trim());
  await page.getByRole("button", { name: "Verify & create account" }).click();

  await expect(page).toHaveURL(/\/portal$/);
  await expect(page.getByText(/GM-\d{4}-\d{4}-\d{4}/).first()).toBeVisible();
});
