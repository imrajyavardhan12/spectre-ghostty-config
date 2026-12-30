import type { ConfigValues } from "@/lib/store/config-store";
import { GHOSTTY_FONT } from "@/lib/ghostty/preview-font";
import { parseCodepointMapEntry, parseGhosttyBoolean } from "@/lib/utils/text-formats";
import type { PreviewPlatform } from "./preview-window";

/**
 * Which font each character of the preview is drawn with, following `SharedGridSet.zig`, `Collection.zig` and
 * `CodepointResolver.zig` at the commit in compatibility.json.
 */
export interface PreviewFace {
  /** One CSS font family. */
  family: string;
  style: FaceStyle;
  /** Whether the browser may slant or thicken a font that doesn't come in this style. */
  canSynthesize: boolean;
  /** Its size, as a part of the font size. */
  scale: number;
}

/** What goes before the size in a CSS font. Undefined where the font is regular. */
export interface FaceStyle {
  slant?: "italic";
  weight?: string;
}

type Kind = "regular" | "bold" | "italic" | "bold-italic";

/** One of the four kinds of text, as a config sets it. */
interface KindSettings {
  /** CSS font families. */
  families: string[];
  canSynthesize: boolean;
  /** Drawn like regular text. */
  isOff: boolean;
}

interface CodepointMapping {
  ranges: [first: number, last: number][];
  /** A CSS font family, or null for an empty name, which no font has. */
  family: string | null;
}

export interface PreviewFonts {
  kinds: Record<Kind, KindSettings>;
  /** `font-codepoint-map`, the entries that win first. */
  mappings: CodepointMapping[];
  /** A CSS `font-feature-settings`. */
  features: string;
  /** The features fonts make ligatures with, and whether each is on. */
  ligatures: { calt: boolean; liga: boolean };
  /** Whether the character under the cursor is kept out of ligatures. */
  breaksAtCursor: boolean;
}

// Names that stand for a font of the system. Linux knows them too, but to macOS they are fonts it doesn't have.
const CSS_GENERIC_FONT_FAMILIES = new Set([
  "serif",
  "sans-serif",
  "monospace",
  "cursive",
  "fantasy",
  "system-ui",
  "ui-serif",
  "ui-sans-serif",
  "ui-monospace",
  "ui-rounded",
  "emoji",
  "math",
  "fangsong",
]);

export function formatCssFontFamily(family: string, platform: PreviewPlatform): string {
  const trimmed = family.trim();

  if (platform === "linux" && CSS_GENERIC_FONT_FAMILIES.has(trimmed.toLowerCase())) {
    return trimmed;
  }

  // Always quoted: a bare word such as "default" or "inherit" means something else to CSS, which then ignores the
  // whole font.
  return `"${trimmed.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/** The values of a setting that can be repeated. An empty one drops those before it. */
function readList(value: unknown): string[] {
  const texts = (Array.isArray(value) ? value : [value]).filter((text): text is string => typeof text === "string");
  return texts.slice(texts.findLastIndex((text) => text.trim() === "") + 1);
}

/** Flags such as `no-bold,italic`. They are all on unless turned off. */
function isFlagOn(value: unknown, flag: string): boolean {
  const text = String(value ?? "");
  const all = parseGhosttyBoolean(text);
  if (all !== null) return all;
  const last = text.split(",").map((part) => part.trim()).findLast((part) => part === flag || part === `no-${flag}`);
  return last !== `no-${flag}`;
}

const KIND_STYLES: Record<Kind, FaceStyle> = {
  regular: {},
  bold: { weight: "bold" },
  italic: { slant: "italic" },
  "bold-italic": { slant: "italic", weight: "bold" },
};

function resolveKind(config: ConfigValues, kind: Kind, platform: PreviewPlatform): KindSettings {
  const suffix = kind === "regular" ? "" : `-${kind}`;
  const own = readList(config[`font-family${suffix}`]);
  const regular = readList(config["font-family"]);
  return {
    // Ghostty copies the regular families to a kind that has none.
    families: (own.length > 0 ? own : regular).map((family) => formatCssFontFamily(family, platform)),
    canSynthesize: isFlagOn(config["font-synthetic-style"], kind),
    // The names of styles aren't read: a browser can't always tell whether a font has one.
    isOff: kind !== "regular" && String(config[`font-style-${kind}`]) === "false",
  };
}

const FEATURE = /^[ \t]*(?:([+-])|(?![ \t+-]))((?:["']*[^"']){4})(.*)$/;

/** One feature, such as `-calt`, `calt off` or `"ss01" = 2`, read as `Feature.fromReader` does. Null when it can't be. */
export function parseFontFeature(text: string): { tag: string; value: number } | null {
  const [, sign, quotedTag, rest] = FEATURE.exec(text) ?? [];
  if (quotedTag === undefined) return null;
  const tag = quotedTag.replace(/["']/g, "");
  if (sign) return /^[ \t"']*$/.test(rest) ? { tag, value: sign === "+" ? 1 : 0 } : null;

  const [, setting] = /^[ \t"'=]*(|\d+|on[ \t]*|off[ \t]*)$/i.exec(rest) ?? [];
  if (setting === undefined) return null;
  if (setting === "") return { tag, value: 1 };
  if (/^o/i.test(setting)) return { tag, value: /^on/i.test(setting) ? 1 : 0 };
  const value = Number(setting);
  return value < 2 ** 32 ? { tag, value } : null;
}

// On unless a config turns them off. Browsers do the same, except in text with letter spacing, which the preview uses
// to fit characters to their cells. There each has to be asked for, and "liga" still doesn't work in all of them.
const DEFAULT_FEATURES = ["liga", "clig", "calt"].map((tag) => ({ tag, value: 1 }));

function resolveFeatures(value: unknown): Pick<PreviewFonts, "features" | "ligatures"> {
  const own = readList(value).flatMap((text) => text.split(",").map(parseFontFeature));
  const features = [...DEFAULT_FEATURES, ...own]
    // CSS drops the whole list for a tag that isn't plain ASCII. No font has one.
    .filter((feature) => feature !== null)
    .filter(({ tag }) => /^[\x20-\x7e]{4}$/.test(tag));
  // Of a feature that is set twice, the last counts, in CSS too.
  const isOn = (asked: string) => features.findLast(({ tag }) => tag === asked)!.value !== 0;
  return {
    features: features.map(({ tag, value }) => `"${tag.replace(/\\/g, "\\\\")}" ${value}`).join(", "),
    ligatures: { calt: isOn("calt"), liga: isOn("liga") },
  };
}

/** The font settings of a config. Which fonts that comes down to depends on the computer: see `createFaceFinder`. */
export function resolvePreviewFonts(config: ConfigValues, platform: PreviewPlatform = "macos"): PreviewFonts {
  return {
    kinds: {
      regular: resolveKind(config, "regular", platform),
      bold: resolveKind(config, "bold", platform),
      italic: resolveKind(config, "italic", platform),
      "bold-italic": resolveKind(config, "bold-italic", platform),
    },
    mappings: readList(config["font-codepoint-map"])
      .map(parseCodepointMapEntry)
      .filter((entry) => entry !== null)
      .map(({ ranges, value }) => ({ ranges, family: value === "" ? null : formatCssFontFamily(value, platform) }))
      .reverse(),
    ...resolveFeatures(config["font-feature"]),
    breaksAtCursor: isFlagOn(config["font-shaping-break"], "cursor"),
  };
}

/** What a canvas can tell about the fonts on this computer. `preview-probe.ts` has the real one. */
export interface FontProbe {
  /** Whether the font is there and has this character. */
  hasCharacter: (family: string, character: string) => boolean;
  /** Whether the font comes in this style, without the browser making it up. Null when the browser hides that. */
  hasStyle: (family: string, style: FaceStyle) => boolean | null;
  measure: (family: string, style: FaceStyle) => FontProportions;
}

/** Lengths as parts of the font size. ASCII stands for its printable characters. */
export interface FontProportions {
  ascent: number;
  descent: number;
  xHeight: number;
  /** From the lowest to the highest point of all ASCII characters. */
  asciiHeight: number;
  /** Of the widest ASCII character. */
  width: number;
  isMonospaced: boolean;
  /** How wide its CJK characters are, or null when it has none. */
  ideographWidth: number | null;
}

/** `Collection.scaleFactor`: how much bigger a backup font is drawn, to look the same size as the main one. */
function getScale(main: FontProportions, backup: FontProportions): number {
  if (backup.ideographWidth !== null) {
    return (main.ideographWidth ?? Math.min(main.asciiHeight, 2 * main.width)) / backup.ideographWidth;
  }
  return backup.xHeight > 0 && main.xHeight > 0 ? main.xHeight / backup.xHeight : 1;
}

export interface FaceFinder {
  /** The font that decides the size of a cell. */
  main: FontProportions;
  /** The same font is the same object each time. */
  find: (cell: { text: string; bold: boolean; italic: boolean }) => PreviewFace;
}

export function createFaceFinder({ kinds, mappings }: PreviewFonts, probe: FontProbe): FaceFinder {
  // Ghostty doesn't take a font at all when it lacks the style.
  const findOwn = (kind: Kind): PreviewFace[] =>
    kinds[kind].families.flatMap((family) => {
      if (!probe.hasCharacter(family, "M")) return [];
      const style = KIND_STYLES[kind];
      const hasStyle = probe.hasStyle(family, style);
      return hasStyle === false ? [] : [{ family, style, canSynthesize: hasStyle === null, scale: 1 }];
    });
  const own = { regular: findOwn("regular"), bold: findOwn("bold"), italic: findOwn("italic"), "bold-italic": findOwn("bold-italic") };

  // `Collection.completeStyles`: a kind without a font gets a made-up style of the regular one, if there is any.
  const [regular] = own.regular;
  if (regular) {
    const synthesize = (kind: Kind, base: PreviewFace, change: FaceStyle): PreviewFace =>
      kinds[kind].canSynthesize ? { ...base, style: { ...base.style, ...change }, canSynthesize: true } : regular;
    const [bold] = own.bold;
    if (own.italic.length === 0) own.italic.push(synthesize("italic", regular, KIND_STYLES.italic));
    if (own.bold.length === 0) own.bold.push(synthesize("bold", regular, KIND_STYLES.bold));
    if (own["bold-italic"].length === 0) {
      own["bold-italic"].push(
        bold
          ? synthesize("bold-italic", bold, KIND_STYLES.italic)
          : synthesize("bold-italic", own.italic[0], KIND_STYLES.bold)
      );
    }
  }

  const builtInProportions = probe.measure(GHOSTTY_FONT, {});
  const main = regular ? probe.measure(regular.family, regular.style) : builtInProportions;
  // Ghostty's own font comes in every style, whatever the config says about those.
  const builtInScale = regular ? getScale(main, builtInProportions) : 1;
  const createBuiltIn = (kind: Kind): PreviewFace => ({
    family: GHOSTTY_FONT, style: KIND_STYLES[kind], canSynthesize: true, scale: builtInScale,
  });
  const builtIn = {
    regular: createBuiltIn("regular"), bold: createBuiltIn("bold"), italic: createBuiltIn("italic"), "bold-italic": createBuiltIn("bold-italic"),
  };

  const createMapped = (family: string): PreviewFace => ({
    family, style: {}, canSynthesize: false, scale: getScale(main, probe.measure(family, {})),
  });
  const mappedFaces = new Map<string, PreviewFace>();
  const findMapped = (character: string): PreviewFace | null => {
    const codepoint = character.codePointAt(0)!;
    // Only the last entry for a character counts, even if its font turns out not to have it.
    const family = mappings.find(({ ranges }) =>
      ranges.some(([first, last]) => first <= codepoint && codepoint <= last)
    )?.family;
    if (!family || !probe.hasCharacter(family, character)) return null;
    if (!mappedFaces.has(family)) mappedFaces.set(family, createMapped(family));
    return mappedFaces.get(family)!;
  };

  const found = new Map<string, PreviewFace>();
  return {
    main,
    find: ({ text, bold, italic }) => {
      const asked: Kind = bold ? (italic ? "bold-italic" : "bold") : italic ? "italic" : "regular";
      const kind = kinds[asked].isOff ? "regular" : asked;
      const key = `${kind} ${text}`;
      let face = found.get(key);
      if (!face) {
        face = findMapped(text) ?? own[kind].find(({ family }) => probe.hasCharacter(family, text)) ?? builtIn[kind];
        found.set(key, face);
      }
      return face;
    },
  };
}
