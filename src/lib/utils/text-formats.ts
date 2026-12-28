// The options Spectre edits as text whose values have a format of their own in Ghostty, each checked the way
// Ghostty's Config.zig reads it. Nothing is trimmed unless Ghostty does it: a value with spaces is exported in
// quotes, and Ghostty reads the spaces inside them.

import { parseFields } from "@/lib/security/typed-text";
import { isGhosttyColorText, trimGhosttyColorText as trimSpaces } from "@/lib/utils/ghostty-color";
import { checkPaletteAction } from "@/lib/utils/palette-action";
import { readThemeValue } from "@/lib/utils/theme-value";
import { isValidWordChars, isValidZigString } from "@/lib/utils/word-chars";
import { parseZigDecimalInteger, parseZigInteger, readZigFloat } from "@/lib/utils/zig-numbers";

export interface TextProblems {
  errors: string[];
  /** What Spectre can't tell: Ghostty may read the value. */
  warnings: string[];
}

const TRUE_TOKENS = new Set(["1", "t", "T", "true"]);
const FALSE_TOKENS = new Set(["0", "f", "F", "false"]);

/** Ghostty's `parseBool`, or null when the text isn't one of its boolean spellings. */
export function parseGhosttyBoolean(text: string): boolean | null {
  if (TRUE_TOKENS.has(text)) return true;
  return FALSE_TOKENS.has(text) ? false : null;
}

const U21_MAX = 2 ** 21 - 1;
const U32_MAX = BigInt(2 ** 32 - 1);
const U64_MAX = (BigInt(1) << BigInt(64)) - BigInt(1);

function isBetween(value: bigint | null, min: bigint | number, max: bigint | number): boolean {
  return value !== null && value >= BigInt(min) && value <= BigInt(max);
}

/** Splits at the first `=`, without the spaces and tabs around each side; null without one. */
function splitAssignment(text: string): [name: string, value: string] | null {
  const equals = text.indexOf("=");
  return equals === -1 ? null : [trimSpaces(text.slice(0, equals)), trimSpaces(text.slice(equals + 1))];
}

/** The `name:value` fields of a value that may only hold these names; null when Ghostty can't read it. */
export function parseNamedFields(text: string, names: readonly string[]): { name: string; value: string }[] | null {
  const fields = parseFields(text);
  return fields?.every(({ name }) => names.includes(name)) ? fields : null;
}

type Check = (text: string) => string | null | TextProblems;

/** A check with one explanation for everything that is wrong. */
const format =
  (isValid: (text: string) => boolean, message: string): Check =>
  (text) =>
    isValid(text) ? null : message;

/** A comma-separated list of flags, each of which may start with `no-`, or one boolean for all of them. */
const flags = (...names: string[]): Check =>
  format(
    (text) =>
      parseGhosttyBoolean(text) !== null ||
      text.split(",").every((flag) => names.includes(trimSpaces(flag).replace(/^no-/, ""))),
    `Use ${names.length === 1 ? `${names[0]} or no-${names[0]}` : `a comma-separated list of ${names.join(", ")}, with no- in front to turn one off`}.`
  );

const padding = (sides: string): Check =>
  format((text) => {
    const parts = text.split(",");
    return parts.length <= 2 && parts.every((part) => isBetween(parseZigDecimalInteger(trimSpaces(part)), 0, U32_MAX));
  }, `Use one whole number of points, or two separated by a comma (${sides}).`);

const ESCAPE_MESSAGE = "A backslash must start an escape: \\\\ \\t \\n \\r \\' \\\" \\xNN or \\u{NNNN}.";

function isMetricModifier(text: string): boolean {
  if (text.endsWith("%")) return readZigFloat(text.slice(0, -1)) !== null;
  return isBetween(parseZigDecimalInteger(text), -(2 ** 31), 2 ** 31 - 1);
}

function isFontVariation(text: string): boolean {
  const [axis, value] = splitAssignment(text) ?? ["", ""];
  return new TextEncoder().encode(axis).length === 4 && readZigFloat(value) !== null;
}

const CODEPOINT = /^U\+([0-9A-Fa-f]+)$/;

function parseCodepoint(text: string): number | null {
  const digits = text.match(CODEPOINT)?.[1];
  const codepoint = digits === undefined ? NaN : parseInt(digits, 16);
  return codepoint <= U21_MAX ? codepoint : null;
}

/** `U+1234`, `U+1234-U+5678`, or several separated by commas. A list that ends with a range may end with a comma. */
function parseCodepointRanges(text: string): [first: number, last: number][] | null {
  if (text === "") return [];
  const ranges = text.split(",");
  if (ranges.length > 1 && trimSpaces(ranges[ranges.length - 1]) === "" && ranges[ranges.length - 2].includes("-")) ranges.pop();
  const parsed = ranges.map((range): [number, number] | null => {
    const ends = range.split("-").map((end) => parseCodepoint(trimSpaces(end)));
    const [first, last = first] = ends;
    return ends.length > 2 || first === null || last === null || first > last ? null : [first, last];
  });
  return parsed.every((range) => range !== null) ? parsed : null;
}

/** `U+2500-U+257F=Font Name`, or null when Ghostty can't read it. */
export function parseCodepointMapEntry(text: string): { ranges: [first: number, last: number][]; value: string } | null {
  const [codepoints, value] = splitAssignment(text) ?? [];
  const ranges = codepoints === undefined ? null : parseCodepointRanges(codepoints);
  return ranges && { ranges, value: value! };
}

/** A replacement that starts with `U+` must be a codepoint; anything else is text. */
function isClipboardReplacement(text: string): boolean {
  if (!text.startsWith("U+")) return true;
  const [, sign, digits] = text.slice(2).match(/^([+-]?)([0-9A-Fa-f]+(?:_+[0-9A-Fa-f]+)*)$/) ?? [];
  return digits !== undefined && parseInt(digits.replaceAll("_", ""), 16) <= (sign === "-" ? 0 : U21_MAX);
}

function isQuickTerminalSize(text: string): boolean {
  const sizes = text.split(",").map(trimSpaces);
  return (
    sizes.length <= 2 &&
    sizes.every((size) => {
      if (size.endsWith("px")) return isBetween(parseZigDecimalInteger(size.slice(0, -2)), 0, U32_MAX);
      const percentage = size.endsWith("%") ? readZigFloat(size.slice(0, -1)) : null;
      if (percentage?.kind === "decimal") return Math.fround(Number(percentage.text)) >= 0;
      // Hexadecimal or infinite; not-a-number passes Ghostty's check for a negative size.
      return percentage !== null && /^(?:[^-]|-nan|-0x[0.]+(?:p|%))/i.test(size);
    })
  );
}

const MODIFIER = /^(?:left_|right_|_)?(?:shift|ctrl|control|alt|opt|option|super|cmd|command)$/;

function isKeyRemap(text: string): boolean {
  const equals = text.indexOf("=");
  return equals !== -1 && MODIFIER.test(text.slice(0, equals)) && MODIFIER.test(text.slice(equals + 1));
}

function checkCommandPaletteEntry(text: string): string | null | TextProblems {
  if (text === "clear") return null;
  const fields = parseNamedFields(text, ["title", "description", "action"]) ?? [];
  const actions = fields.filter(({ name }) => name === "action").map(({ value }) => checkPaletteAction(value));
  if (actions.length === 0 || !fields.some(({ name }) => name === "title")) {
    return "Use title:My Action,action:new_window, and description:Text if you want one. Put double quotes around a part with a comma in it.";
  }
  return {
    errors: actions.flatMap((problem) => (problem && "error" in problem ? problem.error : [])),
    warnings: actions.flatMap((problem) => (problem && "warning" in problem ? problem.warning : [])),
  };
}

const CODEPOINTS_MESSAGE = "Start with codepoints such as U+2500 or U+2500-U+257F, separated by commas";

// Each entry is one type in Ghostty's Config.zig; ghostty-value-verdicts.test.ts compares them with Ghostty.
const FORMATS: [options: string[], check: Check][] = [
  [["selection-word-chars"], format(isValidWordChars, ESCAPE_MESSAGE)],
  [["input"], format(isValidZigString, ESCAPE_MESSAGE)],
  [
    ["scrollback-limit-lines"],
    format((text) => text === "unlimited" || isBetween(parseZigInteger(text), 0, U64_MAX), "Use a whole number or unlimited."),
  ],
  [["window-padding-x"], padding("left,right")],
  [["window-padding-y"], padding("top,bottom")],
  [["font-synthetic-style"], flags("bold", "italic", "bold-italic")],
  [["font-shaping-break"], flags("cursor")],
  [["freetype-load-flags"], flags("hinting", "force-autohint", "monochrome", "autohint", "light")],
  [["scroll-to-bottom"], flags("keystroke", "output")],
  [["split-preserve-zoom"], flags("navigation")],
  [["notify-on-command-finish-action"], flags("bell", "notify")],
  [["shell-integration-features"], flags("cursor", "sudo", "title", "ssh-env", "ssh-terminfo", "path")],
  [["vt-xt-checksum-extension"], flags("negate", "attributes", "trim", "undrawn", "full")],
  [["bell-features"], flags("system", "audio", "attention", "title", "border")],
  [["app-notifications"], flags("clipboard-copy", "config-reload")],
  [
    [
      "adjust-cell-width",
      "adjust-cell-height",
      "adjust-font-baseline",
      "adjust-underline-position",
      "adjust-underline-thickness",
      "adjust-strikethrough-position",
      "adjust-strikethrough-thickness",
      "adjust-overline-position",
      "adjust-overline-thickness",
      "adjust-cursor-thickness",
      "adjust-cursor-height",
      "adjust-box-thickness",
      "adjust-icon-height",
    ],
    format(isMetricModifier, "Use a whole number such as 2 or -1, or a percentage such as 10%."),
  ],
  [
    ["font-variation", "font-variation-bold", "font-variation-italic", "font-variation-bold-italic"],
    format(isFontVariation, "Use a four-letter axis and a number, such as wght=400. Add each axis on its own."),
  ],
  [
    ["font-codepoint-map"],
    format((text) => parseCodepointMapEntry(text) !== null, `${CODEPOINTS_MESSAGE}, then = and a font name.`),
  ],
  [
    ["clipboard-codepoint-map"],
    format((text) => {
      const entry = parseCodepointMapEntry(text);
      return entry !== null && isClipboardReplacement(entry.value);
    }, `${CODEPOINTS_MESSAGE}, then = and the replacement: text, or a codepoint such as U+002D.`),
  ],
  [["theme"], format((text) => readThemeValue(text) !== null, "For a light and a dark theme, use light:First Theme,dark:Second Theme.")],
  [
    ["background-blur"],
    format(
      (text) =>
        parseGhosttyBoolean(text) !== null ||
        ["macos-glass-regular", "macos-glass-clear"].includes(text) ||
        isBetween(parseZigInteger(text), 0, 255),
      "Use true, false, a whole number from 0 to 255, macos-glass-regular or macos-glass-clear."
    ),
  ],
  [
    ["bold-color"],
    format(
      (text) => text === "bright" || isGhosttyColorText(text),
      "Use bright, or a color such as #RRGGBB, rgb:RR/GG/BB, rgbi:0.0/0.5/1.0, or a named X11 color."
    ),
  ],
  // Ghostty 1.4.0 still takes an empty command after a prefix, and newer builds don't. It can't start a shell.
  [["command", "initial-command"], format((text) => !/^ *(?:(?:shell|direct): *)?$/.test(text), "Enter the command to run.")],
  [["env"], format((text) => text.includes("="), "Use NAME=value.")],
  [
    ["key-remap"],
    format(isKeyRemap, "Use one modifier=another without spaces, such as ctrl=super or left_alt=right_ctrl. The modifiers are shift, ctrl, alt and super."),
  ],
  [
    ["quick-terminal-size"],
    format(isQuickTerminalSize, "Use a percentage such as 20% or pixels such as 300px, or two of them separated by a comma."),
  ],
  [["command-palette-entry"], checkCommandPaletteEntry],
  [["link"], format(() => false, "Ghostty can't read this option yet.")],
];

const CHECKS = new Map(FORMATS.flatMap(([options, check]) => options.map((id) => [id, check] as const)));

/** Whether the option's text has a format of its own. */
export function hasTextFormat(id: string): boolean {
  return CHECKS.has(id);
}

/** What is wrong with one value of the option. Empty text just means unset. */
export function checkText(id: string, text: string): TextProblems {
  const problems = text === "" ? null : (CHECKS.get(id)?.(text) ?? null);
  if (problems === null) return { errors: [], warnings: [] };
  return typeof problems === "string" ? { errors: [problems], warnings: [] } : problems;
}
