import type { ConfigOption, NumberOption } from "@/lib/schema/types";
import { isGhosttyColorText, trimGhosttyColorText } from "@/lib/utils/ghostty-color";
import { isValidWordChars } from "@/lib/utils/word-chars";

export interface ConfigValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  normalizedValue?: unknown;
}

const TERMINAL_RELATIVE_COLOR_OPTIONS = new Set([
  "cursor-color",
  "cursor-text",
  "selection-background",
  "selection-foreground",
  "search-background",
  "search-foreground",
  "search-selected-background",
  "search-selected-foreground",
]);
const COLOR_LIST_OPTIONS = new Set(["macos-icon-screen-color"]);
const TERMINAL_RELATIVE_COLORS = new Set([
  "cell-foreground",
  "cell-background",
]);
const DURATION_UNITS = ["ms", "us", "µs", "ns", "y", "w", "d", "h", "m", "s"] as const;
const DURATION_UNIT_MESSAGE = "Use y, w, d, h, m, s, ms, us, µs, or ns.";

function valid(normalizedValue?: unknown, warnings: string[] = []): ConfigValidationResult {
  return { valid: true, errors: [], warnings, normalizedValue };
}

function invalid(errors: string[], warnings: string[] = []): ConfigValidationResult {
  return { valid: false, errors, warnings };
}

const COLOR_FORMS_MESSAGE =
  "Use a hex color such as #RRGGBB, rgb:RR/GG/BB, rgbi:0.0/0.5/1.0, or a named X11 color.";

export function validateGhosttyColor(value: unknown): ConfigValidationResult {
  if (typeof value !== "string") {
    return invalid(["Enter a color value."]);
  }

  const trimmedValue = trimGhosttyColorText(value);
  if (trimmedValue === "") return valid("");
  if (isGhosttyColorText(trimmedValue)) return valid(trimmedValue);
  return invalid([COLOR_FORMS_MESSAGE]);
}

function validateColorValue(
  option: ConfigOption,
  value: unknown
): ConfigValidationResult {
  if (typeof value !== "string") {
    return invalid(["Enter a color value."]);
  }

  const trimmedValue = trimGhosttyColorText(value);
  if (trimmedValue === "") {
    return valid("");
  }

  if (COLOR_LIST_OPTIONS.has(option.id)) {
    // Ghostty skips empty tokens ("red,,blue"), but a token of only spaces ("red, ,blue") is invalid.
    const colors = trimmedValue.split(",").filter((token) => token !== "");
    if (
      colors.length > 0 &&
      colors.length <= 64 &&
      colors.every(isGhosttyColorText)
    ) {
      return valid(trimmedValue);
    }
    return invalid([
      "Use up to 64 comma-separated colors: hex such as #RRGGBB, rgb:RR/GG/BB, rgbi:0.0/0.5/1.0, or named X11 colors.",
    ]);
  }

  const colorValidation = validateGhosttyColor(trimmedValue);
  if (colorValidation.valid) return colorValidation;

  if (
    TERMINAL_RELATIVE_COLOR_OPTIONS.has(option.id) &&
    TERMINAL_RELATIVE_COLORS.has(trimmedValue)
  ) {
    return valid(trimmedValue);
  }

  return TERMINAL_RELATIVE_COLOR_OPTIONS.has(option.id)
    ? invalid([
        "Use a hex color such as #RRGGBB, rgb:RR/GG/BB, rgbi:0.0/0.5/1.0, a named X11 color, cell-foreground, or cell-background.",
      ])
    : colorValidation;
}

function readUnsignedInteger(input: string, startIndex: number) {
  let index = startIndex;
  while (index < input.length && /[0-9]/.test(input[index])) {
    index += 1;
  }

  if (index === startIndex) {
    return null;
  }

  return {
    value: Number(input.slice(startIndex, index)),
    nextIndex: index,
  };
}

function readDurationUnit(input: string, startIndex: number) {
  const remaining = input.slice(startIndex);
  const unit = DURATION_UNITS.find((candidate) => remaining.startsWith(candidate));

  if (!unit) {
    const unknownUnit = remaining.match(/^\S+/)?.[0] ?? remaining;
    return { unit: null, unknownUnit };
  }

  return {
    unit,
    nextIndex: startIndex + unit.length,
  };
}

function validateDurationValue(value: unknown): ConfigValidationResult {
  if (typeof value !== "string") {
    return invalid(["Enter a duration value."]);
  }

  const input = value.trim();
  if (input === "") {
    return valid("");
  }

  let index = 0;
  let sawPart = false;

  while (index < input.length) {
    while (index < input.length && /\s/.test(input[index])) {
      index += 1;
    }

    if (index >= input.length) break;

    const number = readUnsignedInteger(input, index);
    if (!number) {
      return invalid(["Duration values must use whole numbers followed by units."]);
    }

    index = number.nextIndex;

    if (input[index] === ".") {
      return invalid(["Duration values must use whole numbers followed by units."]);
    }

    while (index < input.length && /\s/.test(input[index])) {
      index += 1;
    }

    if (index >= input.length) {
      if (number.value === 0 && !sawPart) {
        return valid(input);
      }

      return invalid(["A duration without a unit is only valid when it is exactly 0."]);
    }

    const unit = readDurationUnit(input, index);
    if (!unit.unit) {
      return invalid([`Unknown duration unit "${unit.unknownUnit}". ${DURATION_UNIT_MESSAGE}`]);
    }

    index = unit.nextIndex;
    sawPart = true;
  }

  return sawPart ? valid(input) : invalid(["Enter a duration value."]);
}

/** The whole numbers an integer option's Zig type holds, as far as JavaScript counts exactly; null for floats. */
export function integerRange(option: NumberOption): { min: number; max: number } | null {
  if (option.numberKind === "float") return null;
  const signed = option.numberKind === "signed-integer";
  const max = Math.min(2 ** (signed ? option.integerBits - 1 : option.integerBits) - 1, Number.MAX_SAFE_INTEGER);
  return { min: signed ? Math.max(-max - 1, Number.MIN_SAFE_INTEGER) : 0, max };
}

function validateNumberValue(option: NumberOption, value: unknown): ConfigValidationResult {
  const numericValue = typeof value === "number"
    ? value
    : typeof value === "string" && value.trim() !== ""
      ? Number(value)
      : Number.NaN;

  if (!Number.isFinite(numericValue)) {
    return invalid(["Enter a valid number."]);
  }

  // Ghostty clamps a number its type can hold, but rejects the line for one it can't.
  const range = integerRange(option);
  if (range && (!Number.isInteger(numericValue) || numericValue < range.min || numericValue > range.max)) {
    return invalid([`Use a whole number from ${range.min} to ${range.max}.`]);
  }

  const warnings: string[] = [];

  if (option.min !== undefined && numericValue < option.min) {
    warnings.push(`Ghostty will clamp values below ${option.min} up to ${option.min}.`);
  }

  if (option.max !== undefined && numericValue > option.max) {
    warnings.push(`Ghostty will clamp values above ${option.max} down to ${option.max}.`);
  }

  return valid(numericValue, warnings);
}

// What Zig's `parseInt` with base 0 accepts: an optional sign (a minus only on zero when unsigned), a
// decimal, 0x, 0o or 0b number with underscores between digits, and no surrounding whitespace.
const INTEGER_PATTERN =
  /^[+-]?(?:0[xX][0-9a-fA-F]+(?:_+[0-9a-fA-F]+)*|0[oO][0-7]+(?:_+[0-7]+)*|0[bB][01]+(?:_+[01]+)*|[0-9]+(?:_+[0-9]+)*)$/;

/** The integer Zig reads from this text, or null when it isn't one. The caller checks the range. */
export function parseZigInteger(text: string): bigint | null {
  if (!INTEGER_PATTERN.test(text)) return null;
  // BigInt reads a prefixed number and a decimal with leading zeros the way Zig does.
  const digits = BigInt(text.replace(/^[+-]/, "").replaceAll("_", ""));
  return text.startsWith("-") ? -digits : digits;
}

// Options typed as Ghostty's `Limit`: a usize, or the exact word `unlimited`.
const LIMIT_STRING_OPTIONS = new Set(["scrollback-limit-lines"]);
const USIZE_MAX = (BigInt(1) << BigInt(64)) - BigInt(1);

/** Whether Ghostty's Limit parser takes this text; an empty value just means unset. */
export function isValidLimitText(text: string): boolean {
  if (text === "" || text === "unlimited") return true;
  const value = parseZigInteger(text);
  return value !== null && value >= BigInt(0) && value <= USIZE_MAX;
}

function validateLimitValue(value: unknown): ConfigValidationResult {
  if (typeof value !== "string") return invalid(["Enter a whole number or unlimited."]);
  return isValidLimitText(value) ? valid(value) : invalid(["Use a whole number or unlimited."]);
}

function validateWordCharsValue(value: unknown): ConfigValidationResult {
  return typeof value === "string" && isValidWordChars(value)
    ? valid(value)
    : invalid(["A backslash must start an escape: \\\\ \\t \\n \\r \\' \\\" \\xNN or \\u{NNNN}."]);
}

// Options typed as Ghostty's `WindowPadding`: one number for both sides, or two split at the first
// comma, with spaces and tabs around each. Each is read with Zig's `parseInt(u32, input, 10)`, so
// decimals are invalid, while a sign (a minus only on zero) and underscores between digits are fine.
export const PADDING_OPTIONS = new Set(["window-padding-x", "window-padding-y"]);
const PADDING_NUMBER_PATTERN = /^(?:\+?[0-9]+(?:_+[0-9]+)*|-0+(?:_+0+)*)$/;
const U32_MAX = 2 ** 32 - 1;

function isValidPaddingNumber(text: string): boolean {
  // Ghostty trims the same characters around a color.
  const digits = trimGhosttyColorText(text);
  return PADDING_NUMBER_PATTERN.test(digits) && Number(digits.replaceAll("_", "")) <= U32_MAX;
}

/** Whether Ghostty can read this text as a padding option's value; an empty value just means unset. */
export function isValidPaddingText(text: string): boolean {
  const parts = text.split(",");
  return text === "" || (parts.length <= 2 && parts.every(isValidPaddingNumber));
}

function validatePaddingValue(option: ConfigOption, value: unknown): ConfigValidationResult {
  const sides = option.id === "window-padding-x" ? "left,right" : "top,bottom";
  const message = `Use one whole number of points, or two separated by a comma (${sides}).`;
  return typeof value === "string" && isValidPaddingText(value) ? valid(value) : invalid([message]);
}

export function validateConfigValue(option: ConfigOption, value: unknown): ConfigValidationResult {
  switch (option.type) {
    case "string":
      if (option.id === "selection-word-chars") return validateWordCharsValue(value);
      if (LIMIT_STRING_OPTIONS.has(option.id)) return validateLimitValue(value);
      if (PADDING_OPTIONS.has(option.id)) return validatePaddingValue(option, value);
      return valid(value);
    case "color":
      return validateColorValue(option, value);
    case "duration":
      return validateDurationValue(value);
    case "number":
      return validateNumberValue(option, value);
    default:
      return valid(value);
  }
}

export function hasValidationErrors(result: ConfigValidationResult): boolean {
  return result.errors.length > 0;
}

export function hasValidationWarnings(result: ConfigValidationResult): boolean {
  return result.warnings.length > 0;
}
