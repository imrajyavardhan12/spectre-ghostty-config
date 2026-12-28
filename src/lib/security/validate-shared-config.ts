// Runtime shape validation for decoded share URLs.
//
// `decodeConfig` in url-share.ts takes an LZString payload, runs JSON.parse
// on it, and returns the result typed as `ShareableConfig`. That trust
// boundary is the main XSS / prototype-pollution / DoS surface for the
// "shared configuration" feature: a crafted URL can hand us an object of
// arbitrary shape, and we later feed it into the Zustand store which
// re-renders every value via the input widgets.
//
// Today the widgets all coerce values to primitives on render (React
// escapes strings, numbers are formatted, switches/selects only accept
// well-defined unions), so a malicious payload does not directly produce
// HTML injection. But that's a property of the consumer, not the data
// format. This module enforces the shape explicitly so a future widget
// refactor can't accidentally widen the trust boundary.

import type { ConfigOption } from "@/lib/schema/types";
import { allOptions } from "@/data/ghostty-options";
import { validateConfigValue } from "@/lib/utils/config-validation";
import { resolveRenamedKey } from "@/lib/utils/config-options";
import { findKeybindDelimiter } from "@/lib/utils/keybind-validation";
import { repairSavedKeybind, repairSavedPalette, repairSavedValue } from "@/lib/utils/saved-values";
import { containsUnsafeValueCharacters } from "@/lib/security/config-value-safety";

/** Hard caps applied during validation. Generous enough for any realistic
 *  hand-crafted config, small enough to bound memory and render cost. */
export const SHARED_CONFIG_LIMITS = {
  maxKeys: 500,
  maxStringLength: 8192,
  maxArrayLength: 1024,
  maxThemeNameLength: 256,
} as const;

type ValidatedKey =
  | { kind: "ok"; key: string }
  | { kind: "drop"; key: string; reason: string };

interface ValidationContext {
  knownOptionsById: Map<string, ConfigOption>;
}

/**
 * Validate a raw value for a known config key. Returns the cleaned value,
 * or `null` if the value cannot be coerced into the expected shape and
 * should be dropped from the shared config.
 */
function validateValueForOption(
  option: ConfigOption,
  rawValue: unknown
): unknown | null {
  switch (option.type) {
    case "string": {
      if (option.repeatable) return validateRepeatableStringValue(rawValue);
      // Older presets put padding in links as a number, which the repair turns into text.
      const text = validateStringValue(typeof rawValue === "string" ? rawValue : repairSavedValue(option, rawValue));
      const cleaned = text === null ? null : repairSavedValue(option, text);
      // Text with a format of its own follows the editor's rules.
      return cleaned !== null && !validateConfigValue(option, cleaned).valid ? null : cleaned;
    }

    case "number":
      return validateValueUsingEditorRules(option, repairSavedValue(option, rawValue));

    case "boolean":
      if (typeof rawValue === "boolean") return rawValue;
      if (rawValue === "true") return true;
      if (rawValue === "false") return false;
      return null;

    case "enum":
      // Options that grew from a boolean into an enum keep older links' booleans.
      if (typeof rawValue === "boolean" && option.options.some((o) => o.value === String(rawValue))) {
        return String(rawValue);
      }
      if (typeof rawValue !== "string") return null;
      if (!option.options.some((o) => o.value === rawValue)) return null;
      return rawValue;

    case "color":
      return validateValueUsingEditorRules(option, rawValue);

    case "palette": {
      const entries = validateStringArray(rawValue, (entry) =>
        validatePaletteEntry(entry)
      );
      if (!entries || entries.length === 0) return entries;
      // Not reported unless none is left: Ghostty skips these lines, so the config does the same without them.
      const readable = repairSavedPalette(entries);
      return readable.length > 0 ? readable : null;
    }

    case "keybind":
      return validateStringArray(rawValue, (entry) =>
        validateKeybindEntry(entry)
      )?.map(repairSavedKeybind) ?? null;

    case "duration":
      return validateValueUsingEditorRules(option, repairSavedValue(option, rawValue));

    default:
      // Exhaustiveness check - if a new option type is added without
      // updating this switch, TypeScript will fail to compile.
      return null;
  }
}

function validateStringValue(rawValue: unknown): string | null {
  if (typeof rawValue !== "string") return null;
  if (rawValue.length > SHARED_CONFIG_LIMITS.maxStringLength) return null;
  return rawValue;
}

function validateRepeatableStringValue(rawValue: unknown): string | string[] | null {
  if (typeof rawValue === "string") {
    return validateStringValue(rawValue);
  }

  if (!Array.isArray(rawValue)) return null;
  if (rawValue.length > SHARED_CONFIG_LIMITS.maxArrayLength) return null;

  const cleaned: string[] = [];
  for (const entry of rawValue) {
    const cleanedEntry = validateStringValue(entry);
    if (cleanedEntry === null) return null;
    cleaned.push(cleanedEntry);
  }

  return cleaned;
}

function validateValueUsingEditorRules(
  option: ConfigOption,
  rawValue: unknown
): unknown | null {
  if (typeof rawValue === "string" && rawValue.length > SHARED_CONFIG_LIMITS.maxStringLength) {
    return null;
  }

  const validation = validateConfigValue(option, rawValue);
  if (!validation.valid) return null;

  return validation.normalizedValue ?? rawValue;
}

function validateStringArray(
  rawValue: unknown,
  validateEntry: (entry: string) => boolean
): string[] | null {
  let entries: unknown[];

  if (Array.isArray(rawValue)) {
    entries = rawValue;
  } else if (typeof rawValue === "string") {
    // Allow a single string to be promoted to a one-element array. This
    // matches how `parseGhosttyConfig` accepts a single repeatable value.
    entries = [rawValue];
  } else {
    return null;
  }

  if (entries.length > SHARED_CONFIG_LIMITS.maxArrayLength) return null;

  const cleaned: string[] = [];
  for (const entry of entries) {
    if (typeof entry !== "string") return null;
    if (entry.length > SHARED_CONFIG_LIMITS.maxStringLength) return null;
    if (!validateEntry(entry)) return null;
    cleaned.push(entry);
  }

  return cleaned;
}

function validatePaletteEntry(entry: string): boolean {
  // Ghostty accepts decimal, hex (0x), octal (0o), or binary (0b)
  // indices. The downstream `parsePaletteEntry` already validates this;
  // we just enforce a coarse shape so a garbage share URL doesn't
  // pollute the store before it reaches the editor.
  return /^(0|[1-9][0-9]*|0x[0-9a-f]+|0o[0-7]+|0b[01]+)=.+$/i.test(entry);
}

function isKeyTableClear(entry: string): boolean {
  const slashIndex = entry.indexOf("/");

  if (slashIndex <= 0) return false;
  if (slashIndex !== entry.length - 1) return false;

  const tableName = entry.slice(0, slashIndex);
  return !/[=+>]/.test(tableName);
}

function validateKeybindEntry(entry: string): boolean {
  // Ghostty accepts `keybind = clear` to clear all default bindings.
  if (entry === "clear") return true;

  // Ghostty 1.3 key tables can be cleared with `<table>/`, with no `=`.
  if (isKeyTableClear(entry)) return true;

  // For share URLs, keep this intentionally coarse: the editor validator
  // surfaces row-level keybind errors, while the trust boundary here only
  // needs to reject values that are not plausibly keybind-shaped. This avoids
  // dropping future Ghostty actions or older shared links with action names
  // Spectre does not know yet.
  // Binding the = key itself (`==new_tab`) puts an = first.
  const eq = findKeybindDelimiter(entry);
  return eq > 0 && eq !== entry.length - 1;
}

function validateKey(
  key: string,
  ctx: ValidationContext
): ValidatedKey {
  if (typeof key !== "string") {
    return { kind: "drop", key: String(key), reason: "non-string key" };
  }
  if (key.length > 256) {
    return { kind: "drop", key, reason: "key too long" };
  }
  // Reject anything that could touch the prototype chain or be a
  // constructor lookup. Config keys are always kebab-case ASCII.
  if (key === "__proto__" || key === "constructor" || key === "prototype") {
    return { kind: "drop", key, reason: "forbidden key" };
  }
  if (!ctx.knownOptionsById.has(key)) {
    return { kind: "drop", key, reason: "unknown option" };
  }
  return { kind: "ok", key };
}

/**
 * Validate and clean a decoded `ConfigValues`-shaped object.
 *
 * - Unknown keys are dropped (the store is the source of truth for which
 *   options exist; we don't want a share URL to seed keys the editor
 *   doesn't know how to render).
 * - Values that don't match the option's expected shape are dropped.
 * - All drops are recorded in `dropped` so the caller can surface them in
 *   the share-page UI if desired.
 *
 * The cleaned object is a fresh, plain object with no prototype links.
 */
export function validateSharedConfig(
  rawConfig: unknown
): {
  config: Record<string, unknown>;
  dropped: Array<{ key: string; reason: string }>;
} {
  const ctx: ValidationContext = {
    knownOptionsById: new Map(allOptions.map((o) => [o.id, o])),
  };

  if (rawConfig === null || typeof rawConfig !== "object" || Array.isArray(rawConfig)) {
    return { config: {}, dropped: [{ key: "<root>", reason: "config must be an object" }] };
  }

  const entries = Object.entries(rawConfig as Record<string, unknown>);
  if (entries.length > SHARED_CONFIG_LIMITS.maxKeys) {
    return {
      config: {},
      dropped: [{ key: "<root>", reason: `more than ${SHARED_CONFIG_LIMITS.maxKeys} keys` }],
    };
  }

  const config: Record<string, unknown> = Object.create(null);
  const dropped: Array<{ key: string; reason: string }> = [];

  for (const [shareKey, rawValue] of entries) {
    // Links made before Ghostty renamed an option carry the old key.
    const rawKey = typeof shareKey === "string" ? resolveRenamedKey(shareKey) : shareKey;
    const keyResult = validateKey(rawKey, ctx);
    if (keyResult.kind === "drop") {
      dropped.push({ key: keyResult.key, reason: keyResult.reason });
      continue;
    }

    // Checked before type rules so every option type is covered: a line
    // break in any value would become extra lines in the exported config.
    if (containsUnsafeValueCharacters(rawValue)) {
      dropped.push({ key: keyResult.key, reason: "control characters" });
      continue;
    }

    const option = ctx.knownOptionsById.get(keyResult.key)!;
    const cleaned = validateValueForOption(option, rawValue);
    if (cleaned === null) {
      dropped.push({ key: keyResult.key, reason: "invalid value shape" });
      continue;
    }

    config[keyResult.key] = cleaned;
  }

  return { config, dropped };
}

/**
 * Validate a theme name embedded in a share URL. The theme name is
 * rendered as text in the share page (safe), but it's also passed to the
 * config store and shown in the exported config comment, so we still
 * want to bound its length and reject control characters.
 */
export function validateSharedThemeName(rawTheme: unknown): string | null {
  if (typeof rawTheme !== "string") return null;
  if (rawTheme.length === 0) return null;
  if (rawTheme.length > SHARED_CONFIG_LIMITS.maxThemeNameLength) return null;
  // Disallow control characters and any character that could break out
  // of a quoted config comment. The exported theme comment is on its
  // own line so the risk is low, but the constraint is essentially
  // free.
  if (/[\x00-\x1f\x7f"\\]/.test(rawTheme)) return null;
  return rawTheme;
}
