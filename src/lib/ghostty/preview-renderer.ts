import type { Ghostty } from "ghostty-web";
import type { PreviewOptions } from "./config-mapper";
import { drawBackground } from "./preview-background";
import {
  getCellBackground,
  getCellForeground,
  getCursorColors,
  type Paint,
  type PreviewColors,
} from "./preview-colors";
import { createFaceFinder, type PreviewFace } from "./preview-faces";
import { getCellMetrics, type CellMetrics } from "./preview-metrics";
import { getCssFont, ignoresFontFeatures, withCanvasProbe } from "./preview-probe";
import { splitIntoRuns, type Run } from "./preview-runs";
import { readScreen, type ScreenCell } from "./preview-screen";
import { fitCells, type Padding } from "./preview-window";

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

/** Gets the size of the screen to fill with text, and whether that is all that fits in the window. */
export type GetText = (cols: number, rows: number, fillsWindow: boolean) => string;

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

interface Layout {
  width: number;
  height: number;
  fontSize: number;
  /** Around the cells. What is left over goes on from there to the edges. */
  padding: Padding;
  cols: number;
  rows: number;
  metrics: CellMetrics;
  cells: ScreenCell[];
  cursorCell: ScreenCell | null;
  runs: LaidOutRun[];
}

interface LaidOutRun extends Run {
  /** What to add between its characters so that each starts at its cell, or null to draw them one by one. */
  letterSpacing: number | null;
  /** The cell with the glyph of a ligature, where that matters. */
  ligatureCell: ScreenCell | null;
}

/** Everything that stays the same while the cursor blinks. */
function layOut(
  ghostty: Ghostty,
  { fonts, colors, metrics: modifiers, padding: { sides, balance } }: PreviewOptions,
  { width, height, scale, fontSize }: { width: number; height: number; scale: number; fontSize: number },
  getText: GetText
): Layout {
  return withCanvasProbe(fonts.features, (probe) => {
    const faces = createFaceFinder(fonts, probe);
    const { main } = faces;
    const metrics = getCellMetrics(
      { width: main.width * fontSize, ascent: main.ascent * fontSize, descent: main.descent * fontSize, size: fontSize },
      modifiers
    );

    // At least one cell, cut off if need be, so there is always a picture of the current config.
    const explicit = {
      top: Math.floor(sides.top * scale),
      right: Math.floor(sides.right * scale),
      bottom: Math.floor(sides.bottom * scale),
      left: Math.floor(sides.left * scale),
    };
    const { cols, rows, padding } = fitCells({ width, height }, metrics, explicit, balance);

    const sampleCols = Math.min(cols, MAX_SAMPLE_COLS);
    const sampleRows = Math.min(rows, MAX_SAMPLE_ROWS);
    const text = getText(sampleCols, sampleRows, sampleCols === cols && sampleRows === rows);
    const { cells, cursor } = readScreen(ghostty, text, sampleCols, sampleRows);
    const cursorCell =
      cursor && (cells.find(({ x, y }) => x === cursor.x && y === cursor.y) ?? { ...EMPTY_CELL, ...cursor });

    const monospaced = new Map<PreviewFace, boolean>();
    const isMonospaced = (face: PreviewFace) => {
      if (!monospaced.has(face)) monospaced.set(face, probe.measure(face.family, face.style).isMonospaced);
      return monospaced.get(face)!;
    };
    const getSpacing = ({ face, cells: joined }: Run) => {
      const own = probe.getWidth(face, face.scale * fontSize, joined.map(({ text }) => text).join(""));
      return metrics.width - own / joined.length;
    };
    const { calt, liga } = fonts.ligatures;
    const ignoresFeatures = !(calt && liga) && ignoresFontFeatures();
    // Then the ones that are off are left out by drawing each character by itself. Letter spacing tells which feature
    // made a ligature: Firefox leaves out those of `liga` in text that has any.
    const isTurnedOff = (face: PreviewFace, characters: string[]) =>
      ignoresFeatures && !(probe.keepsLigatures(face, characters) ? calt : liga);
    const layOutRun = (run: Run): LaidOutRun[] => {
      const oneByOne = { ...run, letterSpacing: null, ligatureCell: null };
      if (run.cells.length < 2) return [oneByOne];
      // In a font that isn't monospaced, the characters of a run would leave their cells.
      if (run.cells.some((cell) => cell.width !== 1) || !isMonospaced(run.face)) return [oneByOne];

      const characters = run.cells.map(({ text }) => text);
      const isAtCursor = cursorCell !== null && run.cells.includes(cursorCell);
      if (!isAtCursor && probe.canSpace(run.face, characters)) {
        return [isTurnedOff(run.face, characters) ? oneByOne : { ...oneByOne, letterSpacing: getSpacing(run) }];
      }

      let start = 0;
      return probe.splitLigatures(run.face, characters).map((group): LaidOutRun => {
        const part = { ...oneByOne, cells: run.cells.slice(start, start + group.length) };
        start += group.length;
        if (group.length === 1 || isTurnedOff(run.face, group)) return part;
        return {
          ...part,
          // One that spacing would break is drawn as it is.
          letterSpacing: probe.canSpace(run.face, group) ? getSpacing(part) : 0,
          ligatureCell: part.cells[probe.findLigatureGlyph(run.face, group)],
        };
      });
    };

    const runs = splitIntoRuns(
      cells.map((cell) => ({
        cell,
        face: faces.find(cell),
        paints: getCellForeground(cell, colors),
        isShape: getShape(cell.text, metrics) !== null,
      })),
      fonts.breaksAtCursor ? cursor : null
    ).flatMap(layOutRun);
    return { width, height, fontSize, padding, cols, rows, metrics, cells, cursorCell, runs };
  });
}

/** Whether every cell of a row has a background of its own, which `window-padding-color = extend` asks for. */
function isRowFilled(row: number, { cells, cols }: Layout, colors: PreviewColors): boolean {
  let filled = 0;
  for (const { y, width, background } of cells) {
    if (y === row && background !== null && colors.palette[background] !== colors.background) filled += width;
  }
  return filled === cols;
}

/** How far the background of a cell goes on into the padding on each side, by whether it is at that edge. */
function createPaddingFiller(layout: Layout, { colors, padding: { color } }: PreviewOptions) {
  const { width, height, padding, cols, rows, metrics } = layout;
  const right = width - padding.left - cols * metrics.width;
  const bottom = height - padding.top - rows * metrics.height;
  const fills = (row: number) => color === "extend-always" || (color === "extend" && isRowFilled(row, layout, colors));
  const [fillsTop, fillsBottom] = [fills(0), fills(rows - 1)];
  return (cell: ScreenCell): Padding => ({
    top: cell.y === 0 && fillsTop ? padding.top : 0,
    right: cell.x + cell.width === cols && color !== "background" ? Math.max(0, right) : 0,
    bottom: cell.y === rows - 1 && fillsBottom ? Math.max(0, bottom) : 0,
    left: cell.x === 0 && color !== "background" ? padding.left : 0,
  });
}

function createPainter(
  canvas: HTMLCanvasElement,
  context: CanvasRenderingContext2D,
  options: PreviewOptions,
  layout: Layout
): PreviewDrawing["paint"] {
  const { colors, cursorStyle, picture } = options;
  const { width, height, fontSize, padding, metrics, cells, cursorCell, runs } = layout;
  const getPaddingFill = createPaddingFiller(layout, options);
  let canSynthesize = true;
  const setFont = (next: PreviewFace) => {
    if (next.canSynthesize !== canSynthesize) {
      canSynthesize = next.canSynthesize;
      canvas.style.fontSynthesis = canSynthesize ? "" : "none";
      // The canvas would keep what it had if its font stayed the same.
      context.font = "1px serif";
    }
    context.font = getCssFont(next.style, next.scale * fontSize, next.family);
  };

  const drawText = ({ cells: [first, ...rest], face, letterSpacing }: LaidOutRun) => {
    const top = first.y * metrics.height + metrics.height - metrics.baseline;
    setFont(face);
    if (letterSpacing === null) {
      for (const cell of [first, ...rest]) context.fillText(cell.text, cell.x * metrics.width + metrics.textLeft, top);
      return;
    }
    // Ligatures only form in text drawn in one go.
    context.letterSpacing = `${letterSpacing}px`;
    context.fillText([first, ...rest].map(({ text }) => text).join(""), first.x * metrics.width + metrics.textLeft, top);
    context.letterSpacing = "0px";
  };

  const drawRun = (run: LaidOutRun, paints: Run["paints"]) => {
    setPaint(context, paints.lines);
    for (const cell of run.cells) {
      const cellBox = getBox(cell, metrics);
      if (cell.underline) {
        fillShape(context, cellBox, [0, getUnderlineTop(metrics), cellBox.width, metrics.underlineThickness]);
      }
      if (cell.overline) {
        const overlineTop = Math.max(metrics.overlinePosition, -getOverhang(metrics.height));
        fillShape(context, cellBox, [0, overlineTop, cellBox.width, metrics.overlineThickness]);
      }
    }
    const [first] = run.cells;
    if (first.text) {
      setPaint(context, paints.text);
      const shape = getShape(first.text, metrics);
      if (shape) fillShape(context, getBox(first, metrics), shape);
      else drawText(run);
      setPaint(context, paints.lines);
    }
    for (const cell of run.cells) {
      if (!cell.strikethrough) continue;
      const cellBox = getBox(cell, metrics);
      fillShape(context, cellBox, [0, metrics.strikethroughPosition, cellBox.width, metrics.strikethroughThickness]);
    }
  };

  /** Draws a run with a block cursor on one of its cells. A ligature gets its color from the cell that holds it. */
  const drawRunAtCursor = (run: LaidOutRun, cursor: ScreenCell, cursorText: Paint) => {
    if (run.ligatureCell) {
      drawRun(run, { ...run.paints, text: run.ligatureCell === cursor ? cursorText : run.paints.text });
      return;
    }
    for (const cell of run.cells) {
      const paints = cell === cursor ? { text: cursorText, lines: cursorText } : run.paints;
      drawRun({ ...run, cells: [cell], letterSpacing: null }, paints);
    }
  };

  return (cursorShown) => {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, width, height);
    drawBackground(context, { width, height }, { color: colors.background, alpha: colors.backgroundAlpha }, picture);
    // From here on, everything starts at the first cell.
    context.translate(padding.left, padding.top);
    // Every background first: a glyph can reach into the cell beside it.
    for (const cell of cells) {
      const fill = getCellBackground(cell, colors);
      if (!fill) continue;
      setPaint(context, fill);
      const box = getBox(cell, metrics);
      const extra = getPaddingFill(cell);
      context.fillRect(
        box.left - extra.left,
        box.top - extra.top,
        extra.left + box.width + extra.right,
        extra.top + box.height + extra.bottom
      );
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
    for (const run of runs) {
      if (isBlock && shownCursor && run.cells.includes(shownCursor.cell)) {
        drawRunAtCursor(run, shownCursor.cell, shownCursor.text);
      } else {
        drawRun(run, run.paints);
      }
    }
    if (!isBlock) putCursor();
  };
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
  getText: GetText
): PreviewDrawing | null {
  if (box.width <= 0 || box.height <= 0) return null;
  const scale = window.devicePixelRatio || 1;
  const width = Math.round(box.width * scale);
  const height = Math.round(box.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser can't draw on a canvas.");

  const layout = layOut(ghostty, options, { width, height, scale, fontSize: options.fontSize * scale }, getText);

  // Setting the size clears the canvas and resets the context.
  canvas.width = width;
  canvas.height = height;
  canvas.style.width = `${width / scale}px`;
  canvas.style.height = `${height / scale}px`;
  // A canvas takes these from its element, at the moment its font is set.
  canvas.style.fontFeatureSettings = options.fonts.features;
  canvas.style.fontSynthesis = "";

  const paint = createPainter(canvas, context, options, layout);
  paint(true);
  return { cols: layout.cols, rows: layout.rows, paint };
}
