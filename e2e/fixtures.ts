import { expect, test as base } from "@playwright/test";

export { expect, type Page, type Route } from "@playwright/test";

/** Playwright's `test`, which also fails when the page breaks its Content-Security-Policy. */
export const test = base.extend<{ cspViolations: void; webkitOverHttp: void }>({
  // WebKit applies `upgrade-insecure-requests` to http://127.0.0.1 too, and then no script or style loads.
  webkitOverHttp: [
    async ({ page, browserName }, use) => {
      if (browserName === "webkit") {
        await page.route(/^http:\/\/127\.0\.0\.1/, async (route) => {
          if (!route.request().isNavigationRequest()) return route.fallback();
          const response = await route.fetch();
          const headers = response.headers();
          const policy = headers["content-security-policy"]?.replace(/;\s*upgrade-insecure-requests/, "");
          await route.fulfill({ response, headers: policy ? { ...headers, "content-security-policy": policy } : headers });
        });
      }
      await use();
    },
    { auto: true },
  ],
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
