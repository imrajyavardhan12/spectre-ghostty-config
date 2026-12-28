import type { ConfigValues } from "@/lib/store/config-store";
import { resolvePreviewColors, type PreviewColors } from "@/lib/ghostty/preview-colors";
import { GHOSTTY_FONT_STACK } from "@/lib/ghostty/preview-font";
import { resolveMetricModifiers, type MetricModifiers } from "@/lib/ghostty/preview-metrics";

const CURSOR_STYLES = ["block", "bar", "underline", "block_hollow"] as const;
type CursorStyle = (typeof CURSOR_STYLES)[number];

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

  // Always quoted: a bare word such as "default" or "inherit" means something else to CSS, which then ignores the
  // whole font.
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

// Ghostty keeps the size between 1 and 255 when it reloads a config (`Surface.zig`), but text under 4 can't be read,
// and a screen full of it takes the engine a long time and a lot of memory. Typing "16" passes through "1".
const MIN_FONT_SIZE = 4;
const MAX_FONT_SIZE = 255;

/** What the preview's terminal is drawn with. */
export interface PreviewOptions {
  /** In CSS pixels. */
  fontSize: number;
  /** A CSS font stack. */
  fontFamily: string;
  cursorStyle: CursorStyle;
  cursorBlink: boolean;
  /** What the `adjust-*` settings change about the size of a cell and the lines in it. */
  metrics: MetricModifiers;
  colors: PreviewColors;
}

export function mapConfigToTerminalOptions(config: ConfigValues, reducedMotion = false): PreviewOptions {
  const size = parseFloat(String(config["font-size"]));
  const fontSize = Number.isNaN(size) ? 13 : Math.min(Math.max(size, MIN_FONT_SIZE), MAX_FONT_SIZE);
  const fontFamily = mapFontFamily(config["font-family"]);
  const cursorStyle = CURSOR_STYLES.find((style) => style === config["cursor-style"]) ?? "block";
  const cursorBlink = mapCursorBlink(config["cursor-style-blink"], reducedMotion);

  return {
    fontSize,
    fontFamily,
    cursorStyle,
    cursorBlink,
    metrics: resolveMetricModifiers(config),
    colors: resolvePreviewColors(config),
  };
}

/**
 * Everything the drawing depends on, as one string. Changes outside this set (keybinds, scrollback, font-style)
 * keep the same signature, so the preview isn't drawn again for them.
 */
export function getPreviewSignature(
  config: ConfigValues,
  appliedTheme: string | null = null,
  reducedMotion = false
): string {
  // The sample text names the theme.
  return JSON.stringify({ ...mapConfigToTerminalOptions(config, reducedMotion), appliedTheme });
}
