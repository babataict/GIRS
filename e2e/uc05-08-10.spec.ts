import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { lib, resetStaffFactors, signInStaff, signInTaxpayer } from "./helpers";

// UC-05 pay and get a receipt, then a tax clearance certificate that verifies publicly; UC-08 a rights request and
// data export; UC-10 the DPO logs a breach. The gateway leg is simulated through the same confirm_payment function the
// signed webhook uses (Paystack test keys are optional for this suite).
test.describe.configure({ mode: "serial" });
const fnEnv = Object.fromEntries(readFileSync("supabase/functions/.env", "utf8").split("\n").filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.split("=")[0]!, l.slice(l.indexOf("=") + 1)]));
let tp: Awaited<ReturnType<typeof lib.makeTaxpayer>>;
let assessmentId = "";
const year = new Date().getFullYear();

test.beforeAll(async () => {
  await resetStaffFactors();
  await lib.sweepFilers();
  tp = await lib.makeTaxpayer("e2e");
  const { data: officer } = await lib.admin.from("user_roles").select("user_id").eq("role", "tax_officer").limit(1).single();
  const { data } = await lib.admin.from("assessments").insert({
    reference: `ASM-E2E-${Date.now() % 100000}`, taxpayer_id: tp.taxpayerId, tax_type_id: "da", period_label: String(year - 1), amount_kobo: 4_500_000,
    due_date: `${year + 1}-01-31`, status: "assessed", created_by: officer!.user_id, proposed_by: officer!.user_id, issued_at: new Date().toISOString(),
  }).select("id").single();
  assessmentId = data!.id;
});
test.afterAll(async () => {
  await resetStaffFactors();
  await lib.admin.from("breaches").delete().like("title", "E2E %");
  await lib.sweepFilers();
});

test("UC-05 pay an assessment, see it settled and download the receipt", async ({ page }) => {
  await signInTaxpayer(page, tp.email);
  await page.goto("/portal/payments");
  await expect(page.getByText("₦45,000").first()).toBeVisible();
  await page.getByRole("button", { name: "Pay now" }).click();
  // With a Paystack test key the browser goes to checkout; without one the portal says payment is unavailable.
  await expect(page.getByText("Online payment is not available yet").or(page.locator("body").filter({ hasText: /paystack/i }))).toBeVisible({ timeout: 30_000 });

  // The gateway confirms (the signed webhook calls this same function).
  const ref = `GIRS-PAY-${String(Date.now()).slice(-8)}`;
  await lib.admin.rpc("create_payment", { p_actor: lib.claims(tp.token)["sub"], p_assessment: assessmentId, p_method: "card", p_reference: ref });
  const { data: outcome } = await lib.admin.rpc("confirm_payment", { p_reference: ref, p_amount_kobo: 4_500_000, p_gateway_ref: `e2e-${ref}`, p_channel: "card", p_event_key: `e2e:${ref}`, p_via: "webhook" });
  expect(outcome).toBe("paid");

  await page.goto("/portal/payments");
  await expect(page.getByText("Paid").first()).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /^Receipt RCT-/ }).click();
  expect((await download).suggestedFilename()).toMatch(/^RCT-\d\d-\d{6}\.pdf$/);
  await page.goto("/portal/assessments");
  await expect(page.getByRole("row").filter({ hasText: "₦45,000" })).toContainText("Settled");
});

test("UC-05 request a TCC, officer approves, the certificate verifies publicly", async ({ page, browser }) => {
  await signInTaxpayer(page, tp.email);
  await page.goto("/portal/clearance");
  await expect(page.getByText("You are eligible")).toBeVisible();
  await page.getByLabel("Purpose").click();
  await page.getByRole("option", { name: "Visa application" }).click();
  await page.getByRole("button", { name: "Submit request" }).click();
  const ref = (await page.getByText(/Reference TCC-\d\d-\d+/).textContent())!.match(/TCC-\d\d-\d+/)![0];

  const ctx = await browser.newContext();
  const officer = await ctx.newPage();
  await signInStaff(officer, "officer@demo.girs.example");
  await officer.goto("/staff/review");
  await officer.getByRole("row").filter({ hasText: ref }).getByRole("button", { name: "Decide" }).click();
  await officer.getByRole("button", { name: "Approve and issue" }).click();
  await expect(officer.getByText("Certificate issued")).toBeVisible();
  await ctx.close();

  await page.reload();
  const row = page.getByRole("row").filter({ hasText: ref });
  await expect(row).toContainText("Issued");
  const download = page.waitForEvent("download");
  await row.getByRole("button", { name: "Download" }).click();
  expect((await download).suggestedFilename()).toBe(`${ref}.pdf`);

  const sig = createHmac("sha256", fnEnv["DOC_SIGNING_KEY"]!).update(ref).digest("hex").slice(0, 16);
  const pub = await browser.newPage(); // no session: the public verification page
  await pub.goto(`/verify/${ref}?s=${sig}`);
  await expect(pub.getByText("Valid Tax Clearance Certificate")).toBeVisible();
  await expect(pub.getByText(/GM-\*{4}-\*{4}-\d{4}/)).toBeVisible();
  await expect(pub.getByText(tp.tin)).toHaveCount(0);
  await pub.goto(`/verify/${ref}?s=0000000000000000`);
  await expect(pub.getByText("We could not verify this document")).toBeVisible();
  await pub.close();
});

test("UC-08 a rights request behind a one-time code, then a data export", async ({ page }) => {
  await signInTaxpayer(page, tp.email);
  await page.goto("/portal/privacy");
  await page.getByRole("button", { name: /Access my data/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Details").fill("Please send me a copy of everything you hold.");
  await dialog.getByRole("button", { name: "Send me a code" }).click();
  const code = (await dialog.locator("b.font-mono").textContent())!.trim();
  await dialog.getByLabel("6-digit code").fill(code);
  await dialog.getByRole("button", { name: "Submit request" }).click();
  await expect(page.getByText(/DSR-\d{4}-\d{4}/).first()).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "Access my data" })).toContainText("Pending");

  await page.getByRole("button", { name: "Download JSON" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Send me a code" }).click();
  const code2 = (await page.getByRole("dialog").locator("b.font-mono").textContent())!.trim();
  await page.getByRole("dialog").getByLabel("6-digit code").fill(code2);
  const download = page.waitForEvent("download");
  await page.getByRole("dialog").getByRole("button", { name: "Download" }).click();
  expect((await download).suggestedFilename()).toBe("my-data.json");
  await page.goto("/portal/privacy");
  await expect(page.getByRole("row").filter({ hasText: "Access my data" })).toContainText("Completed");
});

test("UC-10 the DPO logs a breach and sees the 72-hour countdown and the NDPC draft", async ({ page }) => {
  await signInStaff(page, "dpo@demo.girs.example");
  await page.goto("/staff/breaches");
  await page.getByRole("button", { name: "Log breach" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Incident title").fill("E2E misdirected notice email");
  await dialog.getByLabel("Severity").click();
  await page.getByRole("option", { name: "High" }).click();
  await dialog.getByLabel("Records affected").fill("3");
  await dialog.getByLabel("Containment and measures").fill("Recalled the message and reset the mailbox rule.");
  await dialog.getByRole("button", { name: "Log breach" }).click();
  const row = page.getByRole("row").filter({ hasText: "E2E misdirected notice email" });
  await expect(row.getByText(/^(7[01]|6\d):\d\d:\d\d$/)).toBeVisible();
  await row.getByRole("button", { name: "Drafts" }).click();
  await expect(page.getByRole("dialog").locator("textarea").first()).toHaveValue(/Nigeria Data Protection Commission[\s\S]*notification due by/);
  await expect(page.getByRole("dialog").locator("textarea").nth(1)).toHaveValue(/security incident/);
});
