import { getOptionById } from "@/data/ghostty-options";
import type { NumberOption } from "@/lib/schema/types";
import type { ConfigValues } from "@/lib/store/config-store";
import { getDefaultOn } from "@/lib/utils/config-options";
import { resolvePictureStyle, type PictureStyle } from "@/lib/ghostty/preview-background";
import { resolvePreviewColors, type PreviewColors } from "@/lib/ghostty/preview-colors";
import { resolvePreviewFonts, type PreviewFonts } from "@/lib/ghostty/preview-faces";
import { resolveMetricModifiers, type MetricModifiers } from "@/lib/ghostty/preview-metrics";
import {
  pointsToCssPixels,
  resolveWindowPadding,
  type PreviewPlatform,
  type WindowPadding,
} from "@/lib/ghostty/preview-window";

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
const FONT_SIZE_OPTION = getOptionById("font-size") as NumberOption;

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
  picture: PictureStyle | null;
  padding: WindowPadding;
}

export function mapConfigToTerminalOptions(
  config: ConfigValues,
  reducedMotion = false,
  platform: PreviewPlatform = "macos"
): PreviewOptions {
  const size = parseFloat(String(config["font-size"]));
  const points = Number.isNaN(size) ? Number(getDefaultOn(FONT_SIZE_OPTION, platform)) : Math.min(Math.max(size, MIN_FONT_SIZE), MAX_FONT_SIZE);
  const cursorStyle = CURSOR_STYLES.find((style) => style === config["cursor-style"]) ?? "block";
  const cursorBlink = mapCursorBlink(config["cursor-style-blink"], reducedMotion);

  return {
    fontSize: pointsToCssPixels(points, platform),
    fonts: resolvePreviewFonts(config, platform),
    cursorStyle,
    cursorBlink,
    metrics: resolveMetricModifiers(config),
    colors: resolvePreviewColors(config, platform),
    picture: resolvePictureStyle(config),
    padding: resolveWindowPadding(config, platform),
  };
}

/**
 * Everything the drawing depends on, as one string. Changes outside this set (keybinds, scrollback, font-thicken)
 * keep the same signature, so the preview isn't drawn again for them.
 */
export function getPreviewSignature(
  config: ConfigValues,
  appliedTheme: string | null = null,
  reducedMotion = false,
  platform: PreviewPlatform = "macos"
): string {
  // The sample text names the theme and the platform.
  return JSON.stringify({ ...mapConfigToTerminalOptions(config, reducedMotion, platform), appliedTheme, platform });
}
