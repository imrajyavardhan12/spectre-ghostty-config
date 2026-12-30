import { PREVIEWED_SETTING_IDS } from "../src/lib/ghostty/preview-support";
import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { createLigatureFont } from "./ligature-font";

// A value for each setting marked "In preview" that has to change what the terminal draws.
const SAMPLES: Record<string, unknown> = {
  "font-family": ["Times"],
  "font-family-bold": ["Times"],
  "font-family-italic": ["Times"],
  "font-family-bold-italic": ["Times"],
  "font-style-bold": "false",
  "font-style-italic": "false",
  "font-style-bold-italic": "false",
  "font-synthetic-style": "no-italic",
  "font-feature": ["-calt"],
  "font-codepoint-map": ["U+0061-U+007A=Times"],
  "font-shaping-break": "no-cursor",
  "font-size": 20,
  theme: "Dracula",
  background: "#400000",
  foreground: "#ff0000",
  "background-opacity": 0.3,
  "background-image": "~/a.png",
  "background-image-opacity": 0.3,
  "background-image-position": "top-left",
  "background-image-fit": "cover",
  "background-image-repeat": true,
  "selection-background": "#ff0000",
  "selection-foreground": "#ff0000",
  "cursor-color": "#ff0000",
  "cursor-text": "#ff0000",
  "cursor-opacity": 0.3,
  "cursor-style": "bar",
  "bold-color": "#ff0000",
  "faint-opacity": 1,
  "minimum-contrast": 21,
  "background-opacity-cells": true,
  "search-foreground": "#ff0000",
  "search-background": "#ff0000",
  "search-selected-foreground": "#ff0000",
  "search-selected-background": "#ff0000",
  palette: ["200=#00ff00"],
  "palette-generate": true,
  "palette-harmonious": true,
  "adjust-cell-width": "2",
  "adjust-cell-height": "20%",
  "adjust-font-baseline": "3",
  "adjust-underline-position": "2",
  "adjust-underline-thickness": "2",
  "adjust-strikethrough-position": "3",
  "adjust-strikethrough-thickness": "2",
  "adjust-overline-position": "2",
  "adjust-overline-thickness": "2",
  "adjust-cursor-thickness": "3",
  "adjust-cursor-height": "-6",
  "adjust-box-thickness": "3",
  "window-padding-x": "10",
  "window-padding-y": "10",
  "window-padding-balance": "equal",
  "window-padding-color": "extend",
};

type Platform = "macos" | "linux";

/** What has to be going on in the preview for a setting to show. */
interface Scene {
  /** Tabs, a split, or both. */
  extras?: string;
  /** Points at the terminal. */
  isPointedAt?: boolean;
  /** Changes the size of the window, and waits for longer than its label shows by default. */
  isResized?: boolean;
}

// The same for the window around the terminal, on the system where it does something.
const WINDOW_SAMPLES: Record<string, [platform: Platform, value: unknown, scene?: Scene]> = {
  title: ["macos", "Work"],
  "window-theme": ["linux", "light"],
  "window-decoration": ["macos", "none"],
  "window-title-font-family": ["macos", "Times"],
  "window-subtitle": ["linux", "working-directory"],
  "window-titlebar-background": ["linux", "#ff0000"],
  "window-titlebar-foreground": ["linux", "#ff0000"],
  "macos-titlebar-style": ["macos", "native"],
  "macos-titlebar-proxy-icon": ["macos", "hidden"],
  "macos-window-buttons": ["macos", "hidden"],
  "gtk-titlebar": ["linux", false],
  "gtk-titlebar-style": ["linux", "tabs"],
  "gtk-toolbar-style": ["linux", "flat"],
  "background-blur": ["macos", "true"],
  "window-show-tab-bar": ["linux", "always"],
  "gtk-tabs-location": ["linux", "bottom", { extras: "tabs" }],
  "gtk-tabs-inverted": ["linux", true, { extras: "tabs" }],
  "gtk-wide-tabs": ["linux", false, { extras: "tabs" }],
  "unfocused-split-opacity": ["macos", 0.2, { extras: "split" }],
  "unfocused-split-fill": ["linux", "#ff0000", { extras: "split" }],
  "split-divider-color": ["linux", "#ff0000", { extras: "split" }],
  "drag-handle": ["macos", "always"],
  scrollbar: ["macos", "never", { isPointedAt: true }],
  "resize-overlay": ["macos", "never", { isResized: true }],
  "resize-overlay-position": ["linux", "top-left", { isResized: true }],
  "resize-overlay-duration": ["macos", "1h", { isResized: true }],
};

// What else has to be set for some of them to do anything, in Ghostty too.
const NEEDS: Record<string, Record<string, unknown>> = {
  "window-titlebar-background": { "window-theme": "ghostty" },
  "window-titlebar-foreground": { "window-theme": "ghostty" },
  // Long enough to still be there for the picture.
  "resize-overlay": { "resize-overlay-duration": "1h" },
  "resize-overlay-position": { "resize-overlay-duration": "1h" },
  "adjust-cursor-thickness": { "cursor-style": "bar" },
  // The page's own copy of Inter, on every system. It has no italics.
  "font-synthetic-style": { "font-family": ["Inter"] },
  "background-opacity-cells": { "background-opacity": 0.5 },
  "background-blur": { "background-opacity": 0.5 },
  "background-image-opacity": { "background-image": "~/a.png" },
  "background-image-position": { "background-image": "~/a.png", "background-image-fit": "none" },
  "background-image-fit": { "background-image": "~/a.png" },
  "background-image-repeat": { "background-image": "~/a.png", "background-image-fit": "none" },
  "palette-generate": { palette: ["1=#cc6666"] },
  "palette-harmonious": { palette: ["1=#cc6666"], "palette-generate": true, background: "#ffffff", foreground: "#000000" },
};

interface Preview {
  page: Page;
  /** The terminal's pixels right now. */
  read: () => Promise<string>;
  /** The pixels of the window with the terminal in it. */
  readWindow: () => Promise<string>;
}

/**
 * Opens the editor with this config. Each page has a context of its own: pages that share one share the saved
 * config too.
 */
async function openPreview(
  browser: Browser,
  config: Record<string, unknown>,
  platform: Platform = "macos",
  extras = ""
): Promise<Preview> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.addInitScript(({ state, system, extras }) => {
    localStorage.setItem("spectre-config", JSON.stringify({ state, version: 0 }));
    localStorage.setItem("spectre-preview-platform", system);
    localStorage.setItem("spectre-preview-extras", extras);
  }, { state: { config, appliedTheme: null }, system: platform, extras });
  await page.goto("/editor");
  await expect(page.getByText(/^\d+×\d+$/)).toBeVisible({ timeout: 15_000 });
  const canvas = page.locator("canvas").first();
  return {
    page,
    read: () => canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL()),
    readWindow: async () => (await page.locator("[data-preview-window]").screenshot()).toString("base64"),
  };
}

/** What the preview draws for a config once nothing changes any more, in the terminal or the whole window. */
async function readPixels(browser: Browser, config: Record<string, unknown>, windowOn?: Platform, scene: Scene = {}) {
  // Blinking has its own test below, and is off here so that only the setting changes the pixels.
  const preview = await openPreview(browser, { "cursor-style-blink": false, ...config }, windowOn, scene.extras);
  if (scene.isPointedAt) await preview.page.locator("[data-preview-window] canvas").first().hover();
  if (scene.isResized) {
    // A new terminal's size settles without a label.
    await preview.page.waitForTimeout(700);
    const { width, height } = preview.page.viewportSize()!;
    await preview.page.setViewportSize({ width, height: height - 60 });
    await preview.page.waitForTimeout(1200);
  }
  const read = windowOn ? preview.readWindow : preview.read;
  // The sample text is written shortly after the terminal opens.
  let drawn = "";
  await expect(async () => {
    const before = drawn;
    drawn = await read();
    expect(drawn).toBe(before);
  }).toPass({ intervals: [400] });
  await preview.page.context().close();
  return drawn;
}

/**
 * How many pixels differ between two pictures of the window. The browser doesn't smooth its round corners the same
 * each time, by up to 4 of 255 where that was seen, so a difference that small doesn't count.
 */
function countChangedPixels(page: Page, before: string, after: string): Promise<number> {
  return page.evaluate(async (pictures) => {
    const [a, b] = await Promise.all(
      pictures.map(async (picture) => {
        const image = new Image();
        image.src = `data:image/png;base64,${picture}`;
        await image.decode();
        const canvas = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height });
        const context = canvas.getContext("2d")!;
        context.drawImage(image, 0, 0);
        return context.getImageData(0, 0, image.width, image.height);
      })
    );
    if (a.width !== b.width || a.height !== b.height) return Infinity;
    const changed = new Set<number>();
    a.data.forEach((value, index) => {
      if (Math.abs(value - b.data[index]) > 8) changed.add(index >> 2);
    });
    return changed.size;
  }, [before, after]);
}

test("every setting marked as shown has a sample here", () => {
  expect([...Object.keys(SAMPLES), ...Object.keys(WINDOW_SAMPLES), "cursor-style-blink"].sort()).toEqual(
    [...PREVIEWED_SETTING_IDS].sort()
  );
});

// In parts, so that none runs out of time on a slow machine.
const TERMINAL_PARTS = 3;
for (let part = 0; part < TERMINAL_PARTS; part++) {
  test(`every terminal setting marked as shown changes what the preview draws, part ${part + 1}`, async ({ browser }) => {
    test.slow();
    const untouched = await readPixels(browser, {});
    // The same config draws the same pixels, so a difference below comes from the setting.
    expect(await readPixels(browser, {})).toBe(untouched);

    const samples = Object.entries(SAMPLES).filter((_, index) => index % TERMINAL_PARTS === part);
    for (let start = 0; start < samples.length; start += 4) {
      await Promise.all(
        samples.slice(start, start + 4).map(async ([id, value]) => {
          const without = id in NEEDS ? await readPixels(browser, NEEDS[id]) : untouched;
          expect(await readPixels(browser, { ...NEEDS[id], [id]: value }), `${id} changes the preview`).not.toBe(without);
        })
      );
    }
  });
}

const WINDOW_PARTS = 3;
for (let part = 0; part < WINDOW_PARTS; part++) {
  test(`every window setting marked as shown changes the window on its system, part ${part + 1}`, async ({ browser }) => {
    test.slow();
    // A blank page to compare on.
    const page = await browser.newPage();
    // Pictures of what several samples are compared with, taken once.
    const pictures = new Map<string, Promise<string>>();
    const readWithout = (id: string, platform: Platform, scene?: Scene) => {
      const key = JSON.stringify([NEEDS[id], platform, scene]);
      if (!pictures.has(key)) pictures.set(key, readPixels(browser, NEEDS[id] ?? {}, platform, scene));
      return pictures.get(key)!;
    };
    const samples = Object.entries(WINDOW_SAMPLES).filter((_, index) => index % WINDOW_PARTS === part);
    const [[firstId, [firstPlatform, , firstScene]]] = samples;
    // As above, so that a difference comes from the setting.
    const again = await readPixels(browser, NEEDS[firstId] ?? {}, firstPlatform, firstScene);
    expect(await countChangedPixels(page, await readWithout(firstId, firstPlatform, firstScene), again)).toBe(0);

    for (let start = 0; start < samples.length; start += 4) {
      await Promise.all(
        samples.slice(start, start + 4).map(async ([id, [platform, value, scene]]) => {
          const without = await readWithout(id, platform, scene);
          const changed = await readPixels(browser, { ...NEEDS[id], [id]: value }, platform, scene);
          expect(await countChangedPixels(page, without, changed), `${id} changes the preview`).toBeGreaterThan(0);
        })
      );
    }
    await page.close();
  });
}

test("switches the preview between macOS and Linux, and keeps the choice", async ({ browser }) => {
  // Without a stored choice: the browser says which system this is.
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/editor");
  const grid = page.getByText(/^\d+×\d+$/);
  await expect(grid).toBeVisible({ timeout: 15_000 });

  const startsAsLinux = await page.getByRole("radio", { name: "Linux" }).isChecked();
  const firstGrid = (await grid.textContent())!;
  await page.getByRole("radio", { name: "macOS" }).click();
  await expect(page.locator('[data-preview-title-bar="macos"]')).toBeVisible();
  if (startsAsLinux) await expect(grid).not.toHaveText(firstGrid);
  const macGrid = await grid.textContent();
  await page.getByRole("radio", { name: "macOS" }).press("ArrowRight");
  await expect(page.locator('[data-preview-title-bar="gtk"]')).toBeVisible();
  // Points are bigger there, so fewer cells fit.
  await expect(grid).not.toHaveText(macGrid!);

  await page.getByRole("tab", { name: "Config" }).click();
  await page.getByRole("tab", { name: "Preview" }).click();
  await expect(page.getByRole("radio", { name: "Linux" })).toBeChecked();
  await page.reload();
  await expect(page.getByRole("radio", { name: "Linux" })).toBeChecked();
  await context.close();
});

test("blurs the desktop behind the window up to its edges, on a sharp screen too", async ({ browser }) => {
  const context = await browser.newContext({ deviceScaleFactor: 2 });
  const page = await context.newPage();
  await page.addInitScript(() => {
    const config = { "background-opacity": 0, "background-blur": "true", "window-decoration": "none" };
    localStorage.setItem("spectre-config", JSON.stringify({ state: { config, appliedTheme: null }, version: 0 }));
    localStorage.setItem("spectre-preview-platform", "macos");
  });
  await page.goto("/editor");
  await expect(page.getByText(/^\d+×\d+$/)).toBeVisible({ timeout: 15_000 });
  await page.addStyleTag({ content: "[data-preview-window] canvas { visibility: hidden }" });
  const picture = (await page.locator("[data-preview-window]").screenshot()).toString("base64");

  // Without a blur, the shapes of the sample desktop change color from one pixel to the next.
  const { largestStep, darkest } = await page.evaluate(async (source) => {
    const image = new Image();
    image.src = `data:image/png;base64,${source}`;
    await image.decode();
    const canvas = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height });
    const drawing = canvas.getContext("2d")!;
    drawing.drawImage(image, 0, 0);
    const columns = [6, image.width - 7].map((x) => [...drawing.getImageData(x, 6, 1, image.height - 12).data]);
    const steps = columns.flatMap((data) => data.slice(4).map((value, index) => Math.abs(value - data[index])));
    // The blue of each pixel. The page behind the window has almost none, and every color of the desktop has a lot.
    const blues = columns.flatMap((data) => data.filter((_, index) => index % 4 === 2));
    return { largestStep: Math.max(...steps), darkest: Math.min(...blues) };
  }, picture);
  expect(largestStep).toBeLessThan(6);
  // A blur that fades at the edges lets the dark page through.
  expect(darkest).toBeGreaterThan(90);
  await context.close();
});

test("draws a new terminal before it shows, for a split and for another system", async ({ browser }) => {
  const { page } = await openPreview(browser, {});
  for (const name of ["Split", "Linux"]) {
    const isDrawn = await page.evaluate(async (name) => {
      const control = [...document.querySelectorAll<HTMLElement>("button")].find((button) => button.textContent === name);
      control!.click();
      // Before the browser paints for the first time after the click.
      await new Promise(requestAnimationFrame);
      return [...document.querySelectorAll<HTMLCanvasElement>("[data-preview-window] canvas")].map((canvas) => {
        const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
        return data.some((value) => value !== 0);
      });
    }, name);
    expect(isDrawn, name).toEqual([true, true]);
  }
  await page.context().close();
});

test("adds tabs and a split to the preview, keeps both, and labels the new size for a moment", async ({ browser }) => {
  const { page } = await openPreview(browser, { "resize-overlay-duration": "2s" });
  const terminals = page.locator("[data-preview-window] canvas");
  const label = page.locator('[data-part="resize-label"]');
  const grid = page.getByText(/^\d+×\d+$/);
  await page.waitForTimeout(700);
  await expect(label).toHaveCount(0);
  const before = (await terminals.first().boundingBox())!.height;

  await page.getByRole("button", { name: "Split" }).click();
  await expect(terminals).toHaveCount(2);
  // Only the one that got smaller. The other is new.
  await expect(label).toHaveCount(1);
  await expect(label).toHaveText((await grid.textContent())!.replace("×", " ⨯ "));
  expect((await terminals.first().boundingBox())!.height).toBeLessThan(before * 0.7);
  await expect(label).toHaveCount(0, { timeout: 4000 });

  await page.getByRole("button", { name: "Tabs" }).click();
  await expect(page.locator('[data-preview-title-bar="macos-tab-bar"]')).toBeVisible();
  // The init script writes the storage of the first visit again, so read what was stored.
  expect(await page.evaluate(() => localStorage.getItem("spectre-preview-extras"))).toBe("split,tabs");

  // On a phone, the switches under the preview stay on screen.
  await page.setViewportSize({ width: 320, height: 700 });
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  for (const control of [page.getByRole("button", { name: "Tabs" }), page.getByRole("radio", { name: "Linux" })]) {
    const place = (await control.boundingBox())!;
    expect(place.x).toBeGreaterThanOrEqual(0);
    expect(place.x + place.width).toBeLessThanOrEqual(320);
  }
  await page.context().close();
});

/** What the preview draws, as [text, left, top, letter spacing, font, font synthesis]. */
type DrawnText = [text: string, x: number, y: number, spacing: string, font: string, synthesis: string];

/** Records what the preview draws from the start, optionally with a font for tests on the page. */
async function recordPreview(page: Page, config: Record<string, unknown>, fontBytes: number[] = []) {
  await page.addInitScript(({ state, bytes }) => {
    localStorage.setItem("spectre-config", JSON.stringify({ state, version: 0 }));
    localStorage.setItem("spectre-preview-platform", "macos");
    if (bytes.length > 0) {
      const font = new FontFace("Ligature Test", new Uint8Array(bytes));
      document.fonts.add(font);
      void font.load();
    }
    const drawn: unknown[] = [];
    Object.assign(window, { drawn });
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y) {
      if (this.canvas.role === "img") drawn.push([text, x, y, this.letterSpacing, this.font, this.canvas.style.fontSynthesis]);
      return fillText.call(this, text, x, y);
    };
  }, { state: { config, appliedTheme: null }, bytes: fontBytes });
  return () => page.evaluate(() => (window as unknown as { drawn: DrawnText[] }).drawn);
}

async function openRecordedPreview(browser: Browser, config: Record<string, unknown>, fontBytes: number[] = []) {
  const page = await browser.newPage();
  return { page, read: await recordPreview(page, config, fontBytes) };
}

// Ghostty's own font makes "=>" with `calt`, from a glyph for each character. The font for tests has a single glyph.
for (const [family, feature, features, isJoined] of [
  ["JetBrains Mono", "calt", [], true],
  ["JetBrains Mono", "calt", ["-calt"], false],
  ["JetBrains Mono", "calt", ["-liga"], true],
  ["Ligature Test", "liga", [], true],
  ["Ligature Test", "liga", ["-calt"], true],
  ["Ligature Test", "liga", ["-liga"], false],
  ["Ligature Test", "calt", [], true],
  ["Ligature Test", "calt", ["-calt"], false],
  ["Ligature Test", "calt", ["-liga"], true],
] as const) {
  test(`${isJoined ? "joins" : "keeps apart"} => made by ${feature} in ${family} with [${features}]`, { tag: "@all-browsers" }, async ({ page }) => {
    const config = { "cursor-style-blink": false, "font-family": [family], "font-feature": features };
    const read = await recordPreview(page, config, createLigatureFont(feature));
    await page.goto("/editor");
    await expect(page.getByText(/^\d+×\d+$/)).toBeVisible({ timeout: 15_000 });
    // Only what it draws once it has its fonts counts, and a new size makes it draw again.
    await page.evaluate(async () => {
      await document.fonts.ready;
      (window as unknown as { drawn: DrawnText[] }).drawn.length = 0;
    });
    await page.setViewportSize({ width: 1440, height: 860 });
    await expect.poll(async () => (await read()).some(([text]) => text.includes("="))).toBe(true);

    // In one piece it can still be drawn without the ligature, so draw it again the same way.
    const piece = (await read()).find(([text]) => text.includes("=>"));
    const looksJoined = !!piece && await page.locator("[data-preview-window] canvas").first().evaluate(
      (canvas: HTMLCanvasElement, [, , , spacing, font]) => {
        const context = canvas.getContext("2d")!;
        const draw = (parts: string[]) => {
          context.clearRect(0, 0, canvas.width, canvas.height);
          context.font = font;
          context.letterSpacing = spacing;
          const advance = context.measureText("=").width;
          parts.forEach((part, index) => context.fillText(part, index * advance, 40));
          return canvas.toDataURL();
        };
        return draw(["=>"]) !== draw(["=", ">"]);
      },
      piece
    );
    expect(looksJoined).toBe(isJoined);
  });
}

test("draws a ligature that letter spacing would break, and keeps the text around it on the grid", async ({ browser }) => {
  const { page, read } = await openRecordedPreview(
    browser, { "font-family": ["Ligature Test"], "adjust-cell-width": "5" }, createLigatureFont()
  );
  await page.goto("/editor");
  await expect(page.getByText(/^\d+×\d+$/)).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => (await read()).map(([text]) => text)).toContain("===");

  const drawn = await read();
  const [arrow, ligature, unequal] = ["->", "=>", "!="].map((text) => drawn.find(([other]) => other === text)!);
  expect([arrow, ligature, unequal].map(([, , , spacing]) => parseFloat(spacing) > 0)).toEqual([true, false, true]);
  // Each two characters and a space after the one before. A cell is 8 wide, and 5 more.
  expect(ligature[1] - arrow[1]).toBeCloseTo(3 * 13);
  expect(unequal[1] - ligature[1]).toBeCloseTo(3 * 13);
  await page.close();
});

for (const pixels of ["random", "empty", "no"] as const) {
  test(`stays on the grid in a browser that hands out ${pixels} canvas pixels`, async ({ browser }) => {
    // Inter comes with the page and has no italics. The font for tests has no ideographs.
    const { page, read } = await openRecordedPreview(
      browser, { "font-family-italic": ["Inter"], "font-codepoint-map": ["U+0030-U+0039=Ligature Test"] }, createLigatureFont()
    );
    await page.addInitScript((kind) => {
      const getImageData = CanvasRenderingContext2D.prototype.getImageData;
      CanvasRenderingContext2D.prototype.getImageData = function (...args: Parameters<typeof getImageData>) {
        if (kind === "no") throw new DOMException("Not allowed", "SecurityError");
        const image = getImageData.apply(this, args);
        image.data.forEach((_, index) => (image.data[index] = kind === "random" ? Math.random() * 256 : 255));
        return image;
      };
    }, pixels);
    await page.goto("/editor");
    await expect(page.getByText(/^\d+×\d+$/)).toBeVisible({ timeout: 15_000 });
    await expect.poll(async () => (await read()).length).toBeGreaterThan(100);

    const drawn = await read();
    expect(drawn.filter(([text]) => text.length > 1)).toEqual([]);
    // The browser has to make these up.
    const italics = drawn.filter(([, , , , font]) => /^italic \d+px Inter/.test(font));
    expect(italics.length).toBeGreaterThan(0);
    expect(italics.filter(([, , , , , synthesis]) => synthesis === "none")).toEqual([]);
    // As big as makes its "x" as high as the main font's. How high that is differs a little between systems.
    const [main, backup] = await page.evaluate(() => {
      const context = document.createElement("canvas").getContext("2d")!;
      return ["JetBrains Mono", "Ligature Test"].map((family) => {
        context.font = `1000px "${family}"`;
        return context.measureText("x").actualBoundingBoxAscent;
      });
    });
    expect(main / backup).toBeLessThan(0.9);
    const mapped = drawn.filter(([, , , , font]) => font.includes("Ligature Test"));
    expect(mapped.length).toBeGreaterThan(0);
    for (const [, , , , font] of mapped) expect(parseFloat(font)).toBeCloseTo((13 * main) / backup, 1);
    await page.close();
  });
}

test("looks for ligatures again in a font that arrives late", async ({ browser }) => {
  const { page, read } = await openRecordedPreview(browser, { "font-shaping-break": "no-cursor" });
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/*.woff2", async (route) => {
    await held;
    await route.continue();
  });
  // The page only counts as loaded once it has its fonts.
  await page.goto("/editor", { waitUntil: "commit" });
  await expect(page.getByText(/^\d+×\d+$/)).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => (await read()).length).toBeGreaterThan(0);
  // The cursor's line is the one with brackets. Its characters only stay in one piece where they are a ligature.
  const isJoinedAtCursor = async () => {
    const drawn = await read();
    const lines = drawn.filter(([text]) => text === "[").map(([, , y]) => y);
    return drawn.some(([text, , y]) => text === "!=" && lines.includes(y));
  };
  expect(await isJoinedAtCursor()).toBe(false);

  release();
  await expect.poll(isJoinedAtCursor).toBe(true);
  await page.close();
});

test("keeps text drawn in one go on the grid", async ({ browser }) => {
  // How wide each character comes out. Browsers may round them at the size they are drawn, depending on the screen.
  const page = await browser.newPage();
  await page.addInitScript(() => {
    const widths: number[] = [];
    Object.assign(window, { widths });
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      if (this.canvas.role === "img" && text.length > 1) widths.push(this.measureText(text).width / text.length);
      return fillText.call(this, text, ...args);
    };
    localStorage.setItem("spectre-config", JSON.stringify({ state: { config: { "font-size": 14 }, appliedTheme: null }, version: 0 }));
    localStorage.setItem("spectre-preview-platform", "macos");
  });
  await page.goto("/editor");
  await expect(page.getByText(/^\d+×\d+$/)).toBeVisible({ timeout: 15_000 });
  const read = () => page.evaluate(() => (window as unknown as { widths: number[] }).widths);
  await expect.poll(async () => (await read()).length).toBeGreaterThan(10);
  // At 14 pixels a cell is 8 wide, and a character of this font 8.4.
  for (const width of await read()) expect(width).toBeCloseTo(8, 1);
  await page.close();
});

test("draws with Ghostty's own font unless another one is set", async ({ browser }) => {
  // Hold the font back, so this fails if the terminal opens before it has loaded.
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.route("**/*.woff2", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  // What the canvas asks for, and whether the page's own copy was there at the time. `document.fonts.check` can't
  // tell: it says yes while the font is still on its way.
  await page.addInitScript(() => {
    const drawn = new Set<string>();
    Object.assign(window, { drawnFonts: drawn });
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (...args) {
      const loaded = [...document.fonts].some((face) => face.family === "JetBrains Mono" && face.status === "loaded");
      // Not the canvas that only finds out about fonts, which takes itself off the page again.
      if (this.canvas.role === "img") drawn.add(`${this.font} ${loaded ? "loaded" : "missing"}`);
      return fillText.apply(this, args);
    };
  });
  await page.goto("/editor");
  await expect(page.getByText(/^\d+×\d+$/)).toBeVisible({ timeout: 15_000 });
  const drawnFonts = () =>
    page.evaluate(() => [...(window as unknown as { drawnFonts: Set<string> }).drawnFonts]);
  await expect.poll(async () => (await drawnFonts()).length).toBeGreaterThan(0);
  for (const font of await drawnFonts()) expect(font).toMatch(/px "JetBrains Mono", monospace loaded$/);
  await context.close();
});

/** How many different pictures the terminal draws over two seconds. */
async function countFrames({ page, read }: Preview) {
  const frames = new Set<string>();
  for (let sample = 0; sample < 10; sample++) {
    frames.add(await read());
    await page.waitForTimeout(200);
  }
  return frames.size;
}

test("the preview's cursor blinks unless the setting is off, as in Ghostty", async ({ browser }) => {
  const frames = await Promise.all(
    [{}, { "cursor-style-blink": true }, { "cursor-style-blink": false }].map(async (config) => {
      const preview = await openPreview(browser, config);
      await preview.page.waitForTimeout(1000);
      const count = await countFrames(preview);
      await preview.page.context().close();
      return count;
    })
  );
  expect(frames).toEqual([2, 2, 1]);
});

test("the open preview follows a change to reduced motion and to the blink setting", async ({ browser }) => {
  const preview = await openPreview(browser, {});
  const { page } = preview;
  // Rebuilding the terminal takes a moment, so count until it settles.
  const expectFrames = (count: number) =>
    expect(async () => expect(await countFrames(preview)).toBe(count)).toPass({ timeout: 15_000 });
  await expectFrames(2);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expectFrames(1);

  // Someone who asked for less motion still gets a blinking cursor by setting it, and a steady one after a reset.
  await page.getByRole("button", { name: /^Cursor/ }).first().click();
  await page.getByRole("combobox", { name: "Cursor Blink" }).click();
  await page.getByRole("option", { name: "Always Blink" }).click();
  await expectFrames(2);
  await page.getByRole("button", { name: "Reset Cursor Blink to default" }).click();
  await expectFrames(1);
  await page.context().close();
});
