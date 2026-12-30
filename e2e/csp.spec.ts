import { test } from "./fixtures";

test("every browser test fails when the page breaks its Content-Security-Policy", { tag: "@all-browsers" }, async ({ page }) => {
  test.fail(true, "This page runs code its policy blocks, so the check in fixtures.ts has to fail the test.");
  await page.route("**/csp-check", (route) =>
    route.fulfill({
      contentType: "text/html",
      headers: { "Content-Security-Policy": "script-src 'unsafe-inline'" },
      // The page has to run it: Playwright lifts the block on eval for code it injects. Chromium doesn't log it.
      body: "<script>try { eval('1') } catch {}</script>",
    })
  );
  await page.goto("/csp-check");
});
