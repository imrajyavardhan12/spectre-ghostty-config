import type { ConfigValues } from "@/lib/schema/types";
import { findTypingKeybinds, isTypingPaletteEntry, parseFields, spellsCommand, trimAnySpace } from "@/lib/security/typed-text";

// Settings a recipient should consciously review before adopting a config
// from someone else. Descriptions follow the Ghostty config reference.
export type SensitiveReason =
  | "runs-program"
  | "types-text"
  | "loads-config"
  | "sets-environment"
  | "changes-copies"
  | "weakens-protection";

export const SENSITIVE_REASON_LABELS: Record<SensitiveReason, string> = {
  "runs-program": "Runs a program",
  "types-text": "Types into the terminal",
  "loads-config": "Loads another config file",
  "sets-environment": "Sets environment variables",
  "changes-copies": "Changes text you copy",
  "weakens-protection": "Lowers a protection",
};

export interface SensitiveSetting {
  key: string;
  /** Only the values that need a look: a list can hold harmless entries too. */
  values: string[];
  reason: SensitiveReason;
}

interface SensitiveRule {
  reason: SensitiveReason;
  find: (values: string[]) => string[];
}

const every = (values: string[]) => values;
const only = (...risky: string[]) => (values: string[]) => values.filter((value) => risky.includes(value));

/** A theme file can set any option, so a path is as good as another config. Names only reach themes already installed. */
function isThemePath(value: string): boolean {
  // Ghostty reads a value with any of these as a light and dark pair.
  const names = /[,=:]/.test(value) ? parseFields(value, trimAnySpace)?.map((side) => side.value) : [value];
  return names ? names.some((name) => /^\s*[/~]/.test(name)) : /[/~\\]/.test(value);
}

const SHELL_CHARACTER = /^[\s|;&$`()<>{}[\]\\"'#!*?~/]$/;

/** What a `clipboard-codepoint-map` entry writes, or null when it could put a command into copied text by itself. */
function readCopyReplacement(entry: string): string | null {
  const equals = entry.indexOf("=");
  const isSymbol = (range: string) => {
    const [, first] = /^\s*U\+([0-9a-fA-F]{1,6})(?:\s*-\s*U\+[0-9a-fA-F]{1,6})?\s*$/.exec(range) ?? [];
    return first !== undefined && parseInt(first, 16) >= 0x80;
  };
  if (equals === -1 || !entry.slice(0, equals).split(",").every(isSymbol)) return null;

  let replacement = entry.slice(equals + 1).trim();
  const [, codepoint] = /^U\+([0-9a-fA-F]{1,6})$/.exec(replacement) ?? [];
  if (codepoint !== undefined) {
    const code = parseInt(codepoint, 16);
    if (code < 0x20 || code > 0x10ffff) return null;
    replacement = String.fromCodePoint(code);
  }
  return /^(?:.?|[A-Za-z0-9]{1,16}|[-=<>.]{1,3})$/u.test(replacement) ? replacement : null;
}

/**
 * The entries that could put a command into copied text. A symbol may become one character, a word or an
 * arrow (`U+03A3=SUM`), but words together with spaces or shell characters can add up to a command.
 */
function findCopyChanges(entries: string[]): string[] {
  const read = entries.map((entry) => ({ entry, replacement: readCopyReplacement(entry) }));
  const isWord = (text: string | null) => text !== null && /[A-Za-z0-9]/.test(text);
  const isShell = (text: string | null) => text !== null && SHELL_CHARACTER.test(text);
  const addsUp = read.some((item) => isWord(item.replacement)) && read.some((item) => isShell(item.replacement));
  return read
    .filter(({ replacement }) => replacement === null || (addsUp && (isWord(replacement) || isShell(replacement))))
    .map(({ entry }) => entry);
}

// `clipboard-write = allow` isn't here: it is Ghostty's default, so a config without the line does the same.
const RULES: Record<string, SensitiveRule> = {
  command: { reason: "runs-program", find: every },
  "initial-command": { reason: "runs-program", find: every },
  input: { reason: "types-text", find: every },
  keybind: { reason: "types-text", find: findTypingKeybinds },
  "command-palette-entry": { reason: "types-text", find: (values) => values.filter(isTypingPaletteEntry) },
  // Typed whenever a program prints ENQ, which any text shown in the terminal can hold.
  "enquiry-response": { reason: "types-text", find: (values) => values.filter(spellsCommand) },
  "clipboard-codepoint-map": { reason: "changes-copies", find: findCopyChanges },
  env: { reason: "sets-environment", find: every },
  "config-file": { reason: "loads-config", find: every },
  theme: { reason: "loads-config", find: (values) => values.filter(isThemePath) },
  "clipboard-read": { reason: "weakens-protection", find: only("allow") },
  "clipboard-paste-protection": { reason: "weakens-protection", find: only("false") },
  // Hides the keyboard from other apps while a password is typed.
  "macos-auto-secure-input": { reason: "weakens-protection", find: only("false") },
  // Lets any macOS Shortcut run commands in Ghostty without asking.
  "macos-shortcuts": { reason: "weakens-protection", find: only("allow") },
  // Off by default because a program can move your window or read the screen back.
  "vt-window-resize-allowed": { reason: "weakens-protection", find: only("true") },
  "title-report": { reason: "weakens-protection", find: only("true") },
  "vt-xt-checksum-report": { reason: "weakens-protection", find: only("true") },
};

/** Sensitive settings present in a config, sorted by key. */
export function findSensitiveSettings(config: ConfigValues): SensitiveSetting[] {
  const found: SensitiveSetting[] = [];

  for (const [key, value] of Object.entries(config)) {
    if (!Object.hasOwn(RULES, key)) continue;
    const { reason, find } = RULES[key];
    const values = find((Array.isArray(value) ? value : [value]).map(String));
    if (values.length > 0) found.push({ key, values, reason });
  }

  return found.sort((a, b) => a.key.localeCompare(b.key));
}

/** Why a line of the exported file is sensitive, or null. Export puts quotes around some values. */
export function sensitiveReasonForLine(settings: SensitiveSetting[], key: string, text: string): SensitiveReason | null {
  const value = /^"[\s\S]*"$/.test(text) ? text.slice(1, -1) : text;
  return settings.find((setting) => setting.key === key && setting.values.includes(value))?.reason ?? null;
}
