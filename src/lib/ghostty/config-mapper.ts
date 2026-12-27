import type { ITheme } from "ghostty-web";
import type { ConfigValues } from "@/lib/store/config-store";
import { GHOSTTY_FONT_STACK } from "@/lib/ghostty/preview-font";
import { normalizePaletteEntries, parsePaletteEntry } from "@/lib/utils/palette";
import { toCssColor } from "@/lib/utils/ghostty-color";

const ANSI_COLOR_NAMES = [
  "black",
  "red",
  "green",
  "yellow",
  "blue",
  "magenta",
  "cyan",
  "white",
  "brightBlack",
  "brightRed",
  "brightGreen",
  "brightYellow",
  "brightBlue",
  "brightMagenta",
  "brightCyan",
  "brightWhite",
] as const;

type AnsiColorName = (typeof ANSI_COLOR_NAMES)[number];

/** The terminal canvas reads CSS colors, so every color form, X11 names included, becomes #rrggbb. */
const previewColor = toCssColor;

function mapPaletteToTheme(palette: string[]): Partial<ITheme> {
  const theme: Partial<ITheme> = {};
  
  for (const entry of normalizePaletteEntries(palette)) {
    const parsed = parsePaletteEntry(entry);
    if (!parsed) continue;
    
    const { index, color } = parsed;
    
    if (index >= 0 && index < 16) {
      const colorName = ANSI_COLOR_NAMES[index];
      (theme as Record<AnsiColorName, string>)[colorName] = previewColor(color);
    }
  }
  
  return theme;
}

function mapCursorStyle(style: string): "block" | "underline" | "bar" {
  switch (style) {
    case "block":
    case "block_hollow":
      return "block";
    case "bar":
      return "bar";
    case "underline":
      return "underline";
    default:
      return "block";
  }
}

/** Unset, Ghostty's cursor blinks. Someone who asked for less motion gets that only by setting it. */
function mapCursorBlink(blink: unknown, reducedMotion: boolean): boolean {
  if (blink === undefined || blink === null || blink === "") return !reducedMotion;
  return blink !== false && blink !== "false";
}

const CSS_GENERIC_FONT_FAMILIES = new Set([
  "serif",
  "sans-serif",
  "monospace",
  "cursive",
  "fantasy",
  "system-ui",
  "ui-serif",
  "ui-sans-serif",
  "ui-monospace",
  "ui-rounded",
  "emoji",
  "math",
  "fangsong",
]);

function formatCssFontFamily(family: string): string {
  const trimmed = family.trim();

  if (CSS_GENERIC_FONT_FAMILIES.has(trimmed.toLowerCase())) {
    return trimmed;
  }

  if (/^[a-zA-Z_][\w-]*$/.test(trimmed)) {
    return trimmed;
  }

  return `"${trimmed.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function mapFontFamily(fontFamily: unknown): string {
  const families = (Array.isArray(fontFamily) ? fontFamily : [fontFamily])
    .filter((family): family is string => typeof family === "string")
    .map((family) => family.trim())
    .filter(Boolean)
    .map(formatCssFontFamily);

  return [...families, GHOSTTY_FONT_STACK].join(", ");
}

// Ghostty keeps the size between 1 and 255 when it reloads a config (`Surface.zig`), but text under 4 can't be read, and a screen full of
// it takes the engine a long time and a lot of memory. Typing "16" passes through "1".
const MIN_FONT_SIZE = 4;
const MAX_FONT_SIZE = 255;

/** What the preview's terminal is drawn with. */
export interface PreviewOptions {
  /** In CSS pixels. */
  fontSize: number;
  /** A CSS font stack. */
  fontFamily: string;
  cursorStyle: "block" | "underline" | "bar";
  cursorBlink: boolean;
  theme: ReturnType<typeof resolvePreviewColors>;
}

export function mapConfigToTerminalOptions(config: ConfigValues, reducedMotion = false): PreviewOptions {
  const size = parseFloat(String(config["font-size"]));
  const fontSize = Number.isNaN(size) ? 13 : Math.min(Math.max(size, MIN_FONT_SIZE), MAX_FONT_SIZE);
  const fontFamily = mapFontFamily(config["font-family"]);
  const cursorStyle = mapCursorStyle((config["cursor-style"] as string) || "block");
  const cursorBlink = mapCursorBlink(config["cursor-style-blink"], reducedMotion);

  return {
    fontSize,
    fontFamily,
    cursorStyle,
    cursorBlink,
    theme: resolvePreviewColors(config),
  };
}

export function mapConfigToTheme(config: ConfigValues): ITheme {
  const theme: ITheme = {};

  if (config["background"]) {
    theme.background = previewColor(config["background"] as string);
  }
  if (config["foreground"]) {
    theme.foreground = previewColor(config["foreground"] as string);
  }
  if (config["cursor-color"]) {
    theme.cursor = previewColor(config["cursor-color"] as string);
  }
  if (config["cursor-text"]) {
    theme.cursorAccent = previewColor(config["cursor-text"] as string);
  }
  if (config["selection-background"]) {
    theme.selectionBackground = previewColor(config["selection-background"] as string);
  }
  if (config["selection-foreground"]) {
    theme.selectionForeground = previewColor(config["selection-foreground"] as string);
  }

  const palette = config["palette"] as string[] | undefined;
  if (palette && Array.isArray(palette)) {
    const paletteTheme = mapPaletteToTheme(palette);
    Object.assign(theme, paletteTheme);
  }

  return theme;
}

/** Ghostty's own colors (`background` and `foreground` in Config.zig, `Name.default` in color.zig). */
const GHOSTTY_DEFAULT_COLORS = {
  background: "#282c34",
  foreground: "#ffffff",
  black: "#1d1f21",
  red: "#cc6666",
  green: "#b5bd68",
  yellow: "#f0c674",
  blue: "#81a2be",
  magenta: "#b294bb",
  cyan: "#8abeb7",
  white: "#c5c8c6",
  brightBlack: "#666666",
  brightRed: "#d54e53",
  brightGreen: "#b9ca4a",
  brightYellow: "#e7c547",
  brightBlue: "#7aa6da",
  brightMagenta: "#c397d8",
  brightCyan: "#70c0b1",
  brightWhite: "#eaeaea",
} satisfies ITheme;

/** What shows through a see-through window: the page behind the preview, `--background` in globals.css. */
export const PREVIEW_BACKDROP = "#141615";

const isHexColor = (color: string) => /^#[0-9a-f]{6}$/i.test(color);
const channels = (hex: string) => [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));

/** `color` at `alpha` over another one, both as #rrggbb. */
function mixOver(color: string, under: string, alpha: number): string {
  const below = channels(under);
  const mixed = channels(color).map((value, index) => Math.round(value * alpha + below[index] * (1 - alpha)));
  return `#${mixed.map((value) => value.toString(16).padStart(2, "0")).join("")}`;
}

/** `color` at `opacity` over the backdrop. A color this can't read comes back unchanged. */
function blendOverBackdrop(color: string, opacity: unknown): string {
  if (typeof opacity !== "number" || !(opacity < 1) || !isHexColor(color)) return color;
  return mixOver(color, PREVIEW_BACKDROP, Math.max(opacity, 0));
}

/** The WCAG contrast ratio of two #rrggbb colors, from 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const luminance = (color: string) => {
    const [red, green, blue] = channels(color).map((value) => {
      const channel = value / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  const [darker, lighter] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * The color for the small text in the preview's title bar: the window's text color at `strength`, or as strong as
 * it takes to read it (WCAG AA, 4.5:1). Black or white stands in for a text color too close to the background.
 */
export function resolveTitleColor(background: string, foreground: string, strength: number): string {
  if (!isHexColor(background) || !isHexColor(foreground)) return foreground;
  const choices = [mixOver(foreground, background, strength), foreground, "#ffffff", "#000000"];
  return choices.find((color) => contrastRatio(color, background) >= 4.5) ?? foreground;
}

/** The web engine takes black for "not set" and draws its own color instead, so black is one step lighter here. */
function avoidUnsetBlack(color: string): string {
  return color === "#000000" ? "#010101" : color;
}

/** The window's own colors, before `background-opacity`. */
export function resolveWindowColors(config: ConfigValues) {
  const { background, foreground } = mapConfigToTheme(config);
  return {
    background: avoidUnsetBlack(background ?? GHOSTTY_DEFAULT_COLORS.background),
    foreground: avoidUnsetBlack(foreground ?? GHOSTTY_DEFAULT_COLORS.foreground),
  };
}

/**
 * Every color the preview draws with: the config's, then Ghostty's defaults. The web engine only paints solid
 * backgrounds, so `background-opacity` is mixed into the background color, which leaves the text at full strength.
 */
export function resolvePreviewColors(config: ConfigValues) {
  const { background, foreground } = resolveWindowColors(config);
  const colors = {
    ...GHOSTTY_DEFAULT_COLORS,
    // Unset, the cursor and the selection are the window's colors the other way around.
    cursor: foreground,
    cursorAccent: background,
    selectionBackground: foreground,
    selectionForeground: background,
    ...mapConfigToTheme(config),
    foreground,
    background: blendOverBackdrop(background, config["background-opacity"]),
  };

  // Cursor and selection colors can follow the cell under them. Most cells have the window's colors.
  const cellColors: Record<string, string> = { "cell-foreground": foreground, "cell-background": background };
  for (const [name, color] of Object.entries(colors)) {
    colors[name as keyof typeof colors] = avoidUnsetBlack(cellColors[color] ?? color);
  }
  return colors;
}

/**
 * Everything the drawing depends on, as one string. Changes outside this set (keybinds, scrollback, font-style,
 * palette indices >= 16) keep the same signature, so the preview isn't drawn again for them.
 */
export function getPreviewSignature(
  config: ConfigValues,
  appliedTheme: string | null = null,
  reducedMotion = false
): string {
  const options = mapConfigToTerminalOptions(config, reducedMotion);

  return JSON.stringify({
    fontSize: options.fontSize,
    fontFamily: options.fontFamily,
    cursorStyle: options.cursorStyle,
    cursorBlink: options.cursorBlink,
    theme: options.theme,
    // The sample text shows these too, and different ones can blend to the same background.
    window: resolveWindowColors(config),
    appliedTheme,
  });
}
