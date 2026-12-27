import type { ConfigValues } from "@/lib/schema/types";
import { readThemeValue } from "@/lib/utils/theme-value";

/**
 * The theme name Ghostty would load for a `theme` value: empty when it names
 * none, null when the preview can't read it, as with a path to a theme file. A
 * `light:A,dark:B` pair gives the side for the current appearance.
 */
export function resolvePreviewThemeName(value: unknown, prefersDark: boolean): string | null {
  if (typeof value !== "string") return "";
  const name = readThemeValue(value)?.[prefersDark ? "dark" : "light"] ?? null;
  return name !== null && /^[/~]|\\/.test(name) ? null : name;
}

export type PreviewThemeStatus =
  | "none"
  | "loading"
  | "ready"
  /** Shown, but Ghostty only finds it where file names ignore case. */
  | "other-case"
  /** A theme file on disk. */
  | "unreadable"
  /** A name Ghostty doesn't bundle. */
  | "unknown"
  /** The themes didn't load. */
  | "failed";

export interface PreviewTheme {
  /** Theme colors as config values, to layer under the user's own colors. */
  themeConfig: ConfigValues | null;
  /** The theme being previewed (the side of a light/dark pair in use), by its built-in name when it has one. */
  themeName: string | null;
  status: PreviewThemeStatus;
}

/** What the preview says about the theme that is set, or null when it shows it and all is well. */
export function getPreviewThemeNotice({ status, themeName }: PreviewTheme): string | null {
  switch (status) {
    case "other-case":
      return `Showing Ghostty's built-in "${themeName}". On Linux, the name has to match exactly, unless you have a theme file of your own with this one.`;
    case "unreadable":
      return "Theme files on disk can't be previewed in the browser. Showing your other colors.";
    case "unknown":
      return `The preview can't show "${themeName}", because it isn't one of Ghostty's built-in themes. Showing your other colors.`;
    case "failed":
      return `Theme "${themeName}" couldn't be loaded for the preview. Showing your other colors.`;
    default:
      return null;
  }
}

/**
 * Layer a theme's colors under the user's config, as Ghostty does: explicit
 * color options win, and palette entries override the theme per index.
 */
export function mergePreviewTheme(config: ConfigValues, themeConfig: ConfigValues | null): ConfigValues {
  if (!themeConfig) return config;

  const merged: ConfigValues = { ...themeConfig, ...config };
  const themePalette = Array.isArray(themeConfig.palette) ? themeConfig.palette : [];
  const userPalette = Array.isArray(config.palette) ? config.palette : [];
  if (themePalette.length > 0 || userPalette.length > 0) {
    // Later entries win for the same index when the palette is mapped.
    merged.palette = [...themePalette, ...userPalette];
  }
  return merged;
}
