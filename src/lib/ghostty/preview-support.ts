/**
 * The settings whose effect the preview draws, each with what to know about seeing it, if anything.
 *
 * Reading a setting isn't enough, the sample has to have something it changes. e2e/preview-labels.spec.ts compares
 * the terminal's pixels for each of these, and GhosttyPreview.test.tsx fails when the preview starts reading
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
  ["cursor-text", null],
  ["cursor-opacity", null],
  ["cursor-style", null],
  ["cursor-style-blink", null],
  ["bold-color", null],
  ["faint-opacity", null],
  ["minimum-contrast", null],
  ["background-opacity-cells", "You only see it with a background opacity below 1."],
  ["search-foreground", null],
  ["search-background", null],
  ["search-selected-foreground", null],
  ["search-selected-background", null],
  ["palette", null],
  ["palette-generate", "It needs a theme or a palette color to start from."],
  ["palette-harmonious", "It only changes light themes, with the extended palette generated."],
]);

export const PREVIEWED_SETTING_IDS = [...PREVIEWED_SETTINGS.keys()];

export function isShownInPreview(id: string): boolean {
  return PREVIEWED_SETTINGS.has(id);
}

export function getPreviewHint(id: string): string | null {
  return PREVIEWED_SETTINGS.get(id) ?? null;
}
