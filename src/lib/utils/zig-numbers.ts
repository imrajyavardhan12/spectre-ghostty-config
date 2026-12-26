// How Ghostty's Zig code reads numbers, for the options and keybind actions that take them.

const DECIMAL_INTEGER_PATTERN = /^[+-]?[0-9]+(?:_+[0-9]+)*$/;

/**
 * The integer `std.fmt.parseInt(T, text, 10)` reads, or null when it isn't one. Underscores may sit between
 * digits. The caller checks the range, which also rules out a minus on anything but zero for an unsigned type.
 */
export function parseZigDecimalInteger(text: string): bigint | null {
  if (!DECIMAL_INTEGER_PATTERN.test(text)) return null;
  const digits = BigInt(text.replace(/^[+-]/, "").replaceAll("_", ""));
  return text.startsWith("-") ? -digits : digits;
}

const DECIMAL_FLOAT_PATTERN = /^[+-]?(?:(?:\d+(?:\.\d*)?)|(?:\.\d+))(?:[eE][+-]?\d+)?$/;
const OTHER_FLOAT_PATTERN = /^[+-]?(?:inf|infinity|nan|0x(?:[0-9a-f]+(?:\.[0-9a-f]*)?|\.[0-9a-f]+)(?:p[+-]?\d+)?)$/i;

/**
 * Which kind of number `std.fmt.parseFloat` reads: a decimal, whose text without underscores JavaScript reads
 * too, or a hexadecimal, infinite or not-a-number form. Null when it is none of them.
 */
export function readZigFloat(text: string): { kind: "decimal"; text: string } | { kind: "other" } | null {
  // One underscore is allowed between digits.
  if (OTHER_FLOAT_PATTERN.test(text.replace(/(?<=[0-9a-f])_(?=[0-9a-f])/gi, ""))) return { kind: "other" };
  const digits = text.replace(/(?<=\d)_(?=\d)/g, "");
  return DECIMAL_FLOAT_PATTERN.test(digits) ? { kind: "decimal", text: digits } : null;
}
