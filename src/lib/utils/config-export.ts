import type { ConfigValues } from "@/lib/schema/types";
import { getConfigOption, isPathOption } from "@/lib/utils/config-options";
import {
  compareGhosttyVersions,
  getChoiceRemovedIn,
  getOptionKeyForTarget,
  isChoiceSupportedIn,
  isColorValueSupportedIn,
  isKnownGhosttyRelease,
  isOptionSupportedIn,
  isThemeValueSupportedIn,
} from "@/lib/ghostty-versions";
import { normalizePaletteEntries } from "@/lib/utils/palette";
import { GHOSTTY_COMPATIBILITY_VERSION } from "@/lib/compatibility";
import { SPECTRE_VERSION } from "@/lib/version";
import { containsConfigLineBreak } from "@/lib/security/config-value-safety";

function formatValue(key: string, value: unknown): string {
  const option = getConfigOption(key);

  if (value === null || value === undefined) return "";

  // Older saved state used "default" for an enum left to Ghostty. Where Ghostty itself has a
  // "default" choice (window-save-state), it is a value like any other.
  if (
    value === "default" &&
    option?.type === "enum" &&
    !option.options.some((choice) => choice.value === "default")
  ) {
    return "";
  }

  if (option?.type === "boolean") {
    return value ? "true" : "false";
  }

  if (typeof value === "string") {
    if (isPathOption(key) && value.startsWith("?")) {
      return value;
    }

    if (
      isPathOption(key) &&
      value.startsWith('"?') &&
      value.endsWith('"')
    ) {
      // Ghostty's file iterator removes one outer quote pair before the path
      // parser runs. Keep an inner pair so a leading ? remains a required-path
      // character instead of becoming the optional-file marker.
      return `"${value}"`;
    }

    // Ghostty trims spaces and tabs around a value, then removes one pair of outer quotes.
    if (/ |^\t|\t$|^"[\s\S]*"$/.test(value)) {
      return `"${value}"`;
    }
  }

  return String(value);
}

/** The `key = value` lines of one setting that the target release can't read. */
function newerValueLines(key: string, value: unknown, target: string): string[] {
  const option = getConfigOption(key);
  if (key === "theme") return isThemeValueSupportedIn(value, target) ? [] : [`${key} = ${value}`];
  // bold-color is a string option in Spectre, because Ghostty reads it as a color or `bright`.
  if (option?.type === "color" || key === "bold-color") {
    // macos-icon-screen-color holds a comma-separated list of colors.
    const colors = typeof value === "string" ? value.split(",") : [];
    return colors.every((color) => isColorValueSupportedIn(color, target)) ? [] : [`${key} = ${value}`];
  }
  if (option?.type === "palette" && Array.isArray(value)) {
    return value
      .filter((entry) => typeof entry === "string" && !isColorValueSupportedIn(entry.slice(entry.indexOf("=") + 1), target))
      .map((entry) => `${key} = ${entry}`);
  }
  return typeof value === "string" && !isChoiceSupportedIn(key, value, target) ? [`${key} = ${value}`] : [];
}

export function exportGhosttyConfig(
  config: ConfigValues,
  appliedTheme?: string | null,
  targetVersion?: string
): string {
  const unknownOptionCount = Object.keys(config).filter(
    (key) => !getConfigOption(key)
  ).length;
  // Newer-than-target options are named explicitly so the file fails loudly
  // instead of misbehaving silently on older Ghostty releases. Nothing is
  // dropped: Ghostty ignores unknown options and the user may upgrade.
  // Unknown (unverified) options keep their existing warning instead.
  const effectiveTarget = targetVersion && isKnownGhosttyRelease(targetVersion)
    ? targetVersion
    : undefined;
  const newerOptions = effectiveTarget
    ? Object.keys(config)
      .filter((key) => getConfigOption(key) && !isOptionSupportedIn(key, effectiveTarget))
      .sort()
    : [];
  // Offered values, built-in themes and color syntax added after the target release, such as
  // copy-on-select = both or background = rgb:ff/00/00.
  const newerValues = effectiveTarget
    ? Object.entries(config)
      // A value with a line break is omitted from the file, and must not be echoed into a comment either.
      .filter(([, value]) => !containsConfigLineBreak(value))
      .flatMap(([key, value]) => newerValueLines(key, value, effectiveTarget))
      .sort()
    : [];
  // Enum values Ghostty dropped by the target release, such as gtk-tabs-location = left.
  const removedValues = Object.entries(config)
    .filter(([key, value]) => {
      const removedIn = getChoiceRemovedIn(key, value);
      return removedIn && compareGhosttyVersions(effectiveTarget ?? GHOSTTY_COMPATIBILITY_VERSION, removedIn) >= 0;
    })
    .map(([key, value]) => `${key} = ${value}`)
    .sort();
  // Values with line breaks would inject extra config lines, so they are
  // omitted and counted instead of written. Share links reject them upstream;
  // this guards every other path into the store.
  const lineBreakKeys = Object.entries(config)
    .filter(([, value]) => containsConfigLineBreak(value))
    .map(([key]) => key)
    .sort();
  const lines: string[] = [
    `# Generated by Spectre v${SPECTRE_VERSION} - Ghostty Config Generator`,
    `# Spectre schema target: Ghostty ${GHOSTTY_COMPATIBILITY_VERSION}`,
  ];

  if (unknownOptionCount > 0) {
    lines.push(
      `# Warning: contains ${unknownOptionCount} ${unknownOptionCount === 1 ? "option" : "options"} outside this schema target; validate with your Ghostty build.`
    );
  }

  if (newerOptions.length > 0 && effectiveTarget) {
    lines.push(
      `# Warning: ${newerOptions.length} ${newerOptions.length === 1 ? "option requires" : "options require"} Ghostty newer than ${effectiveTarget}: ${newerOptions.join(", ")}.`
    );
  }

  if (newerValues.length > 0 && effectiveTarget) {
    lines.push(
      `# Warning: ${newerValues.length} ${newerValues.length === 1 ? "value requires" : "values require"} Ghostty newer than ${effectiveTarget}: ${newerValues.join(", ")}.`
    );
  }

  if (removedValues.length > 0) {
    lines.push(
      `# Warning: ${removedValues.length} ${removedValues.length === 1 ? "value is" : "values are"} no longer accepted by Ghostty ${effectiveTarget ?? GHOSTTY_COMPATIBILITY_VERSION}: ${removedValues.join(", ")}.`
    );
  }

  if (lineBreakKeys.length > 0) {
    lines.push(
      `# Warning: omitted ${lineBreakKeys.length} ${lineBreakKeys.length === 1 ? "option" : "options"} with line breaks in the value: ${lineBreakKeys.join(", ")}.`
    );
  }

  lines.push("# https://github.com/imrajyavardhan12/spectre-ghostty-config");

  if (appliedTheme) {
    lines.push(`# Theme: ${appliedTheme}`);
  }

  lines.push("");

  // Group options by category for organized output.
  const categories = new Map<string, string[]>();

  for (const [key, value] of Object.entries(config)) {
    if (containsConfigLineBreak(value)) continue;

    const option = getConfigOption(key);
    const category = option?.category || "other";
    // A rename leaves older releases knowing only the old key.
    const outKey = getOptionKeyForTarget(key, effectiveTarget ?? GHOSTTY_COMPATIBILITY_VERSION);

    if (!categories.has(category)) {
      categories.set(category, []);
    }

    if (Array.isArray(value)) {
      const items = key === "palette" ? normalizePaletteEntries(value as string[]) : value;
      for (const item of items) {
        categories.get(category)!.push(`${outKey} = ${formatValue(key, item)}`);
      }
    } else {
      categories.get(category)!.push(`${outKey} = ${formatValue(key, value)}`);
    }
  }

  for (const [category, configLines] of categories) {
    if (configLines.length > 0) {
      lines.push(`# ${category.charAt(0).toUpperCase() + category.slice(1)}`);
      lines.push(...configLines);
      lines.push("");
    }
  }

  return lines.join("\n");
}
