import type { ConfigOption } from "@/lib/schema/types";
import { findKeybindDelimiter } from "@/lib/utils/keybind-validation";
import { integerRange, isValidPaddingText, PADDING_OPTIONS } from "@/lib/utils/config-validation";
import { repairWordChars } from "@/lib/utils/word-chars";

/**
 * Editors before 0.7.3 stored some values Ghostty rejects, in saved settings and in share links. A fraction
 * is dropped from a whole number, and stray backslashes become literal ones. A number the option can't hold
 * becomes undefined, which leaves the option unset: Ghostty was using its default for it, and moving it into
 * range could turn a -1 meant as "no limit" into a limit of 0. A 64-bit number JavaScript can't count
 * exactly is one Ghostty does read, so it stays, as the largest number that can be exported exactly.
 * Up to 0.7.3 the padding fields took any text and described it as "pixels or percentage", so a padding
 * Ghostty can't read becomes undefined too. Presets stored padding as a number until June 2026; it becomes text.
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
  if (option && PADDING_OPTIONS.has(option.id) && (typeof value === "string" || typeof value === "number")) {
    const text = String(value);
    return isValidPaddingText(text) ? text : undefined;
  }
  return value;
}

/** Up to 0.7.3 the action picker offered `text` for the format Ghostty calls `plain`, and Ghostty rejects the line. */
export function repairSavedKeybind(entry: string): string {
  const action = findKeybindDelimiter(entry) + 1;
  return entry.slice(action) === "copy_to_clipboard:text" ? `${entry.slice(0, action)}copy_to_clipboard:plain` : entry;
}
