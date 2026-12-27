// Ghostty's built-in themes, from the catalog Spectre generates and serves itself.

import type { ConfigValues } from "@/lib/schema/types";
import { parsePaletteEntry } from "@/lib/utils/palette";
import { toCssColor } from "@/lib/utils/ghostty-color";
import { parseThemeCatalog, type ThemeCatalogEntry, type ThemeColors } from "@/lib/utils/theme-catalog";

const CATALOG_URL = "/ghostty-themes.json";
/** A request that stalls must fail, or nobody could try again. */
const LOAD_TIMEOUT_MS = 30_000;

let pendingThemes: Promise<ThemeCatalogEntry[]> | null = null;

async function fetchThemes(): Promise<ThemeCatalogEntry[]> {
  const response = await fetch(CATALOG_URL, { signal: AbortSignal.timeout(LOAD_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`Couldn't load the themes (HTTP ${response.status})`);
  return parseThemeCatalog(await response.json()).themes;
}

/** Every built-in theme, sorted by name. Loaded once per page visit; a failed load can be tried again. */
export function loadThemes(): Promise<ThemeCatalogEntry[]> {
  pendingThemes ??= fetchThemes().catch((error: unknown) => {
    pendingThemes = null;
    throw error;
  });
  return pendingThemes;
}

/** Reads the colors of a Ghostty theme file, for the script that generates the catalog. */
export function parseThemeContent(content: string): ThemeColors {
  const lines = content.split("\n");
  const colors: ThemeColors = {
    background: "#000000",
    foreground: "#ffffff",
    palette: Array(16).fill(""),
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const equalsIndex = trimmed.indexOf("=");
    if (equalsIndex === -1) continue;

    const key = trimmed.slice(0, equalsIndex).trim();
    const value = trimmed.slice(equalsIndex + 1).trim();

    switch (key) {
      case "background":
        colors.background = toCssColor(value);
        break;
      case "foreground":
        colors.foreground = toCssColor(value);
        break;
      case "cursor-color":
        colors.cursorColor = toCssColor(value);
        break;
      case "cursor-text":
        colors.cursorText = toCssColor(value);
        break;
      case "selection-background":
        colors.selectionBackground = toCssColor(value);
        break;
      case "selection-foreground":
        colors.selectionForeground = toCssColor(value);
        break;
      case "palette": {
        const paletteEntry = parsePaletteEntry(value);
        if (paletteEntry && paletteEntry.index >= 0 && paletteEntry.index < 16) {
          colors.palette[paletteEntry.index] = toCssColor(paletteEntry.color);
        }
        break;
      }
    }
  }

  return colors;
}

/** The options a theme sets, as config values. */
export function themeToConfig(theme: ThemeColors): ConfigValues {
  const config: ConfigValues = {
    background: theme.background,
    foreground: theme.foreground,
  };
  if (theme.cursorColor) config["cursor-color"] = theme.cursorColor;
  if (theme.cursorText) config["cursor-text"] = theme.cursorText;
  if (theme.selectionBackground) config["selection-background"] = theme.selectionBackground;
  if (theme.selectionForeground) config["selection-foreground"] = theme.selectionForeground;

  const palette = theme.palette.flatMap((color, index) => (color ? `${index}=${color}` : []));
  if (palette.length > 0) config.palette = palette;
  return config;
}

/**
 * The built-in theme a name loads. Ghostty opens a file with that name, so on a disk that ignores case, as on
 * most Macs, `dracula` loads Dracula. The exact name wins.
 */
export function findTheme(themes: readonly ThemeCatalogEntry[], name: string): ThemeCatalogEntry | undefined {
  const lowered = name.toLowerCase();
  return themes.find((theme) => theme.name === name) ?? themes.find((theme) => theme.name.toLowerCase() === lowered);
}

/** Well-known themes the browser shows first. Each must be a built-in name. */
export const FEATURED_THEMES: readonly string[] = [
  "Dracula",
  "TokyoNight",
  "Catppuccin Mocha",
  "Nord",
  "Gruvbox Dark",
  "Atom One Dark",
  "iTerm2 Solarized Dark",
  "Rose Pine",
  "Kanagawa Wave",
  "Everforest Dark Hard",
  "GitHub Dark",
  "Monokai Soda",
];
