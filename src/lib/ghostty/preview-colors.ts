import type { ConfigValues } from "@/lib/store/config-store";
import { ghosttyColorToHex } from "@/lib/utils/ghostty-color";
import { normalizePaletteEntries, parsePaletteEntry } from "@/lib/utils/palette";
import type { ScreenCell } from "./preview-screen";

/**
 * Which color everything in the preview gets. The rules are the ones of Ghostty's renderer (`renderer/generic.zig`,
 * `terminal/style.zig`, `terminal/color.zig` and the text shader) at the commit in compatibility.json. Colors are
 * #rrggbb throughout.
 */

/** A color, or the one of the cell it is used on. */
type CellColor = string;
const CELL_COLORS = ["cell-foreground", "cell-background"];

export interface PreviewColors {
  background: string;
  foreground: string;
  backgroundOpacity: number;
  /** Whether cells with a background of their own fade too. */
  fadesCells: boolean;
  /** All 256 colors. */
  palette: string[];
  /** A color, "bright", or null to leave bold text as it is. */
  bold: string | null;
  faintOpacity: number;
  minimumContrast: number;
  cursor: CellColor;
  cursorText: CellColor;
  cursorOpacity: number;
  highlights: Record<NonNullable<ScreenCell["highlight"]>, { foreground: CellColor; background: CellColor }>;
}

export interface Paint {
  color: string;
  alpha: number;
}

/** What shows through a see-through window: the page behind the preview, `--background` in globals.css. */
export const PREVIEW_BACKDROP = "#141615";

const toHex = (channels: number[]) => `#${channels.map((value) => value.toString(16).padStart(2, "0")).join("")}`;
const toChannels = (hex: string) => [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));

/** `color` at `alpha` over another one. */
export function mixOver(color: string, under: string, alpha: number): string {
  const below = toChannels(under);
  return toHex(toChannels(color).map((value, index) => Math.round(value * alpha + below[index] * (1 - alpha))));
}

/** The window's background as it looks on the page: `background-opacity` lets some of the page through. */
export function getShownBackground({ background, backgroundOpacity }: PreviewColors): string {
  return mixOver(background, PREVIEW_BACKDROP, backgroundOpacity);
}

const toLinear = (value: number) => (value > 0.04045 ? ((value + 0.055) / 1.055) ** 2.4 : value / 12.92);
const toGamma = (value: number) => (value > 0.0031308 ? 1.055 * value ** (1 / 2.4) - 0.055 : 12.92 * value);

function getLuminance(color: string): number {
  const [red, green, blue] = toChannels(color).map((value) => toLinear(value / 255));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function compareLuminance(a: number, b: number): number {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** The WCAG contrast ratio of two colors, from 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  return compareLuminance(getLuminance(a), getLuminance(b));
}

/**
 * The color for the small text in the preview's title bar: the window's text color at `strength`, or as strong as
 * it takes to read it (WCAG AA, 4.5:1). Black or white stands in for a text color too close to the background.
 */
export function resolveTitleColor(background: string, foreground: string, strength: number): string {
  const choices = [mixOver(foreground, background, strength), foreground, "#ffffff", "#000000"];
  return choices.find((color) => contrastRatio(color, background) >= 4.5) ?? foreground;
}

/** Ghostty's own colors 0 to 15 (`Name.default`). */
export const DEFAULT_ANSI_COLORS = [
  "#1d1f21", "#cc6666", "#b5bd68", "#f0c674", "#81a2be", "#b294bb", "#8abeb7", "#c5c8c6",
  "#666666", "#d54e53", "#b9ca4a", "#e7c547", "#7aa6da", "#c397d8", "#70c0b1", "#eaeaea",
];

const CUBE_STEPS = [0, 1, 2, 3, 4, 5];

/** The colors every terminal starts with from 16 up: a 6×6×6 cube, then 24 grays. */
export const XTERM_COLORS = [
  ...CUBE_STEPS.flatMap((red) =>
    CUBE_STEPS.flatMap((green) =>
      CUBE_STEPS.map((blue) => toHex([red, green, blue].map((step) => (step === 0 ? 0 : step * 40 + 55))))
    )
  ),
  ...Array.from({ length: 24 }, (_, index) => toHex(Array(3).fill(index * 10 + 8))),
];

type Lab = number[];

function toLab(color: string): Lab {
  const [red, green, blue] = toChannels(color).map((value) => toLinear(value / 255));
  const [x, y, z] = [
    (red * 0.4124564 + green * 0.3575761 + blue * 0.1804375) / 0.95047,
    red * 0.2126729 + green * 0.7151522 + blue * 0.072175,
    (red * 0.0193339 + green * 0.119192 + blue * 0.9503041) / 1.08883,
  ].map((value) => (value > 0.008856 ? Math.cbrt(value) : 7.787 * value + 16 / 116));
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

function fromLab([lightness, a, b]: Lab): string {
  const middle = (lightness + 16) / 116;
  const [x, y, z] = [a / 500 + middle, middle, middle - b / 200].map((value) =>
    value ** 3 > 0.008856 ? value ** 3 : (value - 16 / 116) / 7.787
  );
  const [scaledX, scaledZ] = [x * 0.95047, z * 1.08883];
  const linear = [
    scaledX * 3.2404542 - y * 1.5371385 - scaledZ * 0.4985314,
    -scaledX * 0.969266 + y * 1.8760108 + scaledZ * 0.041556,
    scaledX * 0.0556434 - y * 0.2040259 + scaledZ * 1.0572252,
  ];
  return toHex(linear.map((value) => Math.floor(Math.min(Math.max(toGamma(value), 0), 1) * 255 + 0.5)));
}

const mixLab = (amount: number, from: Lab, to: Lab): Lab =>
  from.map((value, index) => value + amount * (to[index] - value));

/**
 * What `palette-generate` puts in place of the xterm colors (`generate256Color`): the same cube and grays, between
 * the window's colors and colors 1 to 6.
 */
export function generateExtendedColors(
  ansi: string[],
  background: string,
  foreground: string,
  harmonious: boolean
): string[] {
  let [darkest, lightest] = [toLab(background), toLab(foreground)];
  // In a light theme the cube would run from light to dark, unless that is asked for.
  if (lightest[0] < darkest[0] && !harmonious) [darkest, lightest] = [lightest, darkest];
  const corners = [darkest, ...ansi.slice(1, 7).map(toLab), lightest];

  const cube = CUBE_STEPS.flatMap((red) => {
    const edges = [0, 2, 4, 6].map((corner) => mixLab(red / 5, corners[corner], corners[corner + 1]));
    return CUBE_STEPS.flatMap((green) => {
      const [from, to] = [mixLab(green / 5, edges[0], edges[1]), mixLab(green / 5, edges[2], edges[3])];
      return CUBE_STEPS.map((blue) => fromLab(mixLab(blue / 5, from, to)));
    });
  });
  const grays = Array.from({ length: 24 }, (_, index) => fromLab(mixLab((index + 1) / 25, darkest, lightest)));
  return [...cube, ...grays];
}

/** The colors a config sets by number. Ghostty skips the entries it can't read. */
function readPalette(value: unknown): Map<number, string> {
  const colors = new Map<number, string>();
  for (const entry of normalizePaletteEntries(Array.isArray(value) ? value : [])) {
    const parsed = parsePaletteEntry(entry);
    const color = parsed && ghosttyColorToHex(parsed.color);
    if (color) colors.set(parsed.index, color);
  }
  return colors;
}

const isOn = (value: unknown) => value === true || value === "true";

function readNumber(value: unknown, fallback: number, min: number, max: number): number {
  const number = parseFloat(String(value));
  return Number.isNaN(number) ? fallback : Math.min(Math.max(number, min), max);
}

/** Every color the preview draws with: the config's, then Ghostty's defaults, also for a value Ghostty can't read. */
export function resolvePreviewColors(config: ConfigValues): PreviewColors {
  const readColor = (value: unknown) => (typeof value === "string" ? ghosttyColorToHex(value) : undefined);
  const readCellColor = (value: unknown): CellColor | undefined => {
    const name = typeof value === "string" ? value.trim() : "";
    return CELL_COLORS.includes(name) ? name : readColor(value);
  };

  const background = readColor(config["background"]) ?? "#282c34";
  const foreground = readColor(config["foreground"]) ?? "#ffffff";

  const set = readPalette(config["palette"]);
  const ansi = DEFAULT_ANSI_COLORS.map((color, index) => set.get(index) ?? color);
  const harmonious = isOn(config["palette-harmonious"]);
  // Without a color of its own to start from, Ghostty keeps the usual ones.
  const extended =
    isOn(config["palette-generate"]) && set.size > 0
      ? generateExtendedColors(ansi, background, foreground, harmonious)
      : XTERM_COLORS;

  const boldValue = config["bold-color"];
  const bold = typeof boldValue === "string" && boldValue.trim() === "bright" ? "bright" : readColor(boldValue);

  return {
    background,
    foreground,
    backgroundOpacity: readNumber(config["background-opacity"], 1, 0, 1),
    fadesCells: isOn(config["background-opacity-cells"]),
    palette: [...ansi, ...extended.map((color, index) => set.get(index + 16) ?? color)],
    bold: bold ?? null,
    faintOpacity: readNumber(config["faint-opacity"], 0.5, 0, 1),
    minimumContrast: readNumber(config["minimum-contrast"], 1, 1, 21),
    // Unset, the cursor and the selection are the window's colors the other way around.
    cursor: readCellColor(config["cursor-color"]) ?? foreground,
    cursorText: readCellColor(config["cursor-text"]) ?? background,
    cursorOpacity: readNumber(config["cursor-opacity"], 1, 0, 1),
    highlights: {
      selection: {
        foreground: readCellColor(config["selection-foreground"]) ?? background,
        background: readCellColor(config["selection-background"]) ?? foreground,
      },
      search: {
        foreground: readCellColor(config["search-foreground"]) ?? "#000000",
        background: readCellColor(config["search-background"]) ?? "#ffe082",
      },
      "search-selected": {
        foreground: readCellColor(config["search-selected-foreground"]) ?? "#000000",
        background: readCellColor(config["search-selected-background"]) ?? "#f2a57e",
      },
    },
  };
}

type StyledCell = Pick<ScreenCell, "text" | "foreground" | "background" | "bold" | "faint" | "inverse" | "highlight">;

/** The cell's own colors, before anything is swapped or highlighted. The background is null when it has none. */
function getStyleColors({ foreground, background, bold }: StyledCell, colors: PreviewColors) {
  const ownBackground = background === null ? null : colors.palette[background];
  if (foreground === null) {
    const boldColor = bold && colors.bold !== "bright" ? colors.bold : null;
    return { foreground: boldColor ?? colors.foreground, background: ownBackground };
  }
  // Any `bold-color` makes the first eight colors bright.
  const index = bold && colors.bold !== null && foreground < 8 ? foreground + 8 : foreground;
  return { foreground: colors.palette[index], background: ownBackground };
}

function pickCellColor(color: CellColor, cell: StyledCell, colors: PreviewColors): string {
  if (!CELL_COLORS.includes(color)) return color;
  const own = getStyleColors(cell, colors);
  return (color === "cell-foreground") !== cell.inverse ? own.foreground : own.background ?? colors.background;
}

/** What to fill the cell with, or null to leave the window's background. */
export function getCellBackground(cell: StyledCell, colors: PreviewColors): Paint | null {
  if (cell.highlight) {
    return { color: pickCellColor(colors.highlights[cell.highlight].background, cell, colors), alpha: 1 };
  }
  const own = getStyleColors(cell, colors);
  if (cell.inverse) return { color: own.foreground, alpha: 1 };
  if (own.background === null) return null;
  return { color: own.background, alpha: colors.fadesCells ? colors.backgroundOpacity : 1 };
}

/**
 * Black or white in place of a color with less than `minimum-contrast` to its cell. Ghostty compares what is left of
 * both after fading, and draws the replacement at full strength.
 */
function keepContrast(paint: Paint, cell: StyledCell, colors: PreviewColors): Paint {
  if (colors.minimumContrast <= 1) return paint;
  const fill = getCellBackground(cell, colors) ?? { color: colors.background, alpha: 0 };
  const under =
    getLuminance(fill.color) * fill.alpha +
    getLuminance(colors.background) * colors.backgroundOpacity * (1 - fill.alpha);
  if (compareLuminance(getLuminance(paint.color) * paint.alpha, under) >= colors.minimumContrast) return paint;
  return { color: compareLuminance(1, under) > compareLuminance(0, under) ? "#ffffff" : "#000000", alpha: 1 };
}

// Box lines, blocks, Powerline and legacy computing symbols: pictures, not text, so they keep their color.
const GRAPHICS = /^[\u2500-\u259f\ue0b0-\ue0d7\u{1fb00}-\u{1fbff}\u{1cc00}-\u{1cebf}]/u;

/** The colors of what is in a cell: its text, and the lines under and through it. */
export interface CellPaints {
  text: Paint;
  lines: Paint;
}

export function getCellForeground(cell: StyledCell, colors: PreviewColors): CellPaints {
  const own = getStyleColors(cell, colors);
  const color = cell.highlight
    ? pickCellColor(colors.highlights[cell.highlight].foreground, cell, colors)
    : cell.inverse
      ? own.background ?? colors.background
      : own.foreground;
  const paint = { color, alpha: cell.faint ? colors.faintOpacity : 1 };
  const lines = keepContrast(paint, cell, colors);
  return { text: GRAPHICS.test(cell.text) ? paint : lines, lines };
}

/** The cursor on this cell, and the text under it when the cursor is a block. */
export function getCursorColors(cell: StyledCell, colors: PreviewColors): { cursor: Paint; text: Paint } {
  const cursor = { color: pickCellColor(colors.cursor, cell, colors), alpha: colors.cursorOpacity };
  return {
    cursor: keepContrast(cursor, cell, colors),
    text: { color: pickCellColor(colors.cursorText, cell, colors), alpha: 1 },
  };
}
