import { expect, test as base } from "@playwright/test";

export { expect, type Page, type Route } from "@playwright/test";

/** Playwright's `test`, which also fails when the page breaks its Content-Security-Policy. */
export const test = base.extend<{ cspViolations: void }>({
  cspViolations: [
    async ({ page }, use) => {
      const violations: string[] = [];
      await page.exposeFunction("reportCspViolation", (violation: string) => violations.push(violation));
      // The event rather than the console: Chromium logs nothing for blocked eval and WebAssembly.
      await page.addInitScript(() => {
        addEventListener("securitypolicyviolation", ({ effectiveDirective, blockedURI, sourceFile }) => {
          const { reportCspViolation } = window as unknown as { reportCspViolation: (violation: string) => void };
          reportCspViolation(`${effectiveDirective} blocked ${blockedURI} (${sourceFile || "inline"})`);
        });
      });
      await use();
      // The event is queued, so let the page send the last one. A test may have closed the page itself.
      if (!page.isClosed()) await page.evaluate(() => new Promise((resolve) => setTimeout(resolve)));
      expect(violations, "The page broke its Content-Security-Policy").toEqual([]);
    },
    { auto: true },
  ],
});
