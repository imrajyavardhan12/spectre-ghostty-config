// `selection-word-chars` is read with Zig string escapes, so a backslash always starts one.
const ESCAPE = /\\(?:[nrt\\'"]|x[0-9a-fA-F]{2}|u\{([0-9a-fA-F]+)\})/g;
const ESCAPE_OR_STRAY = /\\(?:[nrt\\'"]|x[0-9a-fA-F]{2}|u\{[0-9a-fA-F]+\})?/g;
const MAX_CODEPOINT = 0x10ffff;

/** Whether Ghostty can read this `selection-word-chars` value: no backslash is left once its escapes are gone. */
export function isValidWordChars(text: string): boolean {
  return !text
    .replace(ESCAPE, (escape, codepoint?: string) =>
      codepoint !== undefined && parseInt(codepoint, 16) > MAX_CODEPOINT ? escape : ""
    )
    .includes("\\");
}

/**
 * Up to 0.7.2 the field took any text and started out with `\|`, `\u003c` and `\u003e`, which Ghostty
 * rejects. Those become the characters they stood for; any other stray backslash becomes a literal one.
 */
export function repairWordChars(text: string): string {
  if (isValidWordChars(text)) return text;
  const restored = text.replace(/\\(\\|\||u003[ceCE])/g, (match, escaped: string) => {
    if (escaped === "\\") return match;
    if (escaped === "|") return "|";
    return escaped.toLowerCase() === "u003c" ? "<" : ">";
  });
  return restored.replace(ESCAPE_OR_STRAY, (escape) => (isValidWordChars(escape) ? escape : `\\${escape}`));
}
