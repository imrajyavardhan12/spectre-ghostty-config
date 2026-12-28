import { PREVIEWED_SETTING_IDS } from "../src/lib/ghostty/preview-support";
import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./fixtures";

// A value for each setting marked "In preview" that has to change what the terminal draws.
const SAMPLES: Record<string, unknown> = {
  "font-family": ["Times"],
  "font-size": 20,
  theme: "Dracula",
  background: "#400000",
  foreground: "#ff0000",
  "background-opacity": 0.3,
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
};

// What else has to be set for some of them to do anything, in Ghostty too.
const NEEDS: Record<string, Record<string, unknown>> = {
  "adjust-cursor-thickness": { "cursor-style": "bar" },
  "background-opacity-cells": { "background-opacity": 0.5 },
  "palette-generate": { palette: ["1=#cc6666"] },
  "palette-harmonious": { palette: ["1=#cc6666"], "palette-generate": true, background: "#ffffff", foreground: "#000000" },
};

interface Preview {
  page: Page;
  /** The terminal's pixels right now. */
  read: () => Promise<string>;
}

/**
 * Opens the editor with this config. Each page has a context of its own: pages that share one share the saved
 * config too.
 */
async function openPreview(browser: Browser, config: Record<string, unknown>): Promise<Preview> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.addInitScript((state) => {
    localStorage.setItem("spectre-config", JSON.stringify({ state, version: 0 }));
  }, { config, appliedTheme: null });
  await page.goto("/editor");
  await expect(page.getByText(/^\d+×\d+$/)).toBeVisible({ timeout: 15_000 });
  const canvas = page.locator("canvas").first();
  return { page, read: () => canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL()) };
}

test("every setting marked as shown changes what the preview draws", async ({ browser }) => {
  test.slow();
  // Blinking has its own test below, and is off here so that only the setting changes the pixels.
  expect([...Object.keys(SAMPLES), "cursor-style-blink"].sort()).toEqual([...PREVIEWED_SETTING_IDS].sort());

  const pixels = async (config: Record<string, unknown>) => {
    const { page, read } = await openPreview(browser, { "cursor-style-blink": false, ...config });
    // The sample text is written shortly after the terminal opens, so wait until nothing changes.
    let drawn = "";
    await expect(async () => {
      const before = drawn;
      drawn = await read();
      expect(drawn).toBe(before);
    }).toPass({ intervals: [400] });
    await page.context().close();
    return drawn;
  };
  const untouched = await pixels({});
  // The same config draws the same pixels, so a difference below comes from the setting.
  expect(await pixels({})).toBe(untouched);

  const samples = Object.entries(SAMPLES);
  for (let start = 0; start < samples.length; start += 4) {
    await Promise.all(
      samples.slice(start, start + 4).map(async ([id, value]) => {
        const without = id in NEEDS ? await pixels(NEEDS[id]) : untouched;
        expect(await pixels({ ...NEEDS[id], [id]: value }), `${id} changes the preview`).not.toBe(without);
      })
    );
  }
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
      drawn.add(`${this.font} ${loaded ? "loaded" : "missing"}`);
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
