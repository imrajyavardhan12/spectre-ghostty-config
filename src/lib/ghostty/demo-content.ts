import { highlight, OVERLINE } from "./preview-screen";
import type { PreviewPlatform } from "./preview-window";

const ESC = "\x1b";
const CSI = `${ESC}[`;

// ANSI escape codes - defined for future use in demo content
const RESET = `${CSI}0m`;
const BOLD = `${CSI}1m`;
const DIM = `${CSI}2m`;
const ITALIC = `${CSI}3m`;
const UNDERLINE = `${CSI}4m`;
const INVERSE = `${CSI}7m`;
const STRIKETHROUGH = `${CSI}9m`;

const BG_GREEN = `${CSI}42m`;
const BG_BLUE = `${CSI}44m`;

const FG_BLACK = `${CSI}30m`;
const FG_RED = `${CSI}31m`;
const FG_GREEN = `${CSI}32m`;
const FG_YELLOW = `${CSI}33m`;
const FG_BLUE = `${CSI}34m`;
const FG_MAGENTA = `${CSI}35m`;
const FG_CYAN = `${CSI}36m`;
const FG_WHITE = `${CSI}37m`;

const FG_BRIGHT_BLACK = `${CSI}90m`;
const FG_BRIGHT_RED = `${CSI}91m`;
const FG_BRIGHT_GREEN = `${CSI}92m`;
const FG_BRIGHT_YELLOW = `${CSI}93m`;
const FG_BRIGHT_BLUE = `${CSI}94m`;
const FG_BRIGHT_MAGENTA = `${CSI}95m`;
const FG_BRIGHT_CYAN = `${CSI}96m`;
const FG_BRIGHT_WHITE = `${CSI}97m`;

const SELECTED = highlight("selection");
const FOUND = highlight("search");
const FOUND_CURRENT = highlight("search-selected");

// Saves the cursor's place, and goes back there.
const SAVE_CURSOR = `${ESC}7`;
const RESTORE_CURSOR = `${ESC}8`;

/** Half typed, with the cursor back on `!=`, so there is text under it, and a ligature for it to break. */
const TYPED = `[ a ${SAVE_CURSOR}!= b ]${RESTORE_CURSOR}`;

/** Ligatures in JetBrains Mono, and in most fonts that have any. */
const LIGATURES = "-> => != ===";

const EXTENDED_COLORS_PER_ROW = 24;

/** Colors 16 to 255, two to a character: the upper half in the text color, the lower half in the background's. */
function getExtendedPalette(indent: string): string[] {
  const columns = Array.from({ length: EXTENDED_COLORS_PER_ROW }, (_, column) => column);
  return [16, 64, 112, 160, 208].map((first) => {
    const swatches = columns.map(
      (column) => `${CSI}38;5;${first + column};48;5;${first + EXTENDED_COLORS_PER_ROW + column}m▀`
    );
    return `${indent}${swatches.join("")}${RESET}`;
  });
}

/** Cut a name that would wrap, ending it with an ellipsis. */
function fitName(name: string, room: number): string {
  const width = Math.max(room, 4);
  return name.length > width ? `${name.slice(0, width - 1)}…` : name;
}

// The side-by-side layout is 41 columns wide. Narrower terminals (phones) get the compact one.
export const WIDE_DEMO_COLS = 41;

export function isCompactDemoWidth(cols: number): boolean {
  return cols < WIDE_DEMO_COLS;
}

// A theme name comes from the config, so it may hold escape codes, which the terminal would run.
const CONTROL_CHARACTERS = /[\x00-\x1f\x7f-\x9f]/g;

/** Lines of the sample that stay or go together. Without `drop` they always stay; otherwise the lowest goes first. */
interface Part {
  lines: string[];
  drop?: number;
}

/** How many rows a line takes once it wraps. Every character of the sample is one column wide. */
function countRows(line: string, cols: number): number {
  const length = [...line.replace(/\x1b(\[[0-9;]*m|[78])/g, "")].length;
  return Math.max(1, Math.ceil(length / cols));
}

// Fewer rows go to the rest of the sample first: with this many, only the headings and the session are left out.
const MIN_ROWS_FOR_STATUS_BAR = 14;

/** A bar like tmux's on the last row. It reaches every edge there, which is what `window-padding-color` extends. */
function getStatusBar(cols: number, rows: number): string {
  const [left, right] = ["[0] 0:zsh*", '"ghostty"'];
  // Cut to fit: one that wraps would scroll the screen.
  const bar = (left + right.padStart(cols - left.length)).slice(0, cols);
  // Written last, so the cursor goes back to where the prompt left it.
  return `${CSI}${rows};1H${FG_BLACK}${BG_GREEN}${bar}${RESTORE_CURSOR}`;
}

/**
 * The parts one after the other, without as many as it takes to fit, so the top doesn't scroll away. Colors 0 to 15
 * are the last to stay. The cursor follows whatever is left. The status bar needs a screen of a known size with room.
 */
function joinToFit(parts: Part[], cols = Infinity, screenRows = Infinity, fillsWindow = true): string {
  const hasStatusBar =
    fillsWindow && Number.isFinite(cols) && Number.isFinite(screenRows) && screenRows >= MIN_ROWS_FOR_STATUS_BAR;
  const rows = hasStatusBar ? screenRows - 1 : screenRows;
  let kept = parts;
  const height = () => kept.flatMap((part) => part.lines).reduce((sum, line) => sum + countRows(line, cols), 0);
  for (const { drop } of parts.filter((part) => part.drop !== undefined).sort((a, b) => a.drop! - b.drop!)) {
    if (height() <= rows) break;
    kept = kept.filter((part) => part.drop !== drop);
  }
  const text = `${CSI}2J${CSI}H${kept.flatMap((part) => part.lines).join("\r\n")}`;
  return hasStatusBar ? text + getStatusBar(cols, screenRows) : text;
}

export function generateDemoContent(
  theme?: string | null,
  os: PreviewPlatform = "macos",
  cols?: number,
  rows?: number,
  /** Whether the last row and column are at the edges of the window. */
  fillsWindow = true
): string {
  const themeName = theme?.replace(CONTROL_CHARACTERS, "");
  const osLabel = os === "linux" ? "Linux" : "macOS";

  if (cols !== undefined && isCompactDemoWidth(cols)) return generateCompactDemoContent(themeName, osLabel, cols, rows, fillsWindow);

  // The logo and what is beside and under it.
  const header: string[] = [];

  header.push(`${BOLD}${FG_MAGENTA}    ▄▄▄▄▄${RESET}`);
  header.push(`${BOLD}${FG_MAGENTA}   ▐█   ▀█▌${RESET}   ${BOLD}${FG_CYAN}Ghostty Terminal Preview${RESET}`);
  header.push(`${BOLD}${FG_MAGENTA}   ▐█▄▄▄█▌${RESET}    ${DIM}Powered by libghostty WASM${RESET}`);
  header.push(`${BOLD}${FG_MAGENTA}   ▐█   █▌${RESET}    ${DIM}───────────────────────────${RESET}`);
  header.push(`${BOLD}${FG_MAGENTA}    ▀▀▀▀▀${RESET}     ${FG_BLUE}OS:${RESET} ${osLabel}`);
  header.push(`               ${FG_BLUE}Terminal:${RESET} Ghostty`);
  
  if (themeName) {
    // 22 columns of indent and label come before the name.
    const shownTheme = cols === undefined ? themeName : fitName(themeName, cols - 22);
    header.push(`               ${FG_BLUE}Theme:${RESET} ${FG_GREEN}${shownTheme}${RESET}`);
  } else {
    header.push(`               ${FG_BLUE}Theme:${RESET} ${FG_YELLOW}Custom${RESET}`);
  }
  
  header.push(`               ${FG_BLUE}Shell:${RESET} zsh 5.9`);
  header.push("");

  const palette: string[] = [];
  palette.push(`  ${DIM}Normal:${RESET}  ${FG_BLACK}███${FG_RED}███${FG_GREEN}███${FG_YELLOW}███${FG_BLUE}███${FG_MAGENTA}███${FG_CYAN}███${FG_WHITE}███${RESET}`);
  palette.push(`  ${DIM}Bright:${RESET}  ${FG_BRIGHT_BLACK}███${FG_BRIGHT_RED}███${FG_BRIGHT_GREEN}███${FG_BRIGHT_YELLOW}███${FG_BRIGHT_BLUE}███${FG_BRIGHT_MAGENTA}███${FG_BRIGHT_CYAN}███${FG_BRIGHT_WHITE}███${RESET}`);

  const styles: string[] = [];
  styles.push(`  ${RESET}Normal${RESET}  ${BOLD}Bold${RESET}  ${DIM}Dim${RESET}  ${ITALIC}Italic${RESET}  ${OVERLINE}Overline${RESET}`);
  styles.push(`  ${UNDERLINE}Underline${RESET}  ${STRIKETHROUGH}Strike${RESET}  ${INVERSE}Inverse${RESET}  ${SELECTED}Selected${RESET}`);
  styles.push(`  ${FOUND}Search match${RESET}  ${FOUND_CURRENT}Current match${RESET}  ${BG_BLUE}Background${RESET}`);
  styles.push(`  ${BOLD}${ITALIC}Bold italic${RESET}  Ligatures: ${LIGATURES}`);

  const session: string[] = [];
  session.push(`  ${BOLD}${FG_WHITE}Sample Terminal Session${RESET}`);
  session.push(`  ${FG_GREEN}user${RESET}@${FG_BLUE}ghostty${RESET}:${FG_CYAN}~${RESET}$ ${FG_YELLOW}echo${RESET} ${FG_GREEN}"Hello, Ghostty!"${RESET}`);
  session.push(`  Hello, Ghostty!`);

  const listing: string[] = [];
  listing.push(`  ${FG_GREEN}user${RESET}@${FG_BLUE}ghostty${RESET}:${FG_CYAN}~${RESET}$ ${FG_YELLOW}ls${RESET} ${FG_CYAN}--color=auto${RESET}`);
  listing.push(`  ${FG_BLUE}Documents${RESET}  ${FG_BLUE}Downloads${RESET}  ${FG_GREEN}script.sh${RESET}`);
  listing.push(`  ${FG_WHITE}config${RESET}     ${FG_MAGENTA}image.png${RESET}`);

  const status: string[] = [];
  status.push(`  ${FG_GREEN}user${RESET}@${FG_BLUE}ghostty${RESET}:${FG_CYAN}~${RESET}$ ${FG_YELLOW}git${RESET} status`);
  status.push(`  ${FG_GREEN}On branch main${RESET}`);
  status.push(`  ${FG_RED}Changes not staged for commit:${RESET}`);
  status.push(`      ${FG_RED}modified:${RESET}   src/config.ts`);
  status.push("");

  return joinToFit(
    [
      { lines: [""], drop: 0 },
      { lines: header, drop: 3 },
      { lines: [`  ${BOLD}${FG_WHITE}Color Palette${RESET}`], drop: 5 },
      { lines: palette },
      { lines: getExtendedPalette(" ".repeat("  Normal:  ".length)), drop: 6 },
      { lines: ["", `  ${BOLD}${FG_WHITE}Text Styles${RESET}`], drop: 5 },
      { lines: styles, drop: 7 },
      { lines: [""], drop: 5 },
      { lines: session, drop: 4 },
      { lines: listing, drop: 1 },
      { lines: status, drop: 2 },
      { lines: [`  ${FG_GREEN}user${RESET}@${FG_BLUE}ghostty${RESET}:${FG_CYAN}~${RESET}$ ${TYPED}`], drop: 8 },
    ],
    cols,
    rows,
    fillsWindow
  );
}

/** The same sample stacked in one column. Every line is at most 28 columns, except a long theme name, which is cut to fit. */
function generateCompactDemoContent(
  themeName: string | null | undefined,
  osLabel: string,
  cols: number,
  rows: number | undefined,
  fillsWindow: boolean
): string {
  const logo: string[] = [];
  const shownTheme = themeName ? fitName(themeName, cols - "  Theme: ".length) : themeName;
  const prompt = `${FG_GREEN}user${RESET}@${FG_BLUE}ghostty${RESET}:${FG_CYAN}~${RESET}$`;

  logo.push(`${BOLD}${FG_MAGENTA}    ▄▄▄▄▄${RESET}`);
  logo.push(`${BOLD}${FG_MAGENTA}   ▐█   ▀█▌${RESET}`);
  logo.push(`${BOLD}${FG_MAGENTA}   ▐█▄▄▄█▌${RESET}`);
  logo.push(`${BOLD}${FG_MAGENTA}   ▐█   █▌${RESET}`);
  logo.push(`${BOLD}${FG_MAGENTA}    ▀▀▀▀▀${RESET}`);
  logo.push("");
  const header: string[] = [];
  header.push(`  ${BOLD}${FG_CYAN}Ghostty Terminal Preview${RESET}`);
  header.push(`  ${DIM}Powered by libghostty WASM${RESET}`);
  header.push(`  ${DIM}${"─".repeat(24)}${RESET}`);
  header.push(`  ${FG_BLUE}OS:${RESET} ${osLabel}`);
  header.push(`  ${FG_BLUE}Terminal:${RESET} Ghostty`);
  header.push(
    shownTheme
      ? `  ${FG_BLUE}Theme:${RESET} ${FG_GREEN}${shownTheme}${RESET}`
      : `  ${FG_BLUE}Theme:${RESET} ${FG_YELLOW}Custom${RESET}`
  );
  header.push(`  ${FG_BLUE}Shell:${RESET} zsh 5.9`);
  header.push("");

  const palette: string[] = [];
  palette.push(`  ${FG_BLACK}███${FG_RED}███${FG_GREEN}███${FG_YELLOW}███${FG_BLUE}███${FG_MAGENTA}███${FG_CYAN}███${FG_WHITE}███${RESET}`);
  palette.push(`  ${FG_BRIGHT_BLACK}███${FG_BRIGHT_RED}███${FG_BRIGHT_GREEN}███${FG_BRIGHT_YELLOW}███${FG_BRIGHT_BLUE}███${FG_BRIGHT_MAGENTA}███${FG_BRIGHT_CYAN}███${FG_BRIGHT_WHITE}███${RESET}`);

  const styles: string[] = [];
  styles.push(`  ${RESET}Normal${RESET}  ${BOLD}Bold${RESET}  ${DIM}Dim${RESET}  ${ITALIC}Italic${RESET}`);
  styles.push(`  ${UNDERLINE}Underline${RESET}  ${STRIKETHROUGH}Strike${RESET}  ${INVERSE}Inverse${RESET}`);
  styles.push(`  ${OVERLINE}Overline${RESET}  ${SELECTED}Selected${RESET}  ${FOUND}Match${RESET}`);
  styles.push(`  ${FOUND_CURRENT}Current match${RESET}  ${BG_BLUE}Background${RESET}`);
  styles.push(`  ${BOLD}${ITALIC}Bold italic${RESET}  ${LIGATURES}`);

  const session: string[] = [];
  session.push(`  ${BOLD}${FG_WHITE}Sample Terminal Session${RESET}`);
  session.push(`  ${prompt} ${FG_YELLOW}echo${RESET} ${FG_GREEN}"Hi"${RESET}`);
  session.push(`  Hi`);

  const listing: string[] = [];
  listing.push(`  ${prompt} ${FG_YELLOW}ls${RESET}`);
  listing.push(`  ${FG_BLUE}Documents${RESET}  ${FG_BLUE}Downloads${RESET}`);
  listing.push(`  ${FG_GREEN}script.sh${RESET} ${FG_WHITE}config${RESET} ${FG_MAGENTA}image.png${RESET}`);

  const status: string[] = [];
  status.push(`  ${prompt} ${FG_YELLOW}git${RESET} status`);
  status.push(`  ${FG_GREEN}On branch main${RESET}`);
  status.push(`  ${FG_RED}Changes not staged:${RESET}`);
  status.push(`    ${FG_RED}modified:${RESET} src/config.ts`);
  status.push("");

  return joinToFit(
    [
      { lines: [""], drop: 0 },
      { lines: logo, drop: 3 },
      { lines: header, drop: 4 },
      { lines: [`  ${BOLD}${FG_WHITE}Color Palette${RESET}`], drop: 6 },
      { lines: palette },
      { lines: getExtendedPalette("  "), drop: 7 },
      { lines: ["", `  ${BOLD}${FG_WHITE}Text Styles${RESET}`], drop: 6 },
      { lines: styles, drop: 8 },
      { lines: [""], drop: 6 },
      { lines: session, drop: 5 },
      { lines: listing, drop: 1 },
      { lines: status, drop: 2 },
      { lines: [`  ${prompt} ${TYPED}`], drop: 9 },
    ],
    cols,
    rows,
    fillsWindow
  );
}

/** What the other split has: a short session, at most 28 columns wide, that ends at its prompt. */
export function generateSplitContent(cols?: number, rows?: number): string {
  const prompt = `${FG_GREEN}user${RESET}@${FG_BLUE}ghostty${RESET}:${FG_CYAN}~${RESET}$`;
  const commits = [["3f2a91c", "Add a split"], ["b81d0e4", "Pick a theme"], ["07c5a2f", "First config"]];
  return joinToFit(
    [
      { lines: [""], drop: 0 },
      { lines: [`  ${prompt} ${FG_YELLOW}git${RESET} log`], drop: 2 },
      { lines: commits.map(([hash, title]) => `  ${FG_YELLOW}${hash}${RESET} ${title}`), drop: 1 },
      { lines: [`  ${prompt} `] },
    ],
    cols,
    rows,
    false
  );
}

export function generateMinimalDemo(): string {
  const lines: string[] = [];
  
  lines.push(`${CSI}2J${CSI}H`);
  lines.push(`${FG_GREEN}user${RESET}@${FG_BLUE}ghostty${RESET}:${FG_CYAN}~${RESET}$ echo "Hello, Ghostty!"`);
  lines.push(`Hello, Ghostty!`);
  lines.push("");
  lines.push(`${FG_GREEN}user${RESET}@${FG_BLUE}ghostty${RESET}:${FG_CYAN}~${RESET}$ █`);

  return lines.join("\r\n");
}

export function generateColorPaletteDemo(): string {
  const lines: string[] = [];

  lines.push(`${CSI}2J${CSI}H`);
  lines.push(`${BOLD}Color Palette Test${RESET}`);
  lines.push("");

  lines.push("Standard colors (0-7):");
  let row = "";
  for (let i = 0; i < 8; i++) {
    row += `${CSI}48;5;${i}m  ${RESET}`;
  }
  lines.push(row);

  lines.push("");
  lines.push("Bright colors (8-15):");
  row = "";
  for (let i = 8; i < 16; i++) {
    row += `${CSI}48;5;${i}m  ${RESET}`;
  }
  lines.push(row);

  return lines.join("\r\n");
}
