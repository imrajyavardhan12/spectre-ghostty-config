/**
 * The font Ghostty ships with: its default, and its backup for a font it can't find or a character a font lacks.
 * The page already serves it (see `app/layout.tsx`); `monospace` draws what that copy leaves out, such as box lines.
 */
export const GHOSTTY_FONT_STACK = '"JetBrains Mono", monospace';

/** How long a terminal waits for the font. Longer than a normal load, short enough not to look stuck. */
export const FONT_WAIT_MS = 2500;

export interface GhosttyFontLoad {
  /** Whether the load is over, one way or the other. */
  settled: boolean;
  /** Resolves to whether the font can be drawn with. Never rejects: the preview works without it. */
  loaded: Promise<boolean>;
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

  const request = document.fonts?.load(`16px ${GHOSTTY_FONT_STACK}`) ?? Promise.resolve([]);
  const load: GhosttyFontLoad = {
    settled: false,
    loaded: request.then(
      (faces) => faces.length > 0,
      () => false
    ),
    ready: Promise.resolve(),
  };
  const over = load.loaded.then(() => {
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
