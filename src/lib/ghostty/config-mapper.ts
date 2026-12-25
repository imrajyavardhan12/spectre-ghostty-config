import type { ITerminalOptions, ITheme } from "ghostty-web";
import type { ConfigValues } from "@/lib/store/config-store";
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

function mapCursorBlink(blink: unknown): boolean {
  if (typeof blink === "boolean") return blink;
  if (typeof blink === "string") return blink === "true";
  return false;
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
  if (Array.isArray(fontFamily)) {
    const families = fontFamily
      .filter((family): family is string => typeof family === "string")
      .map((family) => family.trim())
      .filter(Boolean)
      .map(formatCssFontFamily);

    return families.length > 0 ? [...families, "monospace"].join(", ") : "monospace";
  }

  if (typeof fontFamily === "string" && fontFamily.trim() !== "") {
    return fontFamily;
  }

  return "monospace";
}

export function mapConfigToTerminalOptions(config: ConfigValues): ITerminalOptions {
  const fontSize = (config["font-size"] as number) || 13;
  const fontFamily = mapFontFamily(config["font-family"]);
  const cursorStyle = mapCursorStyle((config["cursor-style"] as string) || "block");
  const cursorBlink = mapCursorBlink(config["cursor-style-blink"]);

  return {
    cols: 80,
    rows: 24,
    fontSize,
    fontFamily,
    cursorStyle,
    cursorBlink,
    scrollback: 1000,
    disableStdin: true,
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

/** `color` at `opacity` over the backdrop. A color this can't read comes back unchanged. */
function blendOverBackdrop(color: string, opacity: unknown): string {
  if (typeof opacity !== "number" || !(opacity < 1) || !/^#[0-9a-f]{6}$/i.test(color)) return color;
  const alpha = Math.max(opacity, 0);
  const channel = (hex: string, index: number) => parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16);
  const mixed = [0, 1, 2].map((index) =>
    Math.round(channel(color, index) * alpha + channel(PREVIEW_BACKDROP, index) * (1 - alpha))
  );
  return `#${mixed.map((value) => value.toString(16).padStart(2, "0")).join("")}`;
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
 * Deterministic signature of everything that affects the mounted `Terminal` instance. Changes outside this
 * set (keybinds, scrollback, font-style, palette indices >= 16) keep the same signature, so the preview
 * avoids tearing down and recreating WASM state.
 */
export function getPreviewSignature(
  config: ConfigValues,
  appliedTheme: string | null = null
): string {
  const options = mapConfigToTerminalOptions(config);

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
