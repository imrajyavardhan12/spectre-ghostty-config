import type { Ghostty } from "ghostty-web";
import type { PreviewOptions } from "./config-mapper";
import { readScreen, type Screen, type ScreenCell } from "./preview-screen";

/**
 * Draws the preview's terminal: Ghostty's engine decides what is in each cell, and this puts it on a canvas.
 * Sizes and shapes follow Ghostty's own renderer (`font/Metrics.zig` and `font/sprite/draw` at the commit in
 * compatibility.json). Every length here is in device pixels, as it is there.
 */

export interface CellMetrics {
  width: number;
  height: number;
  /** From the top of the cell, like the other positions. */
  baseline: number;
  underlineTop: number;
  strikethroughTop: number;
  /** Of underlines, strikethroughs and box lines. */
  lineThickness: number;
}

export interface PreviewDrawing {
  cols: number;
  rows: number;
  /** Draws everything again, with the cursor shown or not. */
  paint: (cursorShown: boolean) => void;
}

// A browser doesn't say where a font wants its lines, so these are JetBrains Mono's, as parts of the font size.
const LINE_THICKNESS = 0.05;
const UNDERLINE_BELOW_BASELINE = 0.155;
const STRIKETHROUGH_ABOVE_BASELINE = 0.32;

// Ghostty's default `faint-opacity`.
const FAINT_OPACITY = 0.5;
const CURSOR_THICKNESS = 1;

const PRINTABLE_ASCII = Array.from({ length: 95 }, (_, index) => String.fromCharCode(32 + index));

/**
 * The size of a cell for the context's current font. A canvas doesn't tell a font's line gap, which Ghostty adds to
 * the height. JetBrains Mono has none, like most fonts made for terminals.
 */
export function measureCell(context: CanvasRenderingContext2D, fontSize: number): CellMetrics {
  // The widest character counts, so a font that isn't monospaced still fits.
  const faceWidth = Math.max(...PRINTABLE_ASCII.map((character) => context.measureText(character).width));
  const { fontBoundingBoxAscent: ascent, fontBoundingBoxDescent: descent } = context.measureText("M");
  const width = Math.max(1, Math.round(faceWidth));
  const height = Math.max(1, Math.round(ascent + descent));
  // Rounding the height moves the text by half of what it added, so it stays centered.
  const baseline = height - Math.round(descent - (height - (ascent + descent)) / 2);
  return {
    width,
    height,
    baseline,
    underlineTop: Math.round(baseline + UNDERLINE_BELOW_BASELINE * fontSize),
    strikethroughTop: Math.round(baseline - STRIKETHROUGH_ABOVE_BASELINE * fontSize),
    lineThickness: Math.max(1, Math.ceil(LINE_THICKNESS * fontSize)),
  };
}

/**
 * The characters of the sample that Ghostty draws as shapes instead of taking them from the font, so that they
 * meet the next cell: x, y, width and height inside the cell.
 */
function getShape(text: string, { width, height, lineThickness }: CellMetrics): [number, number, number, number] | null {
  const halfWidth = Math.round(width / 2);
  const halfHeight = Math.round(height / 2);
  switch (text) {
    case "█":
      return [0, 0, width, height];
    case "▀":
      return [0, 0, width, halfHeight];
    case "▄":
      return [0, height - halfHeight, width, halfHeight];
    case "▌":
      return [0, 0, halfWidth, height];
    case "▐":
      return [width - halfWidth, 0, halfWidth, height];
    case "─":
      return [0, Math.floor((height - lineThickness) / 2), width, lineThickness];
    default:
      return null;
  }
}

function drawCell(
  context: CanvasRenderingContext2D,
  cell: ScreenCell,
  metrics: CellMetrics,
  getFont: (cell: ScreenCell) => string
) {
  const left = cell.x * metrics.width;
  const top = cell.y * metrics.height;
  const width = cell.width * metrics.width;

  context.globalAlpha = cell.faint ? FAINT_OPACITY : 1;
  context.fillStyle = cell.foreground;
  if (cell.underline) context.fillRect(left, top + metrics.underlineTop, width, metrics.lineThickness);
  if (cell.text) {
    const shape = getShape(cell.text, metrics);
    if (shape) {
      const [x, y, shapeWidth, shapeHeight] = shape;
      context.fillRect(left + x, top + y, shapeWidth, shapeHeight);
    } else {
      context.font = getFont(cell);
      context.fillText(cell.text, left, top + metrics.baseline);
    }
  }
  if (cell.strikethrough) context.fillRect(left, top + metrics.strikethroughTop, width, metrics.lineThickness);
  context.globalAlpha = 1;
}

function drawCursor(
  context: CanvasRenderingContext2D,
  { x, y }: NonNullable<Screen["cursor"]>,
  metrics: CellMetrics,
  { cursorStyle, theme }: PreviewOptions
) {
  const left = x * metrics.width;
  const top = y * metrics.height;
  context.fillStyle = theme.cursor;
  switch (cursorStyle) {
    case "bar":
      // Half over the cell before it, so it sits between the two characters.
      context.fillRect(left - Math.ceil(CURSOR_THICKNESS / 2), top, CURSOR_THICKNESS, metrics.height);
      break;
    case "underline":
      context.fillRect(left, top + metrics.underlineTop, metrics.width, CURSOR_THICKNESS);
      break;
    default:
      context.fillRect(left, top, metrics.width, metrics.height);
  }
}

/**
 * Draws on `canvas`, filling a box of this size in CSS pixels. `getText` gets the size of the screen that fits.
 * Returns null when the box has no size, as while the pane is opening.
 */
export function drawPreview(
  canvas: HTMLCanvasElement,
  ghostty: Ghostty,
  options: PreviewOptions,
  box: { width: number; height: number },
  getText: (cols: number, rows: number) => string
): PreviewDrawing | null {
  if (box.width <= 0 || box.height <= 0) return null;
  const scale = window.devicePixelRatio || 1;
  const width = Math.round(box.width * scale);
  const height = Math.round(box.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser can't draw on a canvas.");

  const fontSize = options.fontSize * scale;
  const getFont = ({ bold, italic }: Pick<ScreenCell, "bold" | "italic">) =>
    `${italic ? "italic " : ""}${bold ? "bold " : ""}${fontSize}px ${options.fontFamily}`;
  context.font = getFont({ bold: false, italic: false });
  const metrics = measureCell(context, fontSize);

  // At least one cell, cut off if need be, so there is always a picture of the current config.
  const cols = Math.max(1, Math.floor(width / metrics.width));
  const rows = Math.max(1, Math.floor(height / metrics.height));

  const screen = readScreen(ghostty, getText(cols, rows), cols, rows, options.theme);

  // Setting the size clears the canvas and resets the context.
  canvas.width = width;
  canvas.height = height;
  canvas.style.width = `${width / scale}px`;
  canvas.style.height = `${height / scale}px`;

  const paint = (cursorShown: boolean) => {
    context.fillStyle = options.theme.background;
    context.fillRect(0, 0, width, height);
    // Every background first: a glyph can reach into the cell beside it.
    for (const cell of screen.cells) {
      if (cell.background === options.theme.background) continue;
      context.fillStyle = cell.background;
      context.fillRect(cell.x * metrics.width, cell.y * metrics.height, cell.width * metrics.width, metrics.height);
    }
    for (const cell of screen.cells) drawCell(context, cell, metrics, getFont);
    if (cursorShown && screen.cursor) drawCursor(context, screen.cursor, metrics, options);
  };
  paint(true);

  return { cols, rows, paint };
}
