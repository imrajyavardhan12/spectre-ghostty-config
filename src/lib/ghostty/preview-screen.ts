import type { Ghostty, GhosttyCell, ITheme } from "ghostty-web";

/** One character on the screen, with the colors Ghostty's engine resolved for it, as #rrggbb. */
export interface ScreenCell {
  x: number;
  y: number;
  /** How many columns it covers: 2 for wide characters. */
  width: number;
  /** Empty when there is nothing to draw but a background. */
  text: string;
  foreground: string;
  background: string;
  bold: boolean;
  italic: boolean;
  faint: boolean;
  underline: boolean;
  strikethrough: boolean;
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

const toHex = (...channels: number[]) => `#${channels.map((value) => value.toString(16).padStart(2, "0")).join("")}`;
const toNumber = (color: string | undefined) => (color ? parseInt(color.slice(1), 16) : undefined);

function toEngineColors(theme: ITheme) {
  const palette = [
    theme.black, theme.red, theme.green, theme.yellow, theme.blue, theme.magenta, theme.cyan, theme.white,
    theme.brightBlack, theme.brightRed, theme.brightGreen, theme.brightYellow,
    theme.brightBlue, theme.brightMagenta, theme.brightCyan, theme.brightWhite,
  ];
  return {
    fgColor: toNumber(theme.foreground),
    bgColor: toNumber(theme.background),
    cursorColor: toNumber(theme.cursor),
    // The engine reads 0 as "not set".
    palette: palette.map((color) => toNumber(color) ?? 0),
  };
}

function readCell(cell: GhosttyCell, x: number, y: number, readGrapheme: () => string): ScreenCell {
  const has = (flag: number) => (cell.flags & flag) !== 0;
  const colors = [toHex(cell.fg_r, cell.fg_g, cell.fg_b), toHex(cell.bg_r, cell.bg_g, cell.bg_b)];
  const [foreground, background] = has(INVERSE) ? colors.reverse() : colors;
  const isBlank = cell.codepoint <= 32 || has(INVISIBLE);
  return {
    x,
    y,
    width: cell.width,
    text: isBlank ? "" : cell.grapheme_len > 0 ? readGrapheme() : String.fromCodePoint(cell.codepoint),
    foreground,
    background,
    bold: has(BOLD),
    italic: has(ITALIC),
    faint: has(FAINT),
    underline: has(UNDERLINE),
    strikethrough: has(STRIKETHROUGH),
  };
}

/**
 * What Ghostty's engine shows after `text` is written to a new terminal of this size.
 *
 * Each call uses a terminal of its own. The text never changes by itself, so there is nothing to keep, and
 * ghostty-web 0.4.0 can leave old text on screen when a terminal is resized.
 */
export function readScreen(ghostty: Ghostty, text: string, cols: number, rows: number, theme: ITheme): Screen {
  const terminal = ghostty.createTerminal(cols, rows, { scrollbackLimit: 0, ...toEngineColors(theme) });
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
        const isEmpty = !read.text && !read.underline && !read.strikethrough && read.background === theme.background;
        if (!isEmpty) cells.push(read);
      }
    }
    const cursor = terminal.getCursor();
    return { cells, cursor: cursor.visible ? { x: cursor.x, y: cursor.y } : null };
  } finally {
    terminal.free();
  }
}
