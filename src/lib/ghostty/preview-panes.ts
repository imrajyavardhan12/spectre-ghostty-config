import type { ConfigValues } from "@/lib/store/config-store";
import { ghosttyColorToHex } from "@/lib/utils/ghostty-color";
import type { PreviewColors } from "./preview-colors";
import { isLight, type PreviewPlatform, type PreviewWindow } from "./preview-window";

/**
 * What Ghostty puts over a terminal, following `SurfaceView.swift` on macOS and `class/surface.zig` on Linux at the
 * commit in compatibility.json.
 */

const RESIZE_LABEL_POSITIONS = [
  "center", "top-left", "top-center", "top-right", "bottom-left", "bottom-center", "bottom-right",
] as const;
export type ResizeLabelPosition = (typeof RESIZE_LABEL_POSITIONS)[number];

/** The label with the terminal's size, which shows for a moment when that changes. */
export interface ResizeLabel {
  mode: "always" | "after-first";
  position: ResizeLabelPosition;
  durationMs: number;
}

export interface PaneOverlays {
  /** Goes over every split but the one in use. */
  dim: { color: string; opacity: number };
  hasScrollbar: boolean;
  scrollbarColor: string;
  /** The dots at the top that a split is dragged by. */
  hasDragHandle: boolean;
  /** Null when it never shows. */
  resizeLabel: ResizeLabel | null;
}

const DEFAULT_DIM_OPACITY = 0.7;
const DEFAULT_DURATION_MS = 750;
// What the label takes on Linux. GTK turns down anything shorter, and the label keeps its default.
const MIN_LINUX_DURATION_MS = 250;
// Timers take no more, and one that gets more goes off at once.
const MAX_DURATION_MS = 2 ** 31 - 1;

const NANOSECONDS: Record<string, number> = {
  ns: 1, us: 1e3, "µs": 1e3, ms: 1e6, s: 1e9, m: 60e9, h: 3600e9, d: 86400e9, w: 7 * 86400e9, y: 365 * 86400e9,
};
const DURATION_PART = /(\d+)(ns|us|µs|ms|s|m|h|d|w|y)\s*/g;

/** A duration such as `1m 30s` in whole milliseconds, or the default for text that isn't one. */
function readDuration(value: unknown): number {
  const text = typeof value === "string" ? value.trim() : "";
  const rest = text.replace(DURATION_PART, "");
  // Ghostty takes a zero without a unit at the end for the whole duration, whatever comes before it.
  if (/^0+$/.test(rest) && text.endsWith(rest)) return 0;
  if (text === "" || rest !== "") return DEFAULT_DURATION_MS;
  const nanoseconds = [...text.matchAll(DURATION_PART)].reduce(
    (sum, [, count, unit]) => sum + Number(count) * NANOSECONDS[unit],
    0
  );
  return Math.min(Math.floor(nanoseconds / 1e6), MAX_DURATION_MS);
}

function readResizeLabel(config: ConfigValues, platform: PreviewPlatform): ResizeLabel | null {
  const position = RESIZE_LABEL_POSITIONS.find((name) => name === config["resize-overlay-position"]) ?? "center";
  const setMs = readDuration(config["resize-overlay-duration"]);
  const durationMs = platform === "linux" && setMs < MIN_LINUX_DURATION_MS ? DEFAULT_DURATION_MS : setMs;
  if (config["resize-overlay"] === "never" || durationMs === 0) return null;
  // They look the same: for `always` too, both systems leave out the sizes a new terminal goes through.
  const mode = config["resize-overlay"] === "always" ? "always" : "after-first";
  return { mode, position, durationMs };
}

export function resolvePaneOverlays(
  config: ConfigValues,
  platform: PreviewPlatform,
  colors: PreviewColors,
  windowText: PreviewWindow["text"]
): PaneOverlays {
  const fill = config["unfocused-split-fill"];
  const kept = parseFloat(String(config["unfocused-split-opacity"]));
  return {
    dim: {
      color: (typeof fill === "string" ? ghosttyColorToHex(fill) : undefined) ?? colors.background,
      // The setting says how much of the split is left.
      opacity: 1 - (Number.isNaN(kept) ? DEFAULT_DIM_OPACITY : Math.min(Math.max(kept, 0.15), 1)),
    },
    hasScrollbar: config["scrollbar"] !== "never",
    // macOS goes by the color of the terminal, libadwaita by that of the window's text. Measured on macOS 27.
    scrollbarColor:
      platform === "linux"
        ? `color-mix(in srgb, ${windowText} 20%, transparent)`
        : isLight(colors.background) ? "rgb(0 0 0 / 50%)" : "rgb(255 255 255 / 55%)",
    // On Linux it only shows under the mouse, whatever the setting.
    hasDragHandle: platform === "macos" && config["drag-handle"] === "always",
    resizeLabel: readResizeLabel(config, platform),
  };
}
