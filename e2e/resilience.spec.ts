import { expect, test, type Route } from "@playwright/test";

test("a user can retry after the themes fail to load", async ({ page }) => {
  const failThemes = (route: Route) => route.fulfill({ status: 503, body: "Service unavailable" });
  await page.route("**/ghostty-themes.json", failThemes);

  await page.goto("/themes");
  await expect(page.getByText("Failed to load themes")).toBeVisible();

  await page.unroute("**/ghostty-themes.json", failThemes);
  await page.getByRole("button", { name: "Try again" }).click();

  await expect(page.getByRole("heading", { name: "Dracula" })).toBeVisible();
  await expect(page.getByText(/^12 of \d+ themes$/)).toBeVisible();
});

test("a user can keep editing, view config, and recover when the preview WASM fails to load", async ({
  page,
}) => {
  const failWasm = (route: Route) =>
    route.fulfill({
      status: 503,
      contentType: "text/plain",
      body: "Service unavailable",
    });
  await page.route("**/ghostty-vt.wasm", failWasm);

  await page.goto("/editor");

  const pane = page.getByRole("complementary", { name: "Preview and generated config" });
  const alert = pane.getByRole("alert");
  await expect(alert).toContainText("Preview couldn't start", { timeout: 15_000 });
  await expect(pane.getByText("Preview unavailable")).toBeVisible();

  // Edits still work and appear in the config tab while the preview is down.
  await page.locator("#option-font-size").getByRole("spinbutton").fill("17");
  await alert.getByRole("button", { name: "View config" }).click();
  await expect(pane.getByRole("tab", { name: /^Config/ })).toHaveAttribute("aria-selected", "true");
  await expect(pane.locator("pre")).toContainText("font-size = 17");

  // Switching back after WASM becomes available recovers the live preview.
  await page.unroute("**/ghostty-vt.wasm", failWasm);
  await pane.getByRole("tab", { name: "Preview" }).click();
  await expect(pane.getByText("Live — updates as you edit")).toBeVisible({ timeout: 15_000 });
  await expect(pane.locator("canvas")).toBeVisible();
  await expect(pane.getByText(/^\d+×\d+$/)).toBeVisible();
});
