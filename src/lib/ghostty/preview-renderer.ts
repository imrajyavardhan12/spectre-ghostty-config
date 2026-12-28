import type { Ghostty } from "ghostty-web";
import type { PreviewOptions } from "./config-mapper";
import {
  getCellBackground,
  getCellForeground,
  getCursorColors,
  getShownBackground,
  type Paint,
} from "./preview-colors";
import { readScreen, type ScreenCell } from "./preview-screen";

/**
 * Draws the preview's terminal: Ghostty's engine decides what is in each cell, `preview-colors.ts` which colors that
 * means, and this puts it on a canvas.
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
  const left = cell.x * metrics.width;
  const top = cell.y * metrics.height;
  const width = cell.width * metrics.width;

  setPaint(context, paints.lines);
  if (cell.underline) context.fillRect(left, top + metrics.underlineTop, width, metrics.lineThickness);
  if (cell.text) {
    setPaint(context, paints.text);
    const shape = getShape(cell.text, metrics);
    if (shape) {
      const [x, y, shapeWidth, shapeHeight] = shape;
      context.fillRect(left + x, top + y, shapeWidth, shapeHeight);
    } else {
      context.font = getFont(cell);
      context.fillText(cell.text, left, top + metrics.baseline);
    }
    setPaint(context, paints.lines);
  }
  if (cell.strikethrough) context.fillRect(left, top + metrics.strikethroughTop, width, metrics.lineThickness);
}

function drawCursor(
  context: CanvasRenderingContext2D,
  cell: ScreenCell,
  metrics: CellMetrics,
  cursorStyle: PreviewOptions["cursorStyle"]
) {
  const left = cell.x * metrics.width;
  const top = cell.y * metrics.height;
  const width = cell.width * metrics.width;
  const { height } = metrics;
  switch (cursorStyle) {
    case "bar":
      // Half over the cell before it, so it sits between the two characters.
      context.fillRect(left - Math.ceil(CURSOR_THICKNESS / 2), top, CURSOR_THICKNESS, height);
      break;
    case "underline":
      context.fillRect(left, top + metrics.underlineTop, width, CURSOR_THICKNESS);
      break;
    case "block_hollow":
      context.fillRect(left, top, width, CURSOR_THICKNESS);
      context.fillRect(left, top + height - CURSOR_THICKNESS, width, CURSOR_THICKNESS);
      // The sides leave the corners out, which would show twice as strong with `cursor-opacity`.
      for (const x of [left, left + width - CURSOR_THICKNESS]) {
        context.fillRect(x, top + CURSOR_THICKNESS, CURSOR_THICKNESS, height - 2 * CURSOR_THICKNESS);
      }
      break;
    default:
      context.fillRect(left, top, width, height);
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
  context.font = getFont({ bold: false, italic: false });
  const metrics = measureCell(context, fontSize);

  // At least one cell, cut off if need be, so there is always a picture of the current config.
  const cols = Math.max(1, Math.floor(width / metrics.width));
  const rows = Math.max(1, Math.floor(height / metrics.height));

  const { colors, cursorStyle } = options;
  const { cells, cursor } = readScreen(ghostty, getText(cols, rows), cols, rows);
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
