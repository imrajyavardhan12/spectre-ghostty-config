const MACOS_HINT = "Set the preview to macOS to see it.";
const LINUX_HINT = "Set the preview to Linux to see it.";

/**
 * The settings whose effect the preview draws, each with what to know about seeing it, if anything.
 *
 * Reading a setting isn't enough, the sample has to have something it changes. e2e/preview-labels.spec.ts compares
 * the window's pixels for each of these, and GhosttyPreview.test.tsx fails when the preview starts reading
 * a setting that isn't here.
 */
const PREVIEWED_SETTINGS = new Map<string, string | null>([
  ["font-family", null],
  ["font-family-bold", null],
  ["font-family-italic", null],
  ["font-family-bold-italic", null],
  ["font-style-bold", "Only false is shown. The preview doesn't look for a style by its name."],
  ["font-style-italic", "Only false is shown. The preview doesn't look for a style by its name."],
  ["font-style-bold-italic", "Only false is shown. The preview doesn't look for a style by its name."],
  ["font-synthetic-style", "It only matters for a font that doesn't come in bold or italic."],
  ["font-feature", "The preview's JetBrains Mono only has calt and frac. Fonts on your computer have all of theirs."],
  ["font-codepoint-map", "The sample has letters, numbers and common symbols."],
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
  ["font-shaping-break", "The cursor sits on a ligature, in the last line of the sample."],
  ["adjust-cell-width", null],
  ["adjust-cell-height", null],
  ["adjust-font-baseline", null],
  ["adjust-underline-position", null],
  ["adjust-underline-thickness", null],
  ["adjust-strikethrough-position", null],
  ["adjust-strikethrough-thickness", null],
  ["adjust-overline-position", "Use pixels. A percentage does nothing, because Ghostty starts from 0."],
  ["adjust-overline-thickness", null],
  ["adjust-cursor-thickness", "You only see it with a bar, underline or hollow block cursor."],
  ["adjust-cursor-height", "You don't see it with an underline cursor."],
  ["adjust-box-thickness", "A small preview leaves out the only box line, the one under the title."],
  ["title", null],
  ["window-padding-x", null],
  ["window-padding-y", null],
  ["window-padding-balance", "You only see it when the cells don't fill the preview exactly."],
  ["window-padding-color", "Look at the last line of the sample. Extend and Extend Always look the same there."],
  ["window-theme", "On macOS you only see it with the Native titlebar style."],
  ["window-decoration", "On macOS you only see None. On Linux, your desktop decides how Server looks."],
  ["window-title-font-family", null],
  ["window-subtitle", LINUX_HINT],
  ["window-titlebar-background", `${LINUX_HINT} It needs the Ghostty window theme.`],
  ["window-titlebar-foreground", `${LINUX_HINT} It needs the Ghostty window theme.`],
  ["macos-titlebar-style", MACOS_HINT],
  ["macos-titlebar-proxy-icon", `${MACOS_HINT} It needs the Native titlebar style.`],
  ["macos-window-buttons", MACOS_HINT],
  ["gtk-titlebar", LINUX_HINT],
  ["gtk-titlebar-style", LINUX_HINT],
  ["gtk-toolbar-style", LINUX_HINT],
]);

export const PREVIEWED_SETTING_IDS = [...PREVIEWED_SETTINGS.keys()];

export function isShownInPreview(id: string): boolean {
  return PREVIEWED_SETTINGS.has(id);
}

export function getPreviewHint(id: string): string | null {
  return PREVIEWED_SETTINGS.get(id) ?? null;
}
