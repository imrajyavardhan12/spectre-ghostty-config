import type { FaceStyle, FontProbe, FontProportions, PreviewFace } from "./preview-faces";
import { GHOSTTY_FONT, GHOSTTY_FONT_STACK } from "./preview-font";

/**
 * What the preview has to know about the fonts on this computer. A browser doesn't tell, so this draws and measures
 * text on a canvas of its own and compares.
 */
export interface CanvasProbe extends FontProbe {
  /** The width of text at the size it is drawn. On some screens browsers round each character to whole pixels. */
  getWidth: (face: PreviewFace, size: number, text: string) => number;
  /** Whether letter spacing moves every one of these characters, and leaves their ligatures alone. */
  canSpace: (face: PreviewFace, characters: string[]) => boolean;
  /** Whether the least letter spacing leaves the ligatures of these characters alone, however wide it makes them. */
  keepsLigatures: (face: PreviewFace, characters: string[]) => boolean;
  /** The same characters, in groups that can be drawn apart without a difference: a ligature stays in one group. */
  splitLigatures: (face: PreviewFace, characters: string[]) => string[][];
  /**
   * Which of the characters of a ligature holds its glyph: 0 for the first. A font puts it in one of the cells, often
   * the last, and nothing in the others.
   */
  findLigatureGlyph: (face: PreviewFace, characters: string[]) => number;
}

/** With Ghostty's own font as the backup, as long as the page has it. */
export function getCssFont({ slant, weight }: FaceStyle, size: number, family: string): string {
  const stack = family === GHOSTTY_FONT ? GHOSTTY_FONT_STACK : `${family}, ${GHOSTTY_FONT_STACK}`;
  return [slant, weight, `${size}px`, stack].filter(Boolean).join(" ");
}

const PRINTABLE_ASCII = Array.from({ length: 95 }, (_, index) => String.fromCharCode(32 + index));

// Browsers round some lengths to whole pixels, which would make a row a pixel too tall at some sizes.
const MEASURED_SIZE = 1000;
const DRAWN_SIZE = 24;
// Browsers round where they draw a character to a part of a pixel. With characters this wide and a start away from the
// next step, every one of them rounds the same way, so only ligatures can make a difference.
const COMPARED_ADVANCE = 14;
const COMPARED_LEFT = DRAWN_SIZE + 0.0625;
const IDEOGRAPH = "水";
/** Has a different shape in nearly every style. */
const STYLE_SAMPLE = "Mag";

/** The first column with something drawn in it, or null without one. */
function findInk({ data, width }: ImageData): number | null {
  let first: number | null = null;
  for (let index = 3; index < data.length; index += 4) {
    const column = ((index - 3) / 4) % width;
    if (data[index] > 0 && (first === null || column < first)) first = column;
  }
  return first;
}

function isSameImage(left: ImageData, right: ImageData): boolean {
  return left.data.every((value, index) => value === right.data[index]);
}

// Reading pixels is slow, and most edits leave the fonts and the text as they are.
const answers = new Map<string, unknown>();
const MAX_ANSWERS = 5000;
let loadedFonts = 0;

/** A font that arrives can change every answer. */
function forgetOldAnswers(): void {
  const count = [...document.fonts].filter(({ status }) => status === "loaded").length;
  if (count !== loadedFonts || answers.size > MAX_ANSWERS) answers.clear();
  loadedFonts = count;
}

function remember<Answer>(question: unknown[], answer: () => Answer): Answer {
  const key = JSON.stringify(question);
  if (!answers.has(key)) answers.set(key, answer());
  return answers.get(key) as Answer;
}

/** Calls `ask` with a probe, which only works until that returns. */
export function withCanvasProbe<Result>(features: string, ask: (probe: CanvasProbe) => Result): Result {
  forgetOldAnswers();
  const canvas = document.createElement("canvas");
  canvas.width = 60 * DRAWN_SIZE;
  canvas.height = 2 * DRAWN_SIZE;
  canvas.ariaHidden = "true";
  // The browser never makes a style up here, so a style the font lacks looks like one it has.
  Object.assign(canvas.style, {
    position: "fixed", visibility: "hidden", pointerEvents: "none", fontSynthesis: "none", fontFeatureSettings: features,
  });
  // It has to be on the page for its style to count.
  document.body.append(canvas);
  try {
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("This browser can't draw on a canvas.");

    const measureText = (font: string, text: string) => {
      context.font = font;
      return context.measureText(text);
    };
    /** Only looks at the part with this many characters in it. Reading pixels is what takes time. */
    const draw = (font: string, length: number, write: () => void) => {
      const width = Math.min((length + 2) * DRAWN_SIZE, canvas.width);
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.font = font;
      write();
      return context.getImageData(0, 0, width, canvas.height);
    };
    const drawText = (font: string, text: string) =>
      draw(font, text.length, () => context.fillText(text, DRAWN_SIZE, 1.5 * DRAWN_SIZE));

    // Some browsers and extensions hand out random or empty pixels, or none at all, so that a page can't recognize
    // someone by them.
    const checkPixels = () => {
      try {
        const [first, second, empty] = ["M", "M", " "].map((text) => drawText(`${DRAWN_SIZE}px serif`, text));
        return isSameImage(first, second) && !isSameImage(first, empty);
      } catch {
        return false;
      }
    };
    const canReadPixels = checkPixels();

    /** Draws each part of a text at the cell where it starts. */
    const drawParts = (font: string, parts: string[], spacing = 0) => {
      const length = parts.join("").length;
      context.letterSpacing = `${spacing}px`;
      const image = draw(font, spacing < 1 ? length : 2 * length, () => {
        let start = 0;
        for (const part of parts) {
          context.fillText(part, COMPARED_LEFT + start * COMPARED_ADVANCE, 1.5 * DRAWN_SIZE);
          start += [...part].length;
        }
      });
      context.letterSpacing = "0px";
      return image;
    };
    /** The font at the size that makes its characters as wide as `COMPARED_ADVANCE`. */
    const getComparedFont = ({ family, style }: Pick<PreviewFace, "family" | "style">) => {
      const { width } = measureText(getCssFont(style, MEASURED_SIZE, family), "M");
      return getCssFont(style, (COMPARED_ADVANCE * MEASURED_SIZE) / width, family);
    };

    // The width of a character the font lacks depends on the one that stands in for it.
    const hasCharacter = (family: string, character: string) => {
      const [first, second] = ["serif", "monospace"].map(
        (backup) => measureText(`${MEASURED_SIZE}px ${family}, ${backup}`, character).width
      );
      return first === second;
    };

    const drawStyle = (family: string, style: FaceStyle) =>
      drawText(getCssFont(style, DRAWN_SIZE, family), STYLE_SAMPLE);

    // Every ideograph is as wide as the next, and all backups lead to the same one, so its shape has to tell.
    const hasIdeograph = (family: string) => {
      if (!canReadPixels) return false;
      const [own, ...backups] = [`${family}, serif`, "serif", "monospace"].map((stack) =>
        drawText(`${DRAWN_SIZE}px ${stack}`, IDEOGRAPH)
      );
      return !backups.some((backup) => isSameImage(own, backup));
    };

    // Fonts patched with more symbols can give half the width. Ghostty then goes by other lengths, too.
    const getIdeographWidth = (font: string) => {
      const { width, actualBoundingBoxLeft, actualBoundingBoxRight } = measureText(font, IDEOGRAPH);
      return actualBoundingBoxLeft + actualBoundingBoxRight > width ? null : width / MEASURED_SIZE;
    };

    const measure = (family: string, style: FaceStyle): FontProportions => {
      const font = getCssFont(style, MEASURED_SIZE, family);
      const ascii = PRINTABLE_ASCII.map((character) => measureText(font, character));
      const highest = Math.max(...ascii.map(({ actualBoundingBoxAscent }) => actualBoundingBoxAscent));
      const lowest = Math.max(...ascii.map(({ actualBoundingBoxDescent }) => actualBoundingBoxDescent));
      // The widest character counts, so a font that isn't monospaced still fits.
      const width = Math.max(...ascii.map((metrics) => metrics.width));
      // A canvas doesn't tell a font's line gap, which Ghostty adds to the height. JetBrains Mono has none, like most
      // fonts made for terminals.
      const { fontBoundingBoxAscent, fontBoundingBoxDescent } = ascii[0];
      return {
        ascent: fontBoundingBoxAscent / MEASURED_SIZE,
        descent: fontBoundingBoxDescent / MEASURED_SIZE,
        xHeight: measureText(font, "x").actualBoundingBoxAscent / MEASURED_SIZE,
        asciiHeight: (highest + lowest) / MEASURED_SIZE,
        width: width / MEASURED_SIZE,
        isMonospaced: ascii.every((metrics) => Math.abs(metrics.width - width) < 1),
        ideographWidth: hasIdeograph(family) ? getIdeographWidth(font) : null,
      };
    };

    const keepsLigatures = ({ family, style }: PreviewFace, characters: string[]) =>
      canReadPixels && remember(["keeps", features, family, style, characters], () => {
        const font = getComparedFont({ family, style });
        const text = characters.join("");
        return isSameImage(drawParts(font, [text]), drawParts(font, [text], 0.0001));
      });

    return ask({
      hasCharacter,
      // Every part of the style has to change something.
      hasStyle: (family, style) => {
        const parts = Object.keys(style) as (keyof FaceStyle)[];
        if (parts.length === 0) return true;
        if (!canReadPixels) return null;
        const drawn = drawStyle(family, style);
        return parts.every((part) => !isSameImage(drawn, drawStyle(family, { ...style, [part]: undefined })));
      },
      measure,
      getWidth: ({ family, style }, size, text) => measureText(getCssFont(style, size, family), text).width,
      keepsLigatures,
      canSpace: (face, characters) => {
        const { family, style } = face;
        return canReadPixels && remember(["space", features, family, style, characters], () => {
          const font = getComparedFont({ family, style });
          const text = characters.join("");
          const width = measureText(font, text).width;
          context.letterSpacing = `${COMPARED_ADVANCE}px`;
          const added = context.measureText(text).width - width;
          context.letterSpacing = "0px";
          // WebKit spaces a ligature like one character. Chromium breaks some up as soon as there is any spacing.
          if (Math.abs(added - characters.length * COMPARED_ADVANCE) > 1) return false;
          return keepsLigatures(face, characters);
        });
      },
      splitLigatures: ({ family, style }, characters) => {
        // Without ligatures, but with every character in its cell.
        if (!canReadPixels) return characters.map((character) => [character]);
        return remember(["split", features, family, style, characters], () => {
          const font = getComparedFont({ family, style });
          const joined = drawParts(font, [characters.join("")]);
          const groups: string[][] = [[]];
          characters.forEach((character, index) => {
            const parts = [characters.slice(0, index).join(""), characters.slice(index).join("")];
            if (index > 0 && isSameImage(joined, drawParts(font, parts))) groups.push([]);
            groups[groups.length - 1].push(character);
          });
          return groups;
        });
      },
      findLigatureGlyph: ({ family, style }, characters) =>
        remember(["glyph", features, family, style, characters], () => {
          const font = getComparedFont({ family, style });
          const text = characters.join("");
          // Spacing moves a glyph once for every character before it.
          const start = findInk(drawParts(font, [text]));
          const spaced = findInk(drawParts(font, [text], COMPARED_ADVANCE));
          if (start === null || spaced === null) return 0;
          return Math.min(Math.max(Math.round((spaced - start) / COMPARED_ADVANCE), 0), characters.length - 1);
        }),
    });
  } finally {
    canvas.remove();
  }
}

/** Whether a canvas draws text with the features of its font whatever its style says, as in Firefox. */
export function ignoresFontFeatures(): boolean {
  // Ghostty's own font makes this ligature with `calt`.
  return withCanvasProbe('"calt" 0', ({ splitLigatures }) =>
    splitLigatures({ family: GHOSTTY_FONT, style: {}, canSynthesize: false, scale: 1 }, ["=", ">"]).length === 1
  );
}
