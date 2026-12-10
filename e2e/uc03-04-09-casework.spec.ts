import { expect, test, type Browser } from "@playwright/test";
import { lib, resetStaffFactors, signInStaff, signInTaxpayer } from "./helpers";

// UC-03 file a return, UC-04 officer review and assessment, UC-09 objection back to officer review.
// One taxpayer (synthetic, created through the API) and the demo Gombe officer, each in their own browser context.
test.describe.configure({ mode: "serial" });
let tp: Awaited<ReturnType<typeof lib.makeTaxpayer>>;
let ack = "";
let asm = "";

test.beforeAll(async () => { await resetStaffFactors(); await lib.sweepFilers(); tp = await lib.makeTaxpayer("e2e"); });
test.afterAll(async () => { await resetStaffFactors(); await lib.sweepFilers(); });

const officerPage = async (browser: Browser) => { const ctx = await browser.newContext(); const p = await ctx.newPage(); await signInStaff(p, "officer@demo.girs.example"); return p; };

test("UC-03 a taxpayer files a Direct Assessment return and gets an acknowledgement", async ({ page }) => {
  await signInTaxpayer(page, tp.email);
  await page.goto("/portal/returns");
  await page.getByLabel("Period").fill("2026");
  await page.getByLabel("Gross annual income (₦)").fill("3000000");
  await page.getByLabel("Reliefs claimed (₦)").fill("0");
  await page.getByRole("button", { name: "Submit return" }).click();
  const toast = page.getByText(/Acknowledgement ACK-\d{4}-\d{6}/);
  await expect(toast).toBeVisible();
  ack = (await toast.textContent())!.match(/ACK-\d{4}-\d{6}/)![0];
  await expect(page.getByText(ack).first()).toBeVisible();
});

test("UC-04 the officer reviews the return and issues an assessment", async ({ browser }) => {
  const page = await officerPage(browser);
  await page.goto("/staff/review");
  const row = page.getByRole("row").filter({ hasText: ack });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Review" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Assessed amount (₦)")).toHaveValue("330000"); // template estimate: 15% of (3m - 800k)
  await dialog.getByLabel("Assessed amount (₦)").fill("300000");
  await dialog.getByRole("button", { name: "Issue assessment" }).click();
  const toast = page.getByText(/ASM-\d\d-\d+/);
  await expect(toast).toBeVisible();
  asm = (await toast.textContent())!.match(/ASM-\d\d-\d+/)![0];
  await page.context().close();
});

test("UC-09 the taxpayer objects and the objection returns to officer review", async ({ page, browser }) => {
  await signInTaxpayer(page, tp.email);
  await page.goto("/portal/assessments");
  const row = page.getByRole("row").filter({ hasText: asm });
  await expect(row).toContainText("₦300,000");
  await row.getByRole("button", { name: "Object" }).click();
  await page.getByLabel("Why do you disagree?").fill("My pension contributions were not deducted as reliefs.");
  await page.getByRole("button", { name: "Submit objection" }).click();
  await expect(page.getByText(/OBJ-\d\d-\d+/)).toBeVisible();
  await expect(row).toContainText("Disputed");

  const officer = await officerPage(browser);
  await officer.goto("/staff/review");
  await expect(officer.getByRole("row").filter({ hasText: asm })).toBeVisible();
  await officer.context().close();
});
