import type { ConfigOption, NumberOption } from "@/lib/schema/types";
import { isGhosttyColorText, trimGhosttyColorText } from "@/lib/utils/ghostty-color";
import { checkText, hasTextFormat } from "@/lib/utils/text-formats";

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

const U64_MAX = (BigInt(1) << BigInt(64)) - BigInt(1);

function validateDurationValue(value: unknown): ConfigValidationResult {
  if (typeof value !== "string") {
    return invalid(["Enter a duration value."]);
  }

  // Ghostty skips ASCII whitespace before each number and at the end, but not between a number and its unit.
  const input = value.replace(/^[\t-\r ]+/, "").trimEnd();
  let rest = input;
  while (rest !== "") {
    const digits = rest.match(/^[0-9]+/)?.[0];
    rest = rest.slice(digits?.length ?? 0);
    if (!digits || rest.startsWith(".")) {
      return invalid(["Duration values must use whole numbers followed by units."]);
    }
    const significant = digits.replace(/^0+/, "");
    if (significant.length > 20 || BigInt(significant) > U64_MAX) {
      return invalid([`Use a number up to ${U64_MAX}.`]);
    }
    if (rest === "") {
      if (significant === "") break;
      return invalid(["A duration without a unit is only valid when it is exactly 0."]);
    }
    if (/^\s/.test(rest)) {
      return invalid([`Put the unit right after the number, such as ${digits}s.`]);
    }
    const unit = DURATION_UNITS.find((candidate) => rest.startsWith(candidate));
    if (!unit) {
      return invalid([`Unknown duration unit "${rest.match(/^\S+/)?.[0]}". ${DURATION_UNIT_MESSAGE}`]);
    }
    rest = rest.slice(unit.length).replace(/^[\t-\r ]+/, "");
  }

  return valid(input);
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
  const when = option.limitedOnReload ? " when it reloads the config" : "";

  if (option.min !== undefined && numericValue < option.min) {
    warnings.push(`Ghostty will clamp values below ${option.min} up to ${option.min}${when}.`);
  }

  if (option.max !== undefined && numericValue > option.max) {
    warnings.push(`Ghostty will clamp values above ${option.max} down to ${option.max}${when}.`);
  }

  return valid(numericValue, warnings);
}

function validateText(option: ConfigOption, value: unknown): ConfigValidationResult {
  if (!hasTextFormat(option.id)) return valid(value);
  if (typeof value !== "string") return invalid(["Enter text."]);
  const { errors, warnings } = checkText(option.id, value);
  return errors.length > 0 ? invalid(errors, warnings) : valid(value, warnings);
}

/** For an option that can be repeated, this checks one of its values. */
export function validateConfigValue(option: ConfigOption, value: unknown): ConfigValidationResult {
  switch (option.type) {
    case "string":
      return validateText(option, value);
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
