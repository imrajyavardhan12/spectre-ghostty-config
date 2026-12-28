import { describe, expect, it } from "vitest";
import { GHOSTTY_BUILTIN_THEMES } from "@/data/ghostty-builtin-themes";
import { WIDE_DEMO_COLS, generateDemoContent, generateSplitContent } from "./demo-content";

// Escape sequences take no columns; every other character here is one column wide.
function visibleLines(content: string): string[] {
  // The status bar comes last, and goes to a row of its own.
  const [sample] = content.split(/\x1b\[\d+;1H/);
  const text = sample.replace(/\x1b(\[[0-9;]*[A-Za-z]|[78])/g, "");
  return text.split("\r\n");
}

const widest = (content: string) => Math.max(...visibleLines(content).map((line) => [...line].length));

describe("generateDemoContent", () => {
  it("keeps the side-by-side layout from 41 columns up, and when the width is unknown", () => {
    const wide = generateDemoContent("Nord", "macos");

    expect(generateDemoContent("Nord", "macos", 41)).toBe(wide);
    expect(generateDemoContent("Nord", "macos", 120)).toBe(wide);
    // The threshold is the width of the wide layout, so a change to one shows up in the other.
    expect(widest(wide)).toBe(WIDE_DEMO_COLS);
  });

  it.each([28, 30, 33, 37, 40])("fits a %i-column terminal without wrapping", (cols) => {
    const content = generateDemoContent("Nord", "macos", cols);

    expect(widest(content)).toBeLessThanOrEqual(cols);
  });

  it("cuts a long theme name to fit rather than wrapping it, in either layout", () => {
    const longest = GHOSTTY_BUILTIN_THEMES.reduce((a, b) => (b.length > a.length ? b : a));

    for (const cols of [28, 37, 41, 44]) {
      const content = generateDemoContent(longest, "macos", cols);
      expect(widest(content), `${longest} at ${cols} columns`).toBeLessThanOrEqual(cols);
    }
  });

  it.each([
    ["wide", 60, 7],
    ["compact", 36, 8],
  ])("leaves lines out of the %s sample rather than scrolling its top away", (_, cols, fewest) => {
    const everything = visibleLines(generateDemoContent("Nord", "macos", cols));
    const fitted = (rows: number) => visibleLines(generateDemoContent("Nord", "macos", cols, rows));

    // One more row, for the status bar.
    expect(fitted(everything.length + 1)).toEqual(everything);
    // The empty first line goes before anything with text in it.
    expect(fitted(everything.length)).toEqual(everything.slice(1));

    for (let rows = everything.length; rows >= fewest; rows -= 1) {
      const lines = fitted(rows);
      expect(lines.length, `${rows} rows`).toBeLessThanOrEqual(rows);
      // What the settings change stays, in order, down to the prompt with the cursor.
      const text = lines.join("\n");
      expect(text.includes("▀".repeat(24)), `${rows} rows`).toBe(rows >= fewest + 5);
      expect(text, `${rows} rows`).toMatch(/███[^]*Underline[^]*Selected[^]*\n {2}user@ghostty:~\$ \[ a != b \]$/);
    }

    // Then the text styles go, then the prompt, and the palette never does.
    const [normal, bright, ...rest] = fitted(fewest - 1);
    expect([normal, bright].every((line) => line.includes("███"))).toBe(true);
    expect(rest).toEqual(["  user@ghostty:~$ [ a != b ]"]);
    expect(fitted(2)).toEqual([normal, bright]);
  });

  it("ends a screen that has room with a status bar from edge to edge, and puts the cursor back", () => {
    const readBar = (cols: number, rows: number) =>
      /\x1b\[(\d+);1H\x1b\[30m\x1b\[42m(.*)\x1b8$/.exec(generateDemoContent("Nord", "macos", cols, rows))?.slice(1);

    expect(readBar(44, 30)).toEqual(["30", `[0] 0:zsh*${" ".repeat(25)}"ghostty"`]);
    // A bar that wraps would scroll the rest away.
    expect(readBar(14, 30)).toEqual(["30", '[0] 0:zsh*"gho']);
    expect(readBar(44, 14)?.[0]).toBe("14");
    expect(readBar(44, 13)).toBeUndefined();
    expect(generateDemoContent("Nord", "macos", 44)).not.toContain("zsh*");
    // With tiny cells the sample ends before the window does.
    for (const cols of [36, 200]) {
      expect(generateDemoContent("Nord", "macos", cols, 100, false)).not.toContain("zsh*");
    }
  });

  it("lets go of the logo before the details beside it, on a narrow screen", () => {
    const text = generateDemoContent("Nord", "macos", 35, 30);

    expect(text).not.toContain("▐█");
    expect(text).toContain("Theme:");
    expect(text).toContain("Hi\r\n");
  });

  it("fits any theme name length at any width", () => {
    for (let cols = 28; cols <= 44; cols += 1) {
      for (let length = 1; length <= 40; length += 1) {
        const content = generateDemoContent("N".repeat(length), "macos", cols);
        expect(widest(content), `${length}-character theme at ${cols} columns`).toBeLessThanOrEqual(
          Math.max(cols, WIDE_DEMO_COLS)
        );
      }
    }
  });

  it.each([36, 60])("keeps control characters in a theme name from the terminal at %i columns", (cols) => {
    // A quoted name in a shared config can hold any character, as an escape such as \\x1b.
    const content = generateDemoContent("\x1b[31mA\x9b2J\x07\nB", "macos", cols);
    expect(content).toBe(generateDemoContent("[31mA2JB", "macos", cols));
  });

  it("keeps the same sample in the compact layout", () => {
    const text = visibleLines(generateDemoContent("Nord", "linux", 36)).join("\n");

    expect(text).toContain("Ghostty Terminal Preview");
    expect(text).toContain("OS: Linux");
    expect(text).toContain("Theme: Nord");
    expect(text).toContain("Color Palette");
    expect(text).toContain("Text Styles");
    expect(text).toContain("Sample Terminal Session");
  });

  it("says Custom when no theme is applied, in both layouts", () => {
    expect(visibleLines(generateDemoContent(null, "macos", 36)).join("\n")).toContain("Theme: Custom");
    expect(visibleLines(generateDemoContent(null, "macos", 60)).join("\n")).toContain("Theme: Custom");
  });
});

describe("generateSplitContent", () => {
  const lines = (...size: Parameters<typeof generateSplitContent>) =>
    generateSplitContent(...size).replace(/\x1b\[[0-9;]*[A-Za-z]/g, "").split("\r\n");

  it("ends at a prompt, and fits a phone", () => {
    expect(lines()).toHaveLength(6);
    expect(lines().at(-1)).toBe("  user@ghostty:~$ ");
    for (const line of lines()) expect(line.length).toBeLessThanOrEqual(28);
  });

  it("leaves lines out when there are few rows, the prompt last", () => {
    expect(lines(60, 5)).toHaveLength(5);
    expect(lines(60, 4)).toEqual(["  user@ghostty:~$ git log", "  user@ghostty:~$ "]);
    expect(lines(60, 1)).toEqual(["  user@ghostty:~$ "]);
  });
});
