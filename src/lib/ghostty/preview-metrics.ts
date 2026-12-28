import type { ConfigValues } from "@/lib/store/config-store";
import { parseZigDecimalInteger, readZigFloat } from "@/lib/utils/zig-numbers";

/**
 * How big the preview's cells are, and where lines and the cursor go in them, the way Ghostty works it out
 * (`font/Metrics.zig` at the commit in compatibility.json). Every length is in device pixels, as it is there.
 */
export interface CellMetrics {
  width: number;
  height: number;
  /** From the bottom of the cell up to the line the text stands on. */
  baseline: number;
  /** From the left of the cell to where its character starts. */
  textLeft: number;
  /** Positions of lines are from the top of the cell to the top of the line. */
  underlinePosition: number;
  underlineThickness: number;
  strikethroughPosition: number;
  strikethroughThickness: number;
  overlinePosition: number;
  overlineThickness: number;
  boxThickness: number;
  cursorThickness: number;
  cursorHeight: number;
}

/** Added to the original length, or multiplied with it. */
export type MetricModifier = { add: number } | { multiply: number };

// In the order Ghostty applies them, which matters to a percentage: `cell-height` moves the baseline and the lines
// along, so one of a position changed after it is a percentage of the moved one. Ghostty goes by the order of a hash
// map. It is this one whenever just two are set, and for nearly every larger combination.
const ADJUSTED_METRICS = {
  "adjust-cell-width": "width",
  "adjust-font-baseline": "baseline",
  "adjust-overline-position": "overlinePosition",
  "adjust-cell-height": "height",
  "adjust-underline-position": "underlinePosition",
  "adjust-underline-thickness": "underlineThickness",
  "adjust-strikethrough-position": "strikethroughPosition",
  "adjust-strikethrough-thickness": "strikethroughThickness",
  "adjust-overline-thickness": "overlineThickness",
  "adjust-cursor-thickness": "cursorThickness",
  "adjust-cursor-height": "cursorHeight",
  "adjust-box-thickness": "boxThickness",
} as const satisfies Record<string, keyof CellMetrics>;
type AdjustedMetric = (typeof ADJUSTED_METRICS)[keyof typeof ADJUSTED_METRICS];
export type MetricModifiers = Partial<Record<AdjustedMetric, MetricModifier>>;

const I32_MAX = 2 ** 31 - 1;
const U32_MAX = 2 ** 32 - 1;

/** `Modifier.parse`: "2" adds two pixels, "20%" makes it a fifth longer. Null for text Ghostty rejects. */
export function parseMetricModifier(text: unknown): MetricModifier | null {
  if (typeof text !== "string") return null;
  if (text.endsWith("%")) {
    const percent = readZigFloat(text.slice(0, -1));
    // Infinite and hexadecimal numbers are left out. Ghostty reads them, but nobody writes them here.
    return percent?.kind === "decimal" ? { multiply: Math.max(0, 1 + Number(percent.text) / 100) } : null;
  }
  const pixels = Number(parseZigDecimalInteger(text) ?? NaN);
  return pixels >= -I32_MAX - 1 && pixels <= I32_MAX ? { add: pixels } : null;
}

/** The `adjust-*` settings of a config, without those that are unset or that Ghostty rejects. */
export function resolveMetricModifiers(config: ConfigValues): MetricModifiers {
  const modifiers: MetricModifiers = {};
  for (const [id, metric] of Object.entries(ADJUSTED_METRICS)) {
    const modifier = parseMetricModifier(config[id]);
    if (modifier) modifiers[metric] = modifier;
  }
  return modifiers;
}

function modify(length: number, modifier: MetricModifier): number {
  return "add" in modifier ? length + modifier.add : Math.round(length * modifier.multiply);
}

/** Ghostty keeps lengths in whole numbers of 32 bits. Only an overline may start above its cell. */
function clamp(metric: keyof CellMetrics, length: number): number {
  switch (metric) {
    case "overlinePosition":
      return Math.min(Math.max(length, -I32_MAX - 1), I32_MAX);
    case "baseline":
    case "underlinePosition":
    case "strikethroughPosition":
      return Math.min(Math.max(length, 0), U32_MAX);
    default:
      return Math.min(Math.max(length, 1), U32_MAX);
  }
}

/** A font's own lengths, not rounded. */
export interface FaceMetrics {
  width: number;
  ascent: number;
  descent: number;
  size: number;
}

// A browser doesn't say where a font wants its lines, so these are JetBrains Mono's, as parts of the font size.
const LINE_THICKNESS = 0.05;
const UNDERLINE_BELOW_BASELINE = 0.155;
const STRIKETHROUGH_ABOVE_BASELINE = 0.32;

export function getCellMetrics(face: FaceMetrics, modifiers: MetricModifiers = {}): CellMetrics {
  const faceHeight = face.ascent + face.descent;
  const width = Math.max(1, Math.round(face.width));
  const height = Math.max(1, Math.round(faceHeight));
  // Rounding the height moves the text by half of what it added, so it stays centered.
  const baseline = Math.round(face.descent - (height - faceHeight) / 2);
  const lineThickness = Math.max(1, Math.ceil(LINE_THICKNESS * face.size));

  const metrics: CellMetrics = {
    width,
    height,
    baseline,
    textLeft: 0,
    underlinePosition: Math.round(height - baseline + UNDERLINE_BELOW_BASELINE * face.size),
    underlineThickness: lineThickness,
    strikethroughPosition: Math.round(height - baseline - STRIKETHROUGH_ABOVE_BASELINE * face.size),
    strikethroughThickness: lineThickness,
    overlinePosition: 0,
    overlineThickness: lineThickness,
    boxThickness: lineThickness,
    cursorThickness: 1,
    cursorHeight: height,
  };

  for (const metric of Object.values(ADJUSTED_METRICS)) {
    const modifier = modifiers[metric];
    if (!modifier) continue;
    metrics[metric] = clamp(metric, modify(metrics[metric], modifier));
    if (metric !== "height") continue;

    // Half of what a row gains goes above the text and half below. An odd pixel goes to the side where rounding
    // left the text too close to the edge.
    const half = (metrics.height - height) / 2;
    const isTextHigh = baseline - face.descent - (height - faceHeight) / 2 > 0;
    const above = isTextHigh ? Math.ceil(half) : Math.floor(half);
    const below = isTextHigh ? Math.floor(half) : Math.ceil(half);
    metrics.baseline = clamp("baseline", metrics.baseline + below);
    for (const line of ["underlinePosition", "strikethroughPosition", "overlinePosition"] as const) {
      metrics[line] = clamp(line, metrics[line] + above);
    }
  }

  // Text stays in the middle of a wider cell. In a narrower one it starts at the left, but for part of a pixel.
  const spare = (metrics.width - face.width) / 2;
  metrics.textLeft = spare < 0 ? spare - Math.trunc(spare) : spare;
  return metrics;
}
