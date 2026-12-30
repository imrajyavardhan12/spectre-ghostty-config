import { defineConfig, devices } from "@playwright/test";

const port = 3100;
const webServerCommand = process.env.CI
  ? `bun run start -- --hostname 127.0.0.1 --port ${port}`
  : `bun run dev -- --hostname 127.0.0.1 --port ${port}`;

// The tests that also run in Firefox and in WebKit, the engine of Safari.
const ALL_BROWSERS = /@all-browsers/;
// WebKit leaves the scrollbar out of the width, so the layout of the default 1280 pixels would be the narrow one.
const viewport = { width: 1440, height: 900 };

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      // The other two don't know these permissions.
      use: { ...devices["Desktop Chrome"], permissions: ["clipboard-read", "clipboard-write"] },
    },
    { name: "firefox", grep: ALL_BROWSERS, use: { ...devices["Desktop Firefox"], viewport } },
    { name: "webkit", grep: ALL_BROWSERS, use: { ...devices["Desktop Safari"], viewport } },
  ],
  webServer: {
    command: webServerCommand,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
