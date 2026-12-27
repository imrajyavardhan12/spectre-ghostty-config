import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { encodeConfig } from "../src/lib/utils/url-share";

const WCAG_AA_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const THEME_LIST_URL =
  "https://api.github.com/repos/mbadolato/iTerm2-Color-Schemes/contents/ghostty";
const DRACULA_THEME_URL =
  "https://raw.githubusercontent.com/mbadolato/iTerm2-Color-Schemes/master/ghostty/Dracula";
const DRACULA_THEME_CONTENT = [
  "background = #282a36",
  "foreground = #f8f8f2",
  "cursor-color = #f8f8f2",
  "palette = 0=#21222c",
  "palette = 1=#ff5555",
  "palette = 2=#50fa7b",
  "palette = 3=#f1fa8c",
  "palette = 4=#bd93f9",
  "palette = 5=#ff79c6",
  "palette = 6=#8be9fd",
  "palette = 7=#f8f8f2",
].join("\n");

async function mockThemeService(page: Page) {
  await page.route(THEME_LIST_URL, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([
        {
          type: "file",
          name: "Dracula",
          download_url: DRACULA_THEME_URL,
        },
      ]),
    })
  );
  await page.route(DRACULA_THEME_URL, (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/plain",
      body: DRACULA_THEME_CONTENT,
    })
  );
}

async function findAccessibilityViolations(page: Page) {
  // Let entrance animations settle so axe measures final colors and opacity.
  await page.waitForTimeout(1_000);

  const results = await new AxeBuilder({ page })
    .withTags(WCAG_AA_TAGS)
    .analyze();

  return results.violations.map(({ id, impact, nodes }) => ({
    id,
    impact,
    targets: nodes.map((node) => node.target),
  }));
}

test("the editor has no automatically detectable WCAG A or AA violations", async ({
  page,
}) => {
  await page.goto("/editor");
  await expect(page.getByRole("heading", { name: "Fonts" })).toBeVisible();

  expect(await findAccessibilityViolations(page)).toEqual([]);
});

test("the editor's explanations of text Ghostty rejects have no detectable violations", async ({ page }) => {
  await page.goto("/editor");
  await page.getByRole("button", { name: "Shell", exact: true }).click();
  const env = page.locator("#option-env");
  await env.getByRole("textbox").fill("OOPS");
  await env.getByRole("textbox").press("Enter");
  await expect(env.getByRole("alert")).toContainText("Use NAME=value.");
  expect(await findAccessibilityViolations(page)).toEqual([]);

  await page.getByRole("button", { name: "Colors", exact: true }).click();
  await page.locator("#option-theme").getByRole("combobox").click();
  await page.getByPlaceholder("Search themes...").fill("light:Dracula");
  await expect(page.getByRole("status").filter({ hasText: "light:First Theme" })).toBeVisible();
  expect(await findAccessibilityViolations(page)).toEqual([]);
});

test("the landing page has no automatically detectable WCAG A or AA violations", async ({
  page,
}) => {
  // Reduced motion shows the finished page at once, so axe never measures text mid-fade.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /configure ghostty without the docs/i })
  ).toBeVisible();

  expect(await findAccessibilityViolations(page)).toEqual([]);
});

test("the landing page fits a phone and meets WCAG A and AA", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /configure ghostty without the docs/i })
  ).toBeVisible();

  // The page clips sideways overflow, so scrollWidth can't see it: measure the content itself.
  const overflowing = await page.evaluate(() =>
    [...document.querySelectorAll("header *, main *")]
      .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1)
      .map((el) => `${el.tagName}.${String(el.className).slice(0, 50)}`)
  );
  expect(overflowing).toEqual([]);
  expect(await findAccessibilityViolations(page)).toEqual([]);
});

test("the landing mock's theme dots are keyboard reachable and change the sample theme", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");

  const dawn = page.getByRole("button", { name: "Rose Pine Dawn" });
  await dawn.focus();
  await page.keyboard.press("Enter");

  await expect(dawn).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Tokyo Night" })).toHaveAttribute(
    "aria-pressed",
    "false"
  );
  await expect(page.getByText("theme = Rose Pine Dawn")).toBeAttached();
});

test("the landing feature demos respond to the keyboard", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");

  const larger = page.getByRole("button", { name: "Larger" });
  await larger.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status", { name: "Font size" })).toHaveText("15");

  const latest = page.getByRole("radio", { name: "Ghostty 1.3" });
  await latest.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("radio", { name: "Ghostty 1.2" })).toBeChecked();
  await expect(page.getByText("Options newer than Ghostty 1.2 are hidden.")).toBeVisible();
});

test("the landing page runs no animations when the user prefers reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /configure ghostty without the docs/i })
  ).toBeVisible();

  const animations = await page.evaluate(() =>
    document
      .getAnimations()
      .map((animation) =>
        animation instanceof CSSAnimation ? animation.animationName : "transition"
      )
  );
  expect(animations).toEqual([]);
});

test("the mobile editor has no automatically detectable WCAG A or AA violations", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/editor");
  await expect(page.getByRole("heading", { name: "Fonts" })).toBeVisible();

  expect(await findAccessibilityViolations(page)).toEqual([]);
});

test("the search dialog has no automatically detectable WCAG A or AA violations", async ({
  page,
}) => {
  await page.goto("/editor");
  await expect(page.getByRole("heading", { name: "Fonts" })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+k");
  const search = page.getByRole("dialog", { name: "Search Settings" });
  await expect(search.getByText("Suggested")).toBeVisible();
  await expect(search).toHaveCSS("opacity", "1");
  expect(await findAccessibilityViolations(page)).toEqual([]);

  await search.getByRole("combobox", { name: "Search" }).fill("blink rate");
  await expect(search.getByText(/No options match/)).toBeVisible();
  expect(await findAccessibilityViolations(page)).toEqual([]);
});

test("the reset confirmation and its undo toast have no automatically detectable WCAG A or AA violations", async ({
  page,
}) => {
  await page.goto("/editor");
  await page.getByRole("spinbutton", { name: "Font Size" }).fill("17");
  await page.getByRole("heading", { name: "Fonts" }).click();

  await page.getByRole("button", { name: /Review and reset Fonts settings/ }).click();
  const dialog = page.getByRole("dialog", { name: "Reset 1 Fonts setting?" });
  await expect(dialog).toHaveCSS("opacity", "1");
  // The key list scrolls, so keyboard users must be able to reach it.
  await expect(dialog.getByRole("region", { name: "Settings that will be reset" })).toHaveAttribute(
    "tabindex",
    "0"
  );
  expect(await findAccessibilityViolations(page)).toEqual([]);

  await dialog.getByRole("button", { name: "Reset Fonts" }).click();
  await expect(page.getByRole("status").getByRole("button", { name: "Undo" })).toBeVisible();
  expect(await findAccessibilityViolations(page)).toEqual([]);
});

test("the tablet header moves actions into an accessible overflow menu", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto("/editor");
  await expect(page.getByRole("heading", { name: "Fonts" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Configuration presets" })).toBeHidden();

  const more = page.getByRole("button", { name: "More actions" });
  await more.click();
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem", { name: "Import config…" })).toBeVisible();
  // Export stays in the header from the tablet breakpoint up.
  await expect(menu.getByRole("menuitem", { name: "Export config" })).toHaveCount(0);
  await expect(menu.getByRole("menuitem", { name: "Reset all settings" })).toHaveAttribute(
    "aria-disabled",
    "true"
  );
  expect(await findAccessibilityViolations(page)).toEqual([]);

  await menu.getByRole("menuitem", { name: "Presets" }).click();
  await expect(page.getByRole("dialog", { name: "Presets", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Presets", exact: true })).toBeHidden();
  await expect(more).toBeFocused();
});

test("the theme browser has no automatically detectable WCAG A or AA violations", async ({
  page,
}) => {
  await mockThemeService(page);

  await page.goto("/themes");
  await expect(page.getByRole("heading", { name: "Dracula" })).toBeVisible();

  expect(await findAccessibilityViolations(page)).toEqual([]);
});

test("an applied theme shows the next steps, and its preview returns focus to the opener", async ({
  page,
}) => {
  await mockThemeService(page);
  await page.goto("/themes");
  await page.getByRole("button", { name: "Apply Dracula theme" }).click();

  const bar = page.getByRole("status").filter({ hasText: "Dracula applied" });
  await expect(bar).toBeVisible();
  await expect(page.getByRole("button", { name: "Applied Dracula theme" })).toBeVisible();
  expect(await findAccessibilityViolations(page)).toEqual([]);

  const viewConfig = bar.getByRole("button", { name: "View config" });
  await viewConfig.click();
  const sheet = page.getByRole("dialog", { name: "Preview and generated config" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText("background = #282a36")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(viewConfig).toBeFocused();

  // Phones hide the button that opened the sheet, so the bar's link gets the focus.
  await viewConfig.click();
  await expect(sheet).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press("Escape");
  await expect(bar.getByRole("link", { name: /Open editor/ })).toBeFocused();

  await bar.getByRole("link", { name: /Open editor/ }).click();
  await expect(page).toHaveURL(/\/editor/);
});

test("the applied theme bar on a phone keeps only the editor link", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockThemeService(page);
  await page.goto("/themes");
  await page.getByRole("button", { name: "Apply Dracula theme" }).click();

  const bar = page.getByRole("status").filter({ hasText: "Dracula applied" });
  await expect(bar.getByRole("link", { name: /Open editor/ })).toBeVisible();
  await expect(bar.getByRole("button", { name: "Preview" })).toBeHidden();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  ).toBe(false);
  expect(await findAccessibilityViolations(page)).toEqual([]);
});

async function openImportReview(page: Page, buffer: Buffer) {
  await page.goto("/editor");
  await expect(page.getByRole("heading", { name: "Fonts" })).toBeVisible();

  const fileChooserPromise = page.waitForEvent("filechooser");
  const importButton = page.getByRole("button", { name: "Import Config" });
  if (await importButton.isVisible()) {
    await importButton.click();
  } else {
    // Below the wide breakpoint, Import lives in the overflow menu.
    await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Import config…" }).click();
  }
  const fileChooser = await fileChooserPromise;
  await fileChooser.setFiles({
    name: "config",
    mimeType: "text/plain",
    buffer,
  });
  await expect(
    page.getByRole("heading", { name: "Review import" })
  ).toBeVisible();
}

test("the valid-only import review has no automatically detectable WCAG A or AA violations", async ({
  page,
}) => {
  await openImportReview(
    page,
    Buffer.from("font-size = 18\ncursor-style = bar\n")
  );

  expect(await findAccessibilityViolations(page)).toEqual([]);
});

test("the import review with warnings has no automatically detectable WCAG A or AA violations", async ({
  page,
}) => {
  await openImportReview(
    page,
    Buffer.from("font-size = 14\nfont-size = 16\nfuture-option = abc\n")
  );

  await expect(page.getByText("Unverified", { exact: true })).toBeVisible();
  expect(await findAccessibilityViolations(page)).toEqual([]);
});

test("the import review with errors has no automatically detectable WCAG A or AA violations", async ({
  page,
}) => {
  await openImportReview(
    page,
    Buffer.from(
      "font-size = 16\nmouse-hide-while-typing = maybe\nnot an instruction\n"
    )
  );

  await expect(
    page.getByRole("button", {
      name: "Replace with 1 setting and skip 2 lines",
    })
  ).toBeVisible();
  expect(await findAccessibilityViolations(page)).toEqual([]);
});

test("the import review with sensitive settings has no automatically detectable WCAG A or AA violations", async ({
  page,
}) => {
  await openImportReview(
    page,
    Buffer.from(
      "font-size = 16\ncommand = /bin/zsh -l\nclipboard-paste-protection = false\n"
    )
  );

  await expect(
    page.getByRole("heading", {
      name: "This config can run programs or change security settings",
    })
  ).toBeVisible();
  expect(await findAccessibilityViolations(page)).toEqual([]);
});

test("the mobile import review remains usable without horizontal overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await openImportReview(
    page,
    Buffer.from(
      [
        "font-family = First Family With A Long Name",
        "font-family = Second Family With A Long Name",
        "keybind = ctrl+shift+c=copy_to_clipboard",
        "palette = 0=#ffffff",
        `future-option = ${"x".repeat(200)}`,
        "mouse-hide-while-typing = maybe",
      ].join("\n") + "\n"
    )
  );

  await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Tab");
  const focusStaysInDialog = await page.evaluate(() =>
    Boolean(document.activeElement?.closest('[data-slot="dialog-content"]'))
  );
  expect(focusStaysInDialog).toBe(true);

  const hasHorizontalPageOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth
  );
  expect(hasHorizontalPageOverflow).toBe(false);
  expect(await findAccessibilityViolations(page)).toEqual([]);
});

test("editor field errors meet WCAG contrast", async ({ page }) => {
  await page.goto("/editor");
  await page.getByRole("button", { name: "Colors", exact: true }).click();
  await page.locator("#option-background input").fill("notacolor");
  await expect(
    page.locator("#option-background").getByRole("alert")
  ).toContainText("Use a hex color such as #RRGGBB");

  expect(await findAccessibilityViolations(page)).toEqual([]);
});

test("keybind row errors meet WCAG contrast", async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "spectre-config",
      JSON.stringify({
        state: {
          config: {
            keybind: ["ctrl+ctrl+c=new_tab", "ctrl+k=close_all_windows"],
          },
          appliedTheme: null,
        },
        version: 0,
      })
    );
  });
  await page.goto("/editor");
  await page.getByRole("button", { name: /Keybinds/ }).click();
  await expect(
    page.locator("#option-keybind").getByText("ctrl+ctrl+c")
  ).toBeVisible();

  const rowErrorIcon = page.locator('#option-keybind svg.text-destructive').first();
  await expect(rowErrorIcon).toBeVisible();
  await rowErrorIcon.hover();
  await expect(page.getByText("Duplicate modifier").first()).toBeAttached();

  expect(await findAccessibilityViolations(page)).toEqual([]);

  const rowWarningIcon = page.locator('#option-keybind svg.text-warning').first();
  await expect(rowWarningIcon).toBeVisible();
  await rowWarningIcon.hover();
  await expect(page.getByText(/is deprecated/).first()).toBeAttached();

  expect(await findAccessibilityViolations(page)).toEqual([]);
});

test("theme download errors meet WCAG contrast", async ({ page }) => {
  const draculaUrl =
    "https://raw.githubusercontent.com/mbadolato/iTerm2-Color-Schemes/master/ghostty/Dracula";
  await page.route(THEME_LIST_URL, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([{ type: "file", name: "Dracula", download_url: draculaUrl }]),
    })
  );
  await page.route(draculaUrl, (route) =>
    route.fulfill({ status: 500, contentType: "text/plain", body: "error" })
  );

  await page.goto("/themes");
  await expect(page.getByText("1 theme failed to load.")).toBeVisible();

  expect(await findAccessibilityViolations(page)).toEqual([]);
});

test("the version-filtered editor has no automatically detectable WCAG A or AA violations", async ({
  page,
}) => {
  await page.goto("/editor");
  await page.getByRole("combobox", { name: "Target Ghostty version" }).click();
  await page.getByRole("option", { name: "1.1.0" }).click();
  await page.getByRole("button", { name: "Colors", exact: true }).click();
  await expect(
    page.getByText("Needs 1.2.0", { exact: true }).first()
  ).toBeVisible();

  await page.getByRole("switch", { name: /Hide newer/ }).click();
  await expect(page.getByText(/newer Ghostty than 1.1.0/)).toBeVisible();

  expect(await findAccessibilityViolations(page)).toEqual([]);
});

test("the editor with undo history has no automatically detectable WCAG A or AA violations", async ({
  page,
}) => {
  await page.goto("/editor");
  await page.locator('#option-font-size input[type="number"]').fill("16");
  await expect(page.getByRole("button", { name: "Undo" })).toBeEnabled();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "Redo" })).toBeEnabled();

  expect(await findAccessibilityViolations(page)).toEqual([]);
});

test("the mobile version filter remains usable without horizontal overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/editor");
  await expect(page.getByRole("heading", { name: "Fonts" })).toBeVisible();

  const targetSelect = page.getByRole("combobox", { name: "Target Ghostty version" });
  await expect(targetSelect).toBeVisible();
  await targetSelect.click();
  await page.getByRole("option", { name: "1.0.0" }).click();
  await page.getByRole("button", { name: "Colors", exact: true }).click();
  await expect(
    page.getByText("Needs 1.2.0", { exact: true }).first()
  ).toBeVisible();

  const hideSwitch = page.getByRole("switch", { name: /Hide newer/ });
  await hideSwitch.click();
  await expect(hideSwitch).toHaveAttribute("aria-checked", "true");

  const hasHorizontalPageOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth
  );
  expect(hasHorizontalPageOverflow).toBe(false);
  expect(await findAccessibilityViolations(page)).toEqual([]);
});

test("the mobile theme browser supports keyboard navigation without horizontal overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await mockThemeService(page);
  await page.goto("/themes");
  await expect(page.getByRole("heading", { name: "Dracula" })).toBeVisible();

  await expect(
    page.getByRole("link", { name: "Spectre home" })
  ).toBeVisible();

  const search = page.getByRole("searchbox", { name: "Search themes" });
  await search.focus();
  await expect(search).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "All", exact: true })).toBeFocused();

  const hasHorizontalPageOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth
  );
  expect(hasHorizontalPageOverflow).toBe(false);
  expect(await findAccessibilityViolations(page)).toEqual([]);
});

test("a share page with a security warning has no automatically detectable WCAG A or AA violations", async ({
  page,
}) => {
  const encoded = encodeConfig({ command: "/bin/zsh -l", "clipboard-paste-protection": false });
  await page.goto(`/share/custom-config?c=${encoded}`);
  await expect(
    page.getByRole("heading", { name: "This config can run programs or change security settings" })
  ).toBeVisible();

  expect(await findAccessibilityViolations(page)).toEqual([]);
});

test("a share page with every notice and flagged line fits a phone and meets WCAG A and AA", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "spectre-config",
      JSON.stringify({ state: { config: {}, appliedTheme: null, targetVersion: "1.1.0" }, version: 0 })
    );
  });
  const encoded = encodeConfig({
    command: "/opt/homebrew/bin/fish --login",
    "progress-style": true,
    "unknown-option": "x",
  });
  await page.goto(`/share/custom-config?c=${encoded}`);

  await expect(page.getByText("Runs a program", { exact: true })).toBeVisible();
  await expect(page.getByText(/^Needs 1\./)).toBeVisible();
  await expect(page.getByRole("note")).toHaveCount(2);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  ).toBe(false);
  expect(await findAccessibilityViolations(page)).toEqual([]);
});

test("a corrupted share link explains itself and meets WCAG A and AA", async ({ page }) => {
  await page.goto("/share/custom-config?c=not-a-real-payload");

  await expect(page.getByRole("heading", { name: "Invalid share link" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Open editor" })).toBeVisible();
  expect(await findAccessibilityViolations(page)).toEqual([]);
});

test("an unknown page shows the 404 and meets WCAG A and AA", async ({ page }) => {
  const response = await page.goto("/no-such-page");

  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Nothing at this path" })).toBeVisible();
  await page.getByRole("link", { name: "Go home" }).click();
  await expect(page).toHaveURL("/");

  await page.goto("/no-such-page");
  expect(await findAccessibilityViolations(page)).toEqual([]);
});

test("keybind conflict warnings meet WCAG A and AA", async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "spectre-config",
      JSON.stringify({
        state: {
          config: { keybind: ["ctrl+a=new_window", "ctrl+a>n=new_tab", "clear"] },
          appliedTheme: null,
        },
        version: 0,
      })
    );
  });
  await page.goto("/editor");
  await page.getByRole("button", { name: /Keybinds/ }).click();
  await expect(
    page.getByText("No effect: row 2 uses this trigger to start a key sequence.")
  ).toBeVisible();

  expect(await findAccessibilityViolations(page)).toEqual([]);
});

test("the presets panel has no automatically detectable WCAG A or AA violations", async ({
  page,
}) => {
  await page.goto("/editor");
  await page.getByRole("button", { name: "Configuration Presets" }).click();
  const minimal = page.getByRole("article", { name: "Minimal" });
  await minimal.getByText(/What it sets/).click();
  await expect(minimal.locator("pre")).toContainText("window-padding-balance = true");

  expect(await findAccessibilityViolations(page)).toEqual([]);
});
