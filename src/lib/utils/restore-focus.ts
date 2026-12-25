/** Marks elements that can take focus when the one that should get it back is gone or hidden. */
export type FocusFallback = "search" | "preview" | "import" | "applied-theme";

let restoring = false;

/** True while `restoreFocus` moves focus, so a tooltip can tell that from someone tabbing to its button. */
export const isRestoringFocus = () => restoring;

/**
 * Gives focus back to `target` or, if it was removed or is hidden, to the first element marked
 * `data-focus-fallback={fallback}` that can take it. Without this, focus falls to the top of the page.
 */
export function restoreFocus(target: HTMLElement | null, fallback: FocusFallback): void {
  const fallbacks = document.querySelectorAll<HTMLElement>(`[data-focus-fallback="${fallback}"]`);
  restoring = true;
  try {
    for (const element of [target, ...fallbacks]) {
      // The body is what "nothing has focus" looks like.
      if (!element || element === document.body) continue;
      element.focus({ preventScroll: true });
      if (document.activeElement === element) return;
    }
  } finally {
    restoring = false;
  }
}
