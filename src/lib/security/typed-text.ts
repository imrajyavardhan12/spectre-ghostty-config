// What a config makes Ghostty type into the terminal, and whether that could enter a command.
//
// The config may come from someone who wants to get past this. So text counts as harmless only when the
// whole of it is one key press, and anything that depends on how a Ghostty version reads a line counts
// against the config.

import { trimGhosttyColorText as trimSpaces } from "@/lib/utils/ghostty-color";
import { isValidWordChars, isValidZigString } from "@/lib/utils/word-chars";

/** Decodes Zig string escapes. Ghostty rejects or skips text it can't read; that is judged as it is written. */
function decodeEscapes(text: string): string {
  if (!isValidWordChars(text)) return text;
  return text.replace(/\\(?:x([0-9a-fA-F]{2})|u\{([0-9a-fA-F]+)\}|(.))/g, (_, byte, codepoint, name) => {
    if (name) return { n: "\n", r: "\r", t: "\t" }[name as string] ?? name;
    return String.fromCodePoint(parseInt(byte ?? codepoint, 16));
  });
}

/** Stands for text that isn't known here, such as the clipboard's. */
const UNKNOWN_TEXT = "?";
// An action is a whole palette `action`, where its name may have spaces around it, or follows the `=` of a keybind.
const TYPING_ACTION = /(?:^|=)\s*(text|csi|esc|cursor_key)\s*:([\s\S]*)$/;
// A config can set the title, so copying it and then pasting types what the config says.
const PASTING_ACTION =
  /(?:^|=)\s*(?:copy_title_to_clipboard|paste_from_(?:clipboard|selection)|write_(?:screen|scrollback|selection)_file\s*:\s*paste)/;

/** What an action or keybind sends to the program in the terminal, as if typed; empty when it sends nothing. */
function typedBy(action: string): string {
  const [, name, value] = TYPING_ACTION.exec(action) ?? [];
  if (name === "text") return decodeEscapes(value);
  if (name === "csi") return `\x1b[${value}`;
  if (name === "esc") return `\x1b${value}`;
  // Holds what to type in each of two modes, after their names.
  if (name === "cursor_key") return value;
  return PASTING_ACTION.test(action) ? UNKNOWN_TEXT : "";
}

// One key press, or a control character (a tmux prefix, say) and one key. Enter doesn't pass as that second
// key, in any of its spellings: Ctrl+P and Enter runs the last command again, and so does Ctrl+P and Alt+A in
// zsh. So of the Alt keys only those tmux uses after its prefix pass there. Esc and Enter is Alt+Enter.
const KEY_PRESS = new RegExp(
  "^(?:" +
    [
      String.raw`\x1b[\r\n]`,
      String.raw`\x1b\[\??\d*(?:;\d+){0,2}[A-Za-z~]`, // an arrow, a function key or a key code
      String.raw`\x1bO[A-Za-z]`,
      String.raw`\x1b[ -~]`,
      String.raw`[\x00-\x1f\x7f]?(?:` +
        [
          String.raw`[\x00-\x09\x0b\x0c\x0e\x10-\x1f\x7f]`,
          "[ -~]",
          String.raw`\x1b[0-9np]`,
          String.raw`\x1b\[(?:[1-9]|1\d|2[0-4])?(?:;\d+)?[A-HPQRSZ~]`,
          String.raw`\x1bO[A-HPQRS]`,
          String.raw`[^\x00-\x7f]+`,
        ].join("|") +
        ")?",
    ].join("|") +
    ")$"
);

/** Whether typing this could enter a command: it is more than one key press. */
export function spellsCommand(typed: string): boolean {
  return !KEY_PRESS.test(typed);
}

/** Enough of the chained text to judge it with another line; more than this is never one key press. */
const CHAINED_LENGTH = 64;

/**
 * The keybinds that type a command. A `chain=` line adds to the last keybind Ghostty accepted. Which one
 * that is depends on the version and on key tables, so chained text is judged with every keybind.
 */
export function findTypingKeybinds(keybinds: string[]): string[] {
  const lines = keybinds.map((line) => ({ line, typed: typedBy(line), isChain: /^\s*chain\s*=/.test(line) }));
  const allChained = lines.map(({ typed, isChain }) => (isChain ? typed : "")).join("");
  const chained = allChained.slice(0, CHAINED_LENGTH);
  let isChainRisky = allChained.length > CHAINED_LENGTH || spellsCommand(chained);

  const risky = new Set<string>();
  for (const { line, typed, isChain } of lines) {
    if (isChain) continue;
    // `unconsumed:` sends the pressed key too, and that key can be Enter.
    const isRisky = /^[^=]*unconsumed:/.test(line)
      ? typed + chained !== ""
      : typed !== "" && spellsCommand(typed + chained);
    if (!isRisky) continue;
    risky.add(line);
    if (chained !== "") isChainRisky = true;
  }
  return lines
    .filter(({ line, typed, isChain }) => (isChain ? typed !== "" && isChainRisky : risky.has(line)))
    .map(({ line }) => line);
}

export const trimAnySpace = (part: string) => part.trim();

const ESCAPE = /\\(?:[nrt\\'"]|x[0-9a-fA-F]{2}|u\{[0-9a-fA-F]+\})/y;

/** Reads a quoted value as Ghostty does: up to the next quote, whatever follows it. Null when it can't be read. */
function readQuoted(text: string): string | null {
  let end = 1;
  while (end < text.length && text[end] !== '"') end += text[end] === "\\" ? 2 : 1;
  const inner = text.slice(1, end);
  return isValidZigString(inner) ? decodeEscapes(inner) : null;
}

/**
 * Splits `name:value, name:"value"` the way Ghostty does (CommaSplitter.zig, parseAutoStruct), with quoted
 * values decoded. Null when it can't be read. Ghostty skips spaces and tabs around each part; a security check passes
 * `trimAnySpace` instead, so that it doesn't depend on that.
 */
export function parseFields(text: string, trim: (part: string) => string = trimSpaces): { name: string; value: string }[] | null {
  const fields: { name: string; value: string }[] = [];
  let start = 0;
  let quoted = false;

  for (let index = 0; index <= text.length; ) {
    const char = text[index];
    if (index === text.length || (char === "," && !quoted)) {
      if (quoted) return null;
      if (start === text.length) break;
      const field = text.slice(start, index);
      const colon = field.indexOf(":");
      if (colon === -1) return null;
      const value = trim(field.slice(colon + 1));
      const isQuoted = value.length >= 2 && value.startsWith('"') && value.endsWith('"');
      const read = isQuoted ? readQuoted(value) : value;
      if (read === null) return null;
      fields.push({ name: trim(field.slice(0, colon)), value: read });
      start = index + 1;
    } else if (char === "\\") {
      ESCAPE.lastIndex = index;
      const escape = ESCAPE.exec(text);
      if (!escape || !isValidWordChars(escape[0])) return null;
      index += escape[0].length;
      continue;
    } else if (char === '"') {
      quoted = !quoted;
    }
    index += 1;
  }
  return fields;
}

/** Whether a `command-palette-entry` types a command, whatever title it shows. */
export function isTypingPaletteEntry(entry: string): boolean {
  if (entry.trim() === "clear") return false;
  const fields = parseFields(entry, trimAnySpace);
  // Not a form this reads. Say so rather than let it pass.
  if (!fields) return true;
  return fields.some(({ name, value }) => name === "action" && spellsCommand(typedBy(value)));
}
