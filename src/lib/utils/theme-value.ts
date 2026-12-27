import { parseFields } from "@/lib/security/typed-text";
import { trimGhosttyColorText as trimSpaces } from "@/lib/utils/ghostty-color";

/** The theme names of a `theme` value, read as Ghostty's `Theme.parseCLI` does; null when Ghostty rejects it. */
export function readThemeValue(text: string): { light: string; dark: string } | null {
  // Any of these makes it a light and dark pair, which needs both sides. A repeated side replaces the first.
  if (!/[,=:]/.test(text)) return { light: trimSpaces(text), dark: trimSpaces(text) };

  const sides = new Map(parseFields(text)?.map(({ name, value }) => [name, value]));
  const light = sides.get("light");
  const dark = sides.get("dark");
  return sides.size === 2 && light !== undefined && dark !== undefined ? { light, dark } : null;
}
