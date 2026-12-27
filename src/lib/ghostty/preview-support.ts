/**
 * The settings whose effect the preview draws, each with what to know about seeing it, if anything.
 *
 * Reading a setting isn't enough: the web engine takes `cursor-text` and never draws it. e2e/preview-labels.spec.ts
 * compares the terminal's pixels for each of these, and GhosttyPreview.test.tsx fails when the preview starts reading
 * a setting that isn't here.
 */
const PREVIEWED_SETTINGS = new Map<string, string | null>([
  ["font-family", null],
  ["font-size", null],
  ["theme", "The preview shows Ghostty's built-in themes, not theme files."],
  ["background", null],
  ["foreground", null],
  ["background-opacity", null],
  ["selection-background", null],
  ["selection-foreground", null],
  ["cursor-color", null],
  ["cursor-style", "The preview draws a hollow block as a solid one."],
  ["cursor-style-blink", null],
  ["palette", "The preview uses colors 0 to 15."],
]);

export const PREVIEWED_SETTING_IDS = [...PREVIEWED_SETTINGS.keys()];

export function isShownInPreview(id: string): boolean {
  return PREVIEWED_SETTINGS.has(id);
}

export function getPreviewHint(id: string): string | null {
  return PREVIEWED_SETTINGS.get(id) ?? null;
}
