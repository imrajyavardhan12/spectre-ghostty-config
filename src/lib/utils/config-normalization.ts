import type { ConfigValues } from "@/lib/schema/types";
import { isSafeConfigKey } from "@/lib/security/config-key-safety";
import {
  getConfigOption,
  getDefaultValue,
  isRepeatableOption,
  resolveRenamedKey,
} from "@/lib/utils/config-options";
import { normalizePaletteEntries } from "@/lib/utils/palette";
import { repairSavedKeybind, repairSavedPalette, repairSavedValue } from "@/lib/utils/saved-values";

export function createConfigValues(): ConfigValues {
  return Object.create(null) as ConfigValues;
}

function normalizeValue(key: string, value: unknown): unknown {
  if (key === "palette" && Array.isArray(value)) {
    return repairSavedPalette(normalizePaletteEntries(value as string[]));
  }

  // An option that grew from a boolean into an enum (window-padding-balance in
  // Ghostty 1.4) keeps true and false as choices, but saved state and older
  // share links hold real booleans.
  const option = getConfigOption(key);
  if (typeof value === "boolean" && option?.type === "enum" && option.options.some((choice) => choice.value === String(value))) {
    return String(value);
  }

  if (Array.isArray(value)) {
    return option?.type === "keybind" ? value.map((entry) => (typeof entry === "string" ? repairSavedKeybind(entry) : entry)) : [...value];
  }
  return repairSavedValue(option, value);
}

function valuesEqual(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => item === b[index]);
  }

  return a === b;
}

/**
 * Values that say "leave this to Ghostty", which a config expresses by not setting the option.
 * Equality with the default is deliberately not one of them: defaults differ between Ghostty
 * releases and platforms, so dropping an explicit choice could change what Ghostty does.
 */
function isUnset(key: string, value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (value === "") return getDefaultValue(key) === "";
  return Array.isArray(value) && value.length === 0 && isRepeatableOption(key);
}

/** The canonical form of a config: current option ids, normalized values, only what was explicitly set. */
export function normalizeConfigValues(config: ConfigValues): ConfigValues {
  const normalized = createConfigValues();

  for (const [rawKey, value] of Object.entries(config)) {
    if (!isSafeConfigKey(rawKey)) continue;

    const key = resolveRenamedKey(rawKey);
    const normalizedValue = normalizeValue(key, value);

    if (!isUnset(key, normalizedValue)) {
      normalized[key] = normalizedValue;
    }
  }

  return normalized;
}

/** True when two normalized configs hold the same keys and values. */
export function configValuesEqual(a: ConfigValues, b: ConfigValues): boolean {
  const aKeys = Object.keys(a);
  if (aKeys.length !== Object.keys(b).length) return false;

  return aKeys.every((key) => key in b && valuesEqual(a[key], b[key]));
}
