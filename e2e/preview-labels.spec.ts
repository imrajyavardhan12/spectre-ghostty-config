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
  // The page's own copy of Inter, on every system. It has no italics.
  "font-synthetic-style": { "font-family": ["Inter"] },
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

test("draws ligatures unless a font feature turns them off", async ({ browser }) => {
  // Whether "=>" looks different in one piece than one by one, with the letter spacing the preview needs.
  const joins = async (config: Record<string, unknown>) => {
    const { page } = await openPreview(browser, config);
    const isJoined = await page.locator("canvas").first().evaluate((canvas: HTMLCanvasElement) => {
      const context = canvas.getContext("2d")!;
      const draw = (parts: string[], font: string) => {
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.font = font;
        context.letterSpacing = "0.4px";
        const advance = context.measureText("=").width;
        parts.forEach((part, index) => context.fillText(part, index * advance, 40));
        return canvas.toDataURL();
      };
      const font = '26px "JetBrains Mono"';
      return draw(["=>"], font) !== draw(["=", ">"], font);
    });
    await page.context().close();
    return isJoined;
  };
  expect(await joins({ "cursor-style-blink": false })).toBe(true);
  expect(await joins({ "cursor-style-blink": false, "font-feature": ["-calt"] })).toBe(false);
});

/** What the preview draws, as [text, left, top, letter spacing, font, font synthesis]. */
type DrawnText = [text: string, x: number, y: number, spacing: string, font: string, synthesis: string];

/** Records what the preview draws from the start, optionally with a font for tests on the page. */
async function openRecordedPreview(browser: Browser, config: Record<string, unknown>, fontBytes: number[] = []) {
  const page = await browser.newPage();
  await page.addInitScript(({ state, bytes }) => {
    localStorage.setItem("spectre-config", JSON.stringify({ state, version: 0 }));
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
  const read = () => page.evaluate(() => (window as unknown as { drawn: DrawnText[] }).drawn);
  return { page, read };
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

for (const pixels of ["random", "empty"] as const) {
  test(`stays on the grid in a browser that hands out ${pixels} canvas pixels`, async ({ browser }) => {
    // Inter comes with the page and has no italics. The font for tests has no ideographs.
    const { page, read } = await openRecordedPreview(
      browser, { "font-family-italic": ["Inter"], "font-codepoint-map": ["U+0030-U+0039=Ligature Test"] }, createLigatureFont()
    );
    await page.addInitScript((kind) => {
      const getImageData = CanvasRenderingContext2D.prototype.getImageData;
      CanvasRenderingContext2D.prototype.getImageData = function (...args: Parameters<typeof getImageData>) {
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
