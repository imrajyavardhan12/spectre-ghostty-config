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
    theme: mapConfigToTheme(config),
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

export function getDefaultTheme(): ITheme {
  return {
    background: "#1a1b26",
    foreground: "#c0caf5",
    cursor: "#c0caf5",
    selectionBackground: "#364a82",
    black: "#15161e",
    red: "#f7768e",
    green: "#9ece6a",
    yellow: "#e0af68",
    blue: "#7aa2f7",
    magenta: "#bb9af7",
    cyan: "#7dcfff",
    white: "#a9b1d6",
    brightBlack: "#414868",
    brightRed: "#f7768e",
    brightGreen: "#9ece6a",
    brightYellow: "#e0af68",
    brightBlue: "#7aa2f7",
    brightMagenta: "#bb9af7",
    brightCyan: "#7dcfff",
    brightWhite: "#c0caf5",
  };
}

/**
 * Deterministic signature of everything that affects the mounted `Terminal`
 * instance. Changes outside this set (keybinds, scrollback, font-style,
 * wrapper-only `background-opacity`, palette indices >= 16) keep the same
 * signature so the preview avoids tearing down and recreating WASM state.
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
    // Spreading onto getDefaultTheme() locks key order for all 20 base/ANSI fields.
    theme: { ...getDefaultTheme(), ...options.theme },
    appliedTheme,
  });
}
