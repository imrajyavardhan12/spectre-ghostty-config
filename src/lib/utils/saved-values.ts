import type { ConfigOption } from "@/lib/schema/types";
import { isGhosttyColorText } from "@/lib/utils/ghostty-color";
import { findKeybindDelimiter } from "@/lib/utils/keybind-validation";
import { integerRange, validateConfigValue } from "@/lib/utils/config-validation";
import { parsePaletteEntry } from "@/lib/utils/palette";
import { hasTextFormat } from "@/lib/utils/text-formats";
import { repairWordChars } from "@/lib/utils/word-chars";

/**
 * Editors before 0.7.3 stored some values Ghostty rejects, in saved settings and in share links. A fraction
 * is dropped from a whole number, and stray backslashes become literal ones. A number the option can't hold
 * becomes undefined, which leaves the option unset: Ghostty was using its default for it, and moving it into
 * range could turn a -1 meant as "no limit" into a limit of 0. A 64-bit number JavaScript can't count
 * exactly is one Ghostty does read, so it stays, as the largest number that can be exported exactly.
 * Up to 0.7.3 most text fields took anything, so text Ghostty can't read becomes undefined too, except in a list,
 * whose editor shows what is wrong with each value. Presets stored padding as a number until June 2026; it becomes text.
 * Durations allowed a space before the unit, which Ghostty doesn't.
 */
export function repairSavedValue(option: ConfigOption | undefined, value: unknown): unknown {
  if (option?.type === "number" && typeof value === "number" && Number.isFinite(value)) {
    const range = integerRange(option);
    if (!range) return value;
    const whole = Math.trunc(value);
    const becameZero = whole === 0 && value !== 0;
    if (option.numberKind === "unsigned-integer" && whole > range.max && whole < 2 ** option.integerBits) return range.max;
    return becameZero || whole < range.min || whole > range.max ? undefined : whole;
  }
  if (option?.id === "selection-word-chars" && typeof value === "string") return repairWordChars(value);
  if (option?.type === "duration" && typeof value === "string") {
    const text = value.replace(/([0-9])\s+(?=[a-zµ])/g, "$1");
    return validateConfigValue(option, text).valid ? text : undefined;
  }
  if (option?.type === "string" && !option.repeatable && hasTextFormat(option.id) && ["string", "number", "boolean"].includes(typeof value)) {
    const text = String(value);
    return validateConfigValue(option, text).valid ? text : undefined;
  }
  return value;
}

/** Up to 0.8.0 the palette editor stored half-typed colors such as "#ff00". Ghostty skips those lines, so they go. */
export function repairSavedPalette(entries: string[]): string[] {
  return entries.filter((entry) => {
    const color = parsePaletteEntry(entry)?.color;
    return color !== undefined && isGhosttyColorText(color);
  });
}

/** Up to 0.7.3 the action picker offered `text` for the format Ghostty calls `plain`, and Ghostty rejects the line. */
export function repairSavedKeybind(entry: string): string {
  const action = findKeybindDelimiter(entry) + 1;
  return entry.slice(action) === "copy_to_clipboard:text" ? `${entry.slice(0, action)}copy_to_clipboard:plain` : entry;
}
