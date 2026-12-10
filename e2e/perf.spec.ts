import { expect, test } from "@playwright/test";

// Page-load check against NFR-01 (assumed target: usable within 3 s). Measured on the dev server, which serves
// unbundled modules and is slower than a production build, so passing here is conservative.
for (const path of ["/", "/login", "/register", "/privacy"]) {
  test(`perf: ${path} loads within 3 s`, async ({ page }) => {
    await page.goto(path); // warm the dev server's module graph
    const t0 = Date.now();
    await page.goto(path, { waitUntil: "load" });
    const ms = Date.now() - t0;
    const nav = await page.evaluate(() => { const e = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming; return { dcl: Math.round(e.domContentLoadedEventEnd), load: Math.round(e.loadEventEnd) }; });
    test.info().annotations.push({ type: "timing", description: `${path}: wall ${ms} ms, DOMContentLoaded ${nav.dcl} ms, load ${nav.load} ms` });
    console.log(`${path}: wall ${ms} ms, DOMContentLoaded ${nav.dcl} ms, load ${nav.load} ms`);
    expect(ms).toBeLessThan(3000);
  });
}
