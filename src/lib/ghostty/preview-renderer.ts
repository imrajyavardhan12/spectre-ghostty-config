import type { Ghostty } from "ghostty-web";
import type { PreviewOptions } from "./config-mapper";
import {
  getCellBackground,
  getCellForeground,
  getCursorColors,
  getShownBackground,
  type Paint,
} from "./preview-colors";
import { getCellMetrics, type CellMetrics, type FaceMetrics } from "./preview-metrics";
import { readScreen, type ScreenCell } from "./preview-screen";

/**
 * Draws the preview's terminal: Ghostty's engine decides what is in each cell, `preview-colors.ts` which colors that
 * means, and this puts it on a canvas.
 * Shapes follow Ghostty's own renderer (`font/sprite` at the commit in compatibility.json), and `preview-metrics.ts`
 * says how big they are. Every length here is in device pixels, as it is there.
 */

export interface PreviewDrawing {
  cols: number;
  rows: number;
  /** Draws everything again, with the cursor shown or not. */
  paint: (cursorShown: boolean) => void;
}

// The sample stays within this. A tiny cell, such as with `adjust-cell-width = -100%`, leaves room for millions of
// them, which would only be empty and take the engine long and a lot of memory.
const MAX_SAMPLE_COLS = 200;
const MAX_SAMPLE_ROWS = 100;

const PRINTABLE_ASCII = Array.from({ length: 95 }, (_, index) => String.fromCharCode(32 + index));

// Browsers round a font's height to whole pixels, which would make a row a pixel too tall at some sizes.
const MEASURED_SIZE = 1000;

/**
 * A font's lengths at this size, not rounded. A canvas doesn't tell a font's line gap, which Ghostty adds to the
 * height. JetBrains Mono has none, like most fonts made for terminals.
 */
export function measureFace(context: CanvasRenderingContext2D, fontFamily: string, size: number): FaceMetrics {
  context.font = `${MEASURED_SIZE}px ${fontFamily}`;
  const scale = size / MEASURED_SIZE;
  const { fontBoundingBoxAscent, fontBoundingBoxDescent } = context.measureText("M");
  // The widest character counts, so a font that isn't monospaced still fits.
  const width = Math.max(...PRINTABLE_ASCII.map((character) => context.measureText(character).width));
  return { width: width * scale, ascent: fontBoundingBoxAscent * scale, descent: fontBoundingBoxDescent * scale, size };
}

/** x, y, width and height, from the top left of a cell. */
type Rect = [x: number, y: number, width: number, height: number];

/**
 * The characters of the sample that Ghostty draws as shapes instead of taking them from the font, so that they
 * meet the next cell.
 */
function getShape(text: string, { width, height, boxThickness }: CellMetrics): Rect | null {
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
      return [0, Math.floor(Math.max(0, height - boxThickness) / 2), width, boxThickness];
    default:
      return null;
  }
}

/** How far a shape may reach out of its cell. Ghostty cuts it off there. */
function getOverhang(length: number): number {
  return Math.floor(length / 4);
}

/** Fills part of a cell, or of a cursor, whose top left is at `left` and `top`. */
function fillShape(
  context: CanvasRenderingContext2D,
  cell: { left: number; top: number; width: number; height: number },
  [x, y, width, height]: Rect
) {
  const startX = Math.max(x, -getOverhang(cell.width));
  const startY = Math.max(y, -getOverhang(cell.height));
  const endX = Math.min(x + width, cell.width + getOverhang(cell.width));
  const endY = Math.min(y + height, cell.height + getOverhang(cell.height));
  if (endX > startX && endY > startY) {
    context.fillRect(cell.left + startX, cell.top + startY, endX - startX, endY - startY);
  }
}

/** The top of an underline, or of an underline cursor: never so low that it would be cut off. */
function getUnderlineTop({ height, underlinePosition, underlineThickness }: CellMetrics): number {
  return Math.min(underlinePosition, Math.max(0, height + getOverhang(height) - underlineThickness));
}

function getBox(cell: ScreenCell, metrics: CellMetrics) {
  return {
    left: cell.x * metrics.width,
    top: cell.y * metrics.height,
    width: cell.width * metrics.width,
    height: metrics.height,
  };
}

function setPaint(context: CanvasRenderingContext2D, { color, alpha }: Paint) {
  context.fillStyle = color;
  context.globalAlpha = alpha;
}

function drawCell(
  context: CanvasRenderingContext2D,
  cell: ScreenCell,
  metrics: CellMetrics,
  paints: { text: Paint; lines: Paint },
  getFont: (cell: ScreenCell) => string
) {
  const box = getBox(cell, metrics);
  const { left, top, width } = box;

  setPaint(context, paints.lines);
  if (cell.underline) fillShape(context, box, [0, getUnderlineTop(metrics), width, metrics.underlineThickness]);
  if (cell.overline) {
    const overlineTop = Math.max(metrics.overlinePosition, -getOverhang(metrics.height));
    fillShape(context, box, [0, overlineTop, width, metrics.overlineThickness]);
  }
  if (cell.text) {
    setPaint(context, paints.text);
    const shape = getShape(cell.text, metrics);
    if (shape) {
      fillShape(context, box, shape);
    } else {
      context.font = getFont(cell);
      context.fillText(cell.text, left + metrics.textLeft, top + metrics.height - metrics.baseline);
    }
    setPaint(context, paints.lines);
  }
  if (cell.strikethrough) {
    fillShape(context, box, [0, metrics.strikethroughPosition, width, metrics.strikethroughThickness]);
  }
}

function drawCursor(
  context: CanvasRenderingContext2D,
  cell: ScreenCell,
  metrics: CellMetrics,
  cursorStyle: PreviewOptions["cursorStyle"]
) {
  const { cursorThickness: thickness, cursorHeight: height } = metrics;
  const cellBox = getBox(cell, metrics);
  const { width } = cellBox;
  // `adjust-cursor-height` leaves an underline alone. The others stay in the middle of the cell.
  const spare = metrics.height - height;
  const box = { ...cellBox, height, top: cellBox.top + spare - Math.trunc(spare / 2) };
  switch (cursorStyle) {
    case "bar":
      // Half over the cell before it, so it sits between the two characters.
      fillShape(context, box, [-Math.ceil(thickness / 2), 0, thickness, height]);
      break;
    case "underline":
      fillShape(context, cellBox, [0, getUnderlineTop(metrics), width, thickness]);
      break;
    case "block_hollow":
      if (2 * thickness >= Math.min(width, height)) {
        fillShape(context, box, [0, 0, width, height]);
        break;
      }
      fillShape(context, box, [0, 0, width, thickness]);
      fillShape(context, box, [0, height - thickness, width, thickness]);
      // The sides leave the corners out, which would show twice as strong with `cursor-opacity`.
      for (const x of [0, width - thickness]) {
        fillShape(context, box, [x, thickness, thickness, height - 2 * thickness]);
      }
      break;
    default:
      fillShape(context, box, [0, 0, width, height]);
  }
}

/** Stands in for the cell under the cursor when nothing is written there. */
const EMPTY_CELL: Omit<ScreenCell, "x" | "y"> = {
  width: 1,
  text: "",
  foreground: null,
  background: null,
  bold: false,
  italic: false,
  faint: false,
  underline: false,
  strikethrough: false,
  overline: false,
  inverse: false,
  highlight: null,
};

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
  const metrics = getCellMetrics(measureFace(context, options.fontFamily, fontSize), options.metrics);

  // At least one cell, cut off if need be, so there is always a picture of the current config.
  const cols = Math.max(1, Math.floor(width / metrics.width));
  const rows = Math.max(1, Math.floor(height / metrics.height));

  const { colors, cursorStyle } = options;
  const sampleCols = Math.min(cols, MAX_SAMPLE_COLS);
  const sampleRows = Math.min(rows, MAX_SAMPLE_ROWS);
  const { cells, cursor } = readScreen(ghostty, getText(sampleCols, sampleRows), sampleCols, sampleRows);
  const cursorCell =
    cursor && (cells.find(({ x, y }) => x === cursor.x && y === cursor.y) ?? { ...EMPTY_CELL, ...cursor });

  // Setting the size clears the canvas and resets the context.
  canvas.width = width;
  canvas.height = height;
  canvas.style.width = `${width / scale}px`;
  canvas.style.height = `${height / scale}px`;

  const paint = (cursorShown: boolean) => {
    setPaint(context, { color: getShownBackground(colors), alpha: 1 });
    context.fillRect(0, 0, width, height);
    // Every background first: a glyph can reach into the cell beside it.
    for (const cell of cells) {
      const fill = getCellBackground(cell, colors);
      if (!fill) continue;
      setPaint(context, fill);
      context.fillRect(cell.x * metrics.width, cell.y * metrics.height, cell.width * metrics.width, metrics.height);
    }

    const shownCursor = cursorShown && cursorCell ? { cell: cursorCell, ...getCursorColors(cursorCell, colors) } : null;
    const putCursor = () => {
      if (!shownCursor) return;
      setPaint(context, shownCursor.cursor);
      drawCursor(context, shownCursor.cell, metrics, cursorStyle);
    };
    // A block goes behind the text, which takes a color of its own there. The others go in front.
    const isBlock = cursorStyle === "block";
    if (isBlock) putCursor();
    for (const cell of cells) {
      const paints =
        isBlock && cell === shownCursor?.cell
          ? { text: shownCursor.text, lines: shownCursor.text }
          : getCellForeground(cell, colors);
      drawCell(context, cell, metrics, paints, getFont);
    }
    if (!isBlock) putCursor();
  };
  paint(true);

  return { cols, rows, paint };
}
