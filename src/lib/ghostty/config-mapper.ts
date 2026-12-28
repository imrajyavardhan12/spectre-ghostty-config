import type { ConfigValues } from "@/lib/store/config-store";
import { resolvePreviewColors, type PreviewColors } from "@/lib/ghostty/preview-colors";
import { resolvePreviewFonts, type PreviewFonts } from "@/lib/ghostty/preview-faces";
import { resolveMetricModifiers, type MetricModifiers } from "@/lib/ghostty/preview-metrics";

const CURSOR_STYLES = ["block", "bar", "underline", "block_hollow"] as const;
type CursorStyle = (typeof CURSOR_STYLES)[number];

/** Unset, Ghostty's cursor blinks. Someone who asked for less motion gets that only by setting it. */
function mapCursorBlink(blink: unknown, reducedMotion: boolean): boolean {
  if (blink === undefined || blink === null || blink === "") return !reducedMotion;
  return blink !== false && blink !== "false";
}

// Ghostty keeps the size between 1 and 255 when it reloads a config (`Surface.zig`), but text under 4 can't be read,
// and a screen full of it takes the engine a long time and a lot of memory. Typing "16" passes through "1".
const MIN_FONT_SIZE = 4;
const MAX_FONT_SIZE = 255;

/** What the preview's terminal is drawn with. */
export interface PreviewOptions {
  /** In CSS pixels. */
  fontSize: number;
  fonts: PreviewFonts;
  cursorStyle: CursorStyle;
  cursorBlink: boolean;
  /** What the `adjust-*` settings change about the size of a cell and the lines in it. */
  metrics: MetricModifiers;
  colors: PreviewColors;
}

export function mapConfigToTerminalOptions(config: ConfigValues, reducedMotion = false): PreviewOptions {
  const size = parseFloat(String(config["font-size"]));
  const fontSize = Number.isNaN(size) ? 13 : Math.min(Math.max(size, MIN_FONT_SIZE), MAX_FONT_SIZE);
  const cursorStyle = CURSOR_STYLES.find((style) => style === config["cursor-style"]) ?? "block";
  const cursorBlink = mapCursorBlink(config["cursor-style-blink"], reducedMotion);

  return {
    fontSize,
    fonts: resolvePreviewFonts(config),
    cursorStyle,
    cursorBlink,
    metrics: resolveMetricModifiers(config),
    colors: resolvePreviewColors(config),
  };
}

/**
 * Everything the drawing depends on, as one string. Changes outside this set (keybinds, scrollback, font-thicken)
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
