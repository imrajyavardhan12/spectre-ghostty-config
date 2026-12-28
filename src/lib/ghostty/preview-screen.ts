import type { Ghostty, GhosttyCell } from "ghostty-web";
import { XTERM_COLORS } from "./preview-colors";

/** One character on the screen, with its style. Which colors that means is up to `preview-colors.ts`. */
export interface ScreenCell {
  x: number;
  y: number;
  /** How many columns it covers: 2 for wide characters. */
  width: number;
  /** Empty when there is no character to draw. */
  text: string;
  /** Numbers in the palette, or null for the window's color. */
  foreground: number | null;
  background: number | null;
  bold: boolean;
  italic: boolean;
  faint: boolean;
  underline: boolean;
  strikethrough: boolean;
  overline: boolean;
  inverse: boolean;
  /** Marked as if selected, or found by a search. */
  highlight: "selection" | "search" | "search-selected" | null;
}

export interface Screen {
  /** Only the cells with something to draw. */
  cells: ScreenCell[];
  /** Where the cursor is, or null when it is hidden. */
  cursor: { x: number; y: number } | null;
}

// `CellFlags` in ghostty-web, which is a const enum its bundle doesn't export.
const BOLD = 1;
const ITALIC = 2;
const UNDERLINE = 4;
const STRIKETHROUGH = 8;
const INVERSE = 16;
const INVISIBLE = 32;
const FAINT = 128;

// The engine only tells the final color of a cell, not that it is "color 1" or "the window's text color", and
// settings such as `bold-color` depend on that. So it gets made-up colors that say so. None may be 0, which it takes
// for "not set", or one of the xterm colors, which it uses from 16 up.
const FOREGROUND_MARK = 0x010001;
const BACKGROUND_MARK = 0x010002;
const ANSI_MARK = 0x010100;
const HIGHLIGHT_MARKS = { selection: 0x010201, search: 0x010202, "search-selected": 0x010203 } as const;
const OVERLINE_MARK = 0x010204;

const PALETTE_INDEXES = new Map([
  ...Array.from({ length: 16 }, (_, index): [number, number] => [ANSI_MARK + index, index]),
  ...XTERM_COLORS.map((color, index): [number, number] => [parseInt(color.slice(1), 16), index + 16]),
]);
const HIGHLIGHTS = new Map(
  Object.entries(HIGHLIGHT_MARKS).map(([name, mark]) => [mark as number, name as keyof typeof HIGHLIGHT_MARKS])
);

function markBackground(mark: number): string {
  return `\x1b[48;2;${mark >> 16};${(mark >> 8) & 0xff};${mark & 0xff}m`;
}

/** The escape code that marks the text after it as highlighted, until the next reset. */
export function highlight(name: keyof typeof HIGHLIGHT_MARKS): string {
  return markBackground(HIGHLIGHT_MARKS[name]);
}

/**
 * The same for a line above the text. A program would write `ESC[53m`, which the engine understands, but
 * ghostty-web 0.4.0 doesn't pass it on.
 */
export const OVERLINE = markBackground(OVERLINE_MARK);

function readCell(cell: GhosttyCell, x: number, y: number, readGrapheme: () => string): ScreenCell {
  const has = (flag: number) => (cell.flags & flag) !== 0;
  const background = (cell.bg_r << 16) | (cell.bg_g << 8) | cell.bg_b;
  const isBlank = cell.codepoint <= 32 || has(INVISIBLE);
  return {
    x,
    y,
    width: cell.width,
    text: isBlank ? "" : cell.grapheme_len > 0 ? readGrapheme() : String.fromCodePoint(cell.codepoint),
    // The sample never writes any other color, which would come out as the window's.
    foreground: PALETTE_INDEXES.get((cell.fg_r << 16) | (cell.fg_g << 8) | cell.fg_b) ?? null,
    background: PALETTE_INDEXES.get(background) ?? null,
    bold: has(BOLD),
    italic: has(ITALIC),
    faint: has(FAINT),
    underline: has(UNDERLINE),
    strikethrough: has(STRIKETHROUGH),
    overline: background === OVERLINE_MARK,
    inverse: has(INVERSE),
    highlight: HIGHLIGHTS.get(background) ?? null,
  };
}

/**
 * What Ghostty's engine shows after `text` is written to a new terminal of this size.
 *
 * Each call uses a terminal of its own. The text never changes by itself, so there is nothing to keep, and
 * ghostty-web 0.4.0 can leave old text on screen when a terminal is resized.
 */
export function readScreen(ghostty: Ghostty, text: string, cols: number, rows: number): Screen {
  const terminal = ghostty.createTerminal(cols, rows, {
    scrollbackLimit: 0,
    fgColor: FOREGROUND_MARK,
    bgColor: BACKGROUND_MARK,
    palette: Array.from({ length: 16 }, (_, index) => ANSI_MARK + index),
  });
  try {
    // A new terminal can start with what a freed one left in memory, so reset it before writing.
    terminal.write("\x1bc");
    terminal.write(text);
    terminal.update();

    const viewport = terminal.getViewport();
    const cells: ScreenCell[] = [];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const cell = viewport[y * cols + x];
        // Width 0 is the second half of a wide character.
        if (cell.width === 0) continue;
        const read = readCell(cell, x, y, () => terminal.getGraphemeString(y, x));
        const hasFill = read.background !== null || read.inverse || read.highlight !== null;
        const hasLine = read.underline || read.strikethrough || read.overline;
        if (read.text || hasLine || hasFill) cells.push(read);
      }
    }
    const cursor = terminal.getCursor();
    return { cells, cursor: cursor.visible ? { x: cursor.x, y: cursor.y } : null };
  } finally {
    terminal.free();
  }
}
