// Schema, luminance classification, and boundary validation for public/ghostty-themes.json.

import { isUnsafeConfigKey } from "@/lib/security/config-key-safety";
import { containsUnsafeValueCharacters } from "@/lib/security/config-value-safety";

export type ThemeAppearance = "dark" | "light";

export interface ThemeColors {
  background: string;
  foreground: string;
  cursorColor?: string;
  cursorText?: string;
  selectionBackground?: string;
  selectionForeground?: string;
  /** 16 ANSI color slots (#rrggbb or "" when omitted by the theme). */
  palette: string[];
}

export interface ThemeCatalogEntry extends ThemeColors {
  name: string;
  appearance: ThemeAppearance;
  /** Ghostty release that introduced this theme when newer than the previous release. */
  addedIn?: string;
}

export interface ThemeCatalog {
  version: 1;
  ghosttyVersion: string;
  themes: ThemeCatalogEntry[];
}

export const THEME_CATALOG_VERSION = 1 as const;
export const THEME_CATALOG_MAX_BYTES = 2 * 1024 * 1024;
export const THEME_CATALOG_MAX_THEMES = 5_000;

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;

/**
 * Derive a dark/light classification from a `#rrggbb` background color using
 * ITU-R BT.601 perceived luminance (`0.299R + 0.587G + 0.114B`).
 *
 * Ghostty theme files carry no explicit dark/light metadata; a luminance
 * strictly greater than 0.5 is treated as light, so mid-gray (`#808080`,
 * ~0.502) classifies as light while `#7f7f7f` (~0.498) classifies as dark.
 */
export function classifyThemeAppearance(backgroundHex: string): ThemeAppearance {
  if (!HEX_COLOR_RE.test(backgroundHex)) return "dark";
  const r = parseInt(backgroundHex.slice(1, 3), 16);
  const g = parseInt(backgroundHex.slice(3, 5), 16);
  const b = parseInt(backgroundHex.slice(5, 7), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.5 ? "light" : "dark";
}

function isHexColor(value: unknown): value is string {
  return typeof value === "string" && HEX_COLOR_RE.test(value);
}

function readOptionalHexColor(
  record: Record<string, unknown>,
  field: string,
  name: string
): string | undefined {
  const value = record[field];
  if (value === undefined) return undefined;
  if (!isHexColor(value)) {
    throw new Error(`Invalid ${field} for theme "${name}"`);
  }
  return value;
}

function parseEntry(raw: unknown, index: number): ThemeCatalogEntry {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`Invalid theme catalog entry at index ${index}`);
  }
  const record = raw as Record<string, unknown>;

  const name = record.name;
  if (
    typeof name !== "string" ||
    name.length === 0 ||
    name.length > 256 ||
    containsUnsafeValueCharacters(name) ||
    isUnsafeConfigKey(name)
  ) {
    throw new Error(`Invalid theme name at index ${index}`);
  }

  const appearance = record.appearance;
  if (appearance !== "dark" && appearance !== "light") {
    throw new Error(`Invalid appearance for theme "${name}"`);
  }

  if (!isHexColor(record.background) || !isHexColor(record.foreground)) {
    throw new Error(`Invalid background/foreground color for theme "${name}"`);
  }

  const palette = record.palette;
  if (
    !Array.isArray(palette) ||
    palette.length !== 16 ||
    !palette.every((slot) => slot === "" || isHexColor(slot))
  ) {
    throw new Error(`Invalid palette for theme "${name}"`);
  }

  const addedIn = record.addedIn;
  if (
    addedIn !== undefined &&
    (typeof addedIn !== "string" || addedIn.length === 0 || addedIn.length > 32 || containsUnsafeValueCharacters(addedIn))
  ) {
    throw new Error(`Invalid addedIn version for theme "${name}"`);
  }

  const entry: ThemeCatalogEntry = {
    name,
    appearance,
    background: record.background,
    foreground: record.foreground,
    palette: [...(palette as string[])],
  };

  const cursorColor = readOptionalHexColor(record, "cursorColor", name);
  const cursorText = readOptionalHexColor(record, "cursorText", name);
  const selectionBackground = readOptionalHexColor(record, "selectionBackground", name);
  const selectionForeground = readOptionalHexColor(record, "selectionForeground", name);
  if (cursorColor) entry.cursorColor = cursorColor;
  if (cursorText) entry.cursorText = cursorText;
  if (selectionBackground) entry.selectionBackground = selectionBackground;
  if (selectionForeground) entry.selectionForeground = selectionForeground;
  if (addedIn) entry.addedIn = addedIn;

  return entry;
}

/** Validate untrusted JSON loaded from `/ghostty-themes.json` at the read boundary. */
export function parseThemeCatalog(raw: unknown): ThemeCatalog {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Theme catalog must be a JSON object");
  }
  const record = raw as Record<string, unknown>;

  if (record.version !== THEME_CATALOG_VERSION) {
    throw new Error(`Unsupported theme catalog version: ${String(record.version)}`);
  }

  const ghosttyVersion = record.ghosttyVersion;
  if (
    typeof ghosttyVersion !== "string" ||
    ghosttyVersion.length === 0 ||
    ghosttyVersion.length > 32 ||
    containsUnsafeValueCharacters(ghosttyVersion)
  ) {
    throw new Error("Theme catalog is missing a valid ghosttyVersion");
  }

  const rawThemes = record.themes;
  if (!Array.isArray(rawThemes) || rawThemes.length === 0 || rawThemes.length > THEME_CATALOG_MAX_THEMES) {
    throw new Error("Theme catalog has an invalid themes list");
  }

  return {
    version: THEME_CATALOG_VERSION,
    ghosttyVersion,
    themes: rawThemes.map((entry, index) => parseEntry(entry, index)),
  };
}

/** Deterministic one-theme-per-line JSON format (compact bytes, clean diffs). */
export function serializeThemeCatalog(catalog: ThemeCatalog): string {
  const themeLines = catalog.themes.map((entry) => `    ${JSON.stringify(entry)}`);
  return (
    `{\n` +
    `  "version": ${catalog.version},\n` +
    `  "ghosttyVersion": ${JSON.stringify(catalog.ghosttyVersion)},\n` +
    `  "themes": [\n` +
    `${themeLines.join(",\n")}\n` +
    `  ]\n` +
    `}\n`
  );
}
