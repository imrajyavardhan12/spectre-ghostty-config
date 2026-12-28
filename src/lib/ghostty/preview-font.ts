/**
 * The font Ghostty ships with: its default, and its backup for a font it can't find or a character a font lacks.
 * The page already serves it (see `app/layout.tsx`); `monospace` draws what that copy leaves out, such as box lines.
 */
export const GHOSTTY_FONT = '"JetBrains Mono"';
export const GHOSTTY_FONT_STACK = `${GHOSTTY_FONT}, monospace`;

/** How long a terminal waits for the font. Longer than a normal load, short enough not to look stuck. */
export const FONT_WAIT_MS = 2500;

export interface GhosttyFontLoad {
  /** Whether the load is over, one way or the other. */
  settled: boolean;
  /**
   * One for each of its files, which resolves to whether it can be drawn with. Never rejects: the preview works
   * without it.
   */
  files: Promise<boolean>[];
  /** Resolves when the load is over, or after `FONT_WAIT_MS` if that comes first. */
  ready: Promise<unknown>;
}

let current: GhosttyFontLoad | null = null;

/**
 * Load that font for the preview, once per page. The terminal measures its cells and draws once, so it should wait
 * for `ready` before it opens, and has to be created again if the font arrives after that.
 */
export function loadGhosttyFont(): GhosttyFontLoad {
  if (current) return current;

  // Bold is in the same file as regular, italics are in one of their own. Either is worth drawing with.
  const files = ["", "italic "].map((style) =>
    Promise.resolve(document.fonts?.load(`${style}16px ${GHOSTTY_FONT_STACK}`) ?? []).then(
      (faces) => faces.length > 0,
      () => false
    )
  );
  const load: GhosttyFontLoad = {
    settled: false,
    files,
    ready: Promise.resolve(),
  };
  const over = Promise.all(files).then(() => {
    load.settled = true;
  });
  load.ready = Promise.race([over, new Promise((resolve) => setTimeout(resolve, FONT_WAIT_MS))]);
  current = load;
  return load;
}

/** Forget the load, so each test can have its own. */
export function resetGhosttyFont(): void {
  current = null;
}
