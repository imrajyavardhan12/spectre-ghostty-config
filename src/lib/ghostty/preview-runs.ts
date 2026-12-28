import type { CellPaints } from "./preview-colors";
import type { PreviewFace } from "./preview-faces";
import type { ScreenCell } from "./preview-screen";

/** Cells next to each other that are drawn together, so their characters can join into ligatures. */
export interface Run {
  cells: ScreenCell[];
  face: PreviewFace;
  paints: CellPaints;
}

interface RunCell {
  cell: ScreenCell;
  face: PreviewFace;
  paints: CellPaints;
  /** Drawn as a shape, not from a font. */
  isShape: boolean;
}

/** Any other difference in style ends a run. The background may change within one. */
const STYLE = ["foreground", "bold", "italic", "faint", "underline", "strikethrough", "overline", "inverse", "highlight"] as const;

// Letters that some fonts join in ordinary words. Ghostty keeps them apart.
const SEPARATED_PAIRS = new Set(["fl", "fi", "st"]);

function canJoin(left: RunCell, right: RunCell): boolean {
  return (
    !left.isShape &&
    !right.isShape &&
    left.cell.text !== "" &&
    right.cell.text !== "" &&
    left.cell.y === right.cell.y &&
    left.cell.x + left.cell.width === right.cell.x &&
    left.face === right.face &&
    STYLE.every((key) => left.cell[key] === right.cell[key]) &&
    (["text", "lines"] as const).every(
      (part) =>
        left.paints[part].color === right.paints[part].color && left.paints[part].alpha === right.paints[part].alpha
    ) &&
    !SEPARATED_PAIRS.has(left.cell.text + right.cell.text)
  );
}

/**
 * Splits a screen where Ghostty does (`font/shaper/run.zig` at the commit in compatibility.json), and at spaces, which
 * the cells leave out. The cell at `cursor` gets a run of its own.
 */
export function splitIntoRuns(cells: RunCell[], cursor: { x: number; y: number } | null): Run[] {
  const isAtCursor = ({ cell }: RunCell) => cell.x === cursor?.x && cell.y === cursor.y;
  const runs: Run[] = [];
  cells.forEach((current, index) => {
    const previous = cells[index - 1];
    if (previous && canJoin(previous, current) && !isAtCursor(previous) && !isAtCursor(current)) {
      runs[runs.length - 1].cells.push(current.cell);
    } else {
      runs.push({ cells: [current.cell], face: current.face, paints: current.paints });
    }
  });
  return runs;
}
