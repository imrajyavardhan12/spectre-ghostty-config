import type { ConfigValues, NumberOption } from "@/lib/schema/types";
import {
  isSafeConfigKey,
  isUnsafeConfigKey,
} from "@/lib/security/config-key-safety";
import {
  getConfigOption,
  isPathOption,
  isRepeatableOption,
  resolveRenamedKey,
} from "@/lib/utils/config-options";
import {
  createConfigValues,
  normalizeConfigValues,
} from "@/lib/utils/config-normalization";
import {
  parseZigInteger,
  validateConfigValue,
  validateGhosttyColor,
} from "@/lib/utils/config-validation";
import { getChoiceRemovedIn, shortGhosttyVersion } from "@/lib/ghostty-versions";
import { parsePaletteEntryDetailed } from "@/lib/utils/palette";
import { validateImportedKeybind } from "@/lib/utils/keybind-validation";

export type ImportInstructionDisposition =
  | "retained"
  | "overridden"
  | "reset"
  | "ignored"
  | "invalid";

export interface ImportInstruction {
  lineNumber: number;
  key: string;
  rawValue: string;
  normalizedValue?: unknown;
  disposition: ImportInstructionDisposition;
  known: boolean;
}

export type ImportDiagnosticCode =
  | "malformed-line"
  | "invalid-boolean"
  | "invalid-number"
  | "invalid-limit"
  | "invalid-escape"
  | "invalid-padding"
  | "unsupported-number-form"
  | "unsupported-number-range"
  | "number-out-of-range"
  | "empty-key"
  | "unknown-option"
  | "unsafe-option-name"
  | "duplicate-overridden"
  | "reset-cleared-value"
  | "explicit-reset"
  | "quoted-empty-path-ignored"
  | "palette-missing-separator"
  | "invalid-palette-index"
  | "empty-palette-color"
  | "invalid-palette-color"
  | "invalid-keybind"
  | "keybind-warning"
  | "keybind-runtime-dependent"
  | "config-file-not-resolved"
  | "invalid-enum"
  | "removed-choice"
  | "invalid-color"
  | "invalid-duration";

export interface ImportDiagnostic {
  code: ImportDiagnosticCode;
  severity: "error" | "warning" | "info";
  lineNumber: number;
  key?: string;
  rawValue?: string;
  message: string;
  relatedLineNumbers?: number[];
}

interface UnknownOptionOccurrences {
  retainedInstructionIndex: number;
  overriddenLineNumbers: number[];
}

export interface ImportAnalysis {
  candidateConfig: ConfigValues;
  normalizedConfig: ConfigValues;
  instructions: ImportInstruction[];
  diagnostics: ImportDiagnostic[];
  summary: {
    acceptedInstructionCount: number;
    effectiveInstructionCount: number;
    skippedLineCount: number;
    resultingSettingCount: number;
  };
  hasMeaningfulInstruction: boolean;
}

function stripDoubleQuotes(value: string): string {
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1);
  }

  return value;
}

function stripMatchingQuotes(value: string): string {
  if (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'")))
  ) {
    return value.slice(1, -1);
  }

  return value;
}

type ParsedPathValue =
  | { kind: "reset" }
  | { kind: "ignore" }
  | { kind: "value"; value: string };

function parsePathValue(rawValue: string): ParsedPathValue {
  if (rawValue === "") {
    return { kind: "reset" };
  }

  if (rawValue.startsWith("?")) {
    const path = stripDoubleQuotes(rawValue.slice(1));
    return path.length === 0
      ? { kind: "ignore" }
      : { kind: "value", value: `?${path}` };
  }

  const unquoted = stripDoubleQuotes(rawValue);
  if (unquoted.length === 0) {
    return { kind: "ignore" };
  }

  return {
    kind: "value",
    value: unquoted.startsWith("?") ? `"${unquoted}"` : unquoted,
  };
}

function appendValue(
  config: ConfigValues,
  key: string,
  value: string,
  alwaysArray = true
) {
  const existing = config[key];

  if (Array.isArray(existing)) {
    existing.push(value);
  } else if (existing !== undefined) {
    config[key] = [existing, value];
  } else {
    config[key] = alwaysArray ? [value] : value;
  }
}

const TRUE_BOOLEAN_TOKENS = new Set(["1", "t", "T", "true"]);
const FALSE_BOOLEAN_TOKENS = new Set(["0", "f", "F", "false"]);
// Ghostty's Limit type also takes the word `unlimited`.
const UNLIMITED_NUMBER_OPTIONS = new Set(["scrollback-limit-bytes", "clipboard-write-limit-bytes"]);

const FLOAT_PATTERN = /^[+-]?(?:(?:\d+(?:\.\d*)?)|(?:\.\d+))(?:[eE][+-]?\d+)?$/;
// Float forms Ghostty reads that the editor has no way to show.
const UNSUPPORTED_FLOAT_PATTERN = /^[+-]?(?:inf|infinity|nan|0x[0-9a-f]+(?:\.[0-9a-f]*)?(?:p[+-]?\d+)?)$/i;
// Enums Ghostty also reads as a boolean, in any of its boolean spellings.
const BOOLEAN_ENUM_OPTIONS = new Set(["window-decoration", "cursor-style-blink"]);
// Two names Ghostty gives the same position.
const CENTER_ALIAS = { key: "background-image-position", from: "center-center", to: "center" };

function parseBoolean(value: string): boolean | null {
  if (TRUE_BOOLEAN_TOKENS.has(value)) return true;
  if (FALSE_BOOLEAN_TOKENS.has(value)) return false;
  return null;
}

/** The choice a value names, for the few that Ghostty lets you spell more than one way. */
function parseEnumChoice(key: string, value: string): string {
  if (key === CENTER_ALIAS.key && value === CENTER_ALIAS.from) return CENTER_ALIAS.to;
  const parsed = BOOLEAN_ENUM_OPTIONS.has(key) ? parseBoolean(value) : null;
  return parsed === null ? value : String(parsed);
}

type NumberParseResult =
  | { status: "valid"; value: number }
  | { status: "invalid" }
  | { status: "unsupported-form" }
  | { status: "unsupported-range" };

function parseInteger(
  value: string,
  signed: boolean,
  bits: 8 | 16 | 32 | 64
): NumberParseResult {
  const parsed = parseZigInteger(value);
  if (parsed === null) return { status: "invalid" };

  const zero = BigInt(0);
  const one = BigInt(1);
  const width = BigInt(bits);
  const typeMin = signed ? -(one << (width - one)) : zero;
  const typeMax = signed
    ? (one << (width - one)) - one
    : (one << width) - one;
  if (parsed < typeMin || parsed > typeMax) {
    return { status: "invalid" };
  }
  if (parsed < BigInt(Number.MIN_SAFE_INTEGER) || parsed > BigInt(Number.MAX_SAFE_INTEGER)) {
    return { status: "unsupported-range" };
  }
  return { status: "valid", value: Number(parsed) };
}

function isValidMouseScrollMultiplier(value: string): boolean {
  const entries = value.split(",");
  if (entries.length === 0 || entries.some((entry) => entry.trim() === "")) {
    return false;
  }

  return entries.every((entry) => {
    const separator = entry.indexOf(":");
    if (separator <= 0) return false;
    const key = entry.slice(0, separator).trim();
    const rawNumber = entry.slice(separator + 1).trim();
    if (key !== "precision" && key !== "discrete") return false;
    if (!FLOAT_PATTERN.test(rawNumber)) return false;
    return Number.isFinite(Number(rawNumber));
  });
}

function parseNumber(option: NumberOption, value: string): NumberParseResult {
  if (option.numberKind === "float") {
    if (UNSUPPORTED_FLOAT_PATTERN.test(value)) return { status: "unsupported-form" };
    // Ghostty allows an underscore between digits.
    const text = value.replace(/(?<=\d)_(?=\d)/g, "");
    if (!FLOAT_PATTERN.test(text)) return { status: "invalid" };
    const parsed = Number(text);
    if (!Number.isFinite(parsed)) return { status: "invalid" };
    if (option.floatBits === 32 && !Number.isFinite(Math.fround(parsed))) {
      return { status: "invalid" };
    }
    // Keep the user's finite decimal value for stable re-export. Ghostty will
    // apply f32 rounding internally for f32-backed options.
    return { status: "valid", value: parsed };
  }

  return parseInteger(
    value,
    option.numberKind === "signed-integer",
    option.integerBits
  );
}

function invalidInstruction(
  lineNumber: number,
  key: string,
  rawValue: string,
  known = true
): ImportInstruction {
  return {
    lineNumber,
    key,
    rawValue,
    disposition: "invalid",
    known,
  };
}

export function analyzeGhosttyConfig(configString: string): ImportAnalysis {
  const candidateConfig = createConfigValues();
  const instructions: ImportInstruction[] = [];
  const diagnostics: ImportDiagnostic[] = [];
  const unknownOptions = new Map<string, UnknownOptionOccurrences>();
  const lines = configString.split("\n");

  lines.forEach((line, index) => {
    const lineNumber = index + 1;
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith("#")) {
      return;
    }

    const equalsIndex = trimmed.indexOf("=");
    if (equalsIndex === -1) {
      diagnostics.push({
        code: "malformed-line",
        severity: "warning",
        lineNumber,
        message: "Expected key = value syntax.",
      });
      return;
    }

    // Ghostty still reads a renamed key, so a config written for an older
    // release is read as the option's current id.
    const key = resolveRenamedKey(trimmed.slice(0, equalsIndex).trim());
    const rawValue = trimmed.slice(equalsIndex + 1).trim();

    if (key === "") {
      instructions.push(invalidInstruction(lineNumber, key, rawValue, false));
      diagnostics.push({
        code: "empty-key",
        severity: "error",
        lineNumber,
        message: "Enter an option name before =.",
      });
      return;
    }

    const option = getConfigOption(key);

    if (!option && !isSafeConfigKey(key)) {
      instructions.push(invalidInstruction(lineNumber, key, rawValue, false));
      diagnostics.push({
        code: "unsafe-option-name",
        severity: "error",
        lineNumber,
        key,
        message: isUnsafeConfigKey(key)
          ? "This option name is reserved and cannot be imported safely."
          : "Use a lowercase Ghostty option name containing letters, numbers, and single hyphens.",
      });
      return;
    }

    if (!option) {
      const value = stripMatchingQuotes(rawValue);
      candidateConfig[key] = value;

      const previous = unknownOptions.get(key);
      if (previous) {
        const overridden = instructions[previous.retainedInstructionIndex];
        overridden.disposition = "overridden";
        previous.overriddenLineNumbers.push(overridden.lineNumber);
      }

      const retainedInstructionIndex = instructions.length;
      instructions.push({
        lineNumber,
        key,
        rawValue,
        normalizedValue: value,
        disposition: "retained",
        known: false,
      });

      if (previous) {
        previous.retainedInstructionIndex = retainedInstructionIndex;
      } else {
        unknownOptions.set(key, {
          retainedInstructionIndex,
          overriddenLineNumbers: [],
        });
      }

      return;
    }

    // Ghostty's config-file iterator removes one pair of outer double quotes
    // before dispatching a known value to the generic field parser. The field
    // parser then treats the resulting empty string as a default reset.
    const fileValue = stripDoubleQuotes(rawValue);
    const parsedPathValue = isPathOption(key)
      ? parsePathValue(fileValue)
      : null;

    if (fileValue === "" || parsedPathValue?.kind === "reset") {
      delete candidateConfig[key];
      instructions.push({
        lineNumber,
        key,
        rawValue,
        disposition: "reset",
        known: true,
      });
      return;
    }

    if (parsedPathValue?.kind === "ignore") {
      instructions.push({
        lineNumber,
        key,
        rawValue,
        disposition: "ignored",
        known: true,
      });
      diagnostics.push({
        code: "quoted-empty-path-ignored",
        severity: "info",
        lineNumber,
        key,
        rawValue,
        message:
          "This path is empty after quote and optional-marker parsing, so Ghostty ignores it without resetting earlier paths.",
      });
      return;
    }

    const value = parsedPathValue?.kind === "value"
      ? parsedPathValue.value
      : fileValue;
    let normalizedValue: unknown = value;
    const rejectValue = (
      code: ImportDiagnosticCode,
      message: string
    ) => {
      instructions.push(invalidInstruction(lineNumber, key, rawValue));
      diagnostics.push({
        code,
        severity: "error",
        lineNumber,
        key,
        rawValue,
        message,
      });
    };

    switch (option.type) {
      case "boolean": {
        const parsed = parseBoolean(value);
        if (parsed === null) {
          rejectValue(
            "invalid-boolean",
            "Use 1, 0, t, T, f, F, true, or false."
          );
          return;
        }
        normalizedValue = parsed;
        candidateConfig[key] = parsed;
        break;
      }
      case "number": {
        if (key === "mouse-scroll-multiplier" && value.includes(":")) {
          if (isValidMouseScrollMultiplier(value)) {
            rejectValue(
              "unsupported-number-form",
              "This value is valid in Ghostty, but Spectre cannot yet represent separate precision and discrete multipliers."
            );
          } else {
            rejectValue("invalid-number", "Enter a valid Ghostty number.");
          }
          return;
        }
        if (value === "unlimited" && UNLIMITED_NUMBER_OPTIONS.has(key)) {
          rejectValue(
            "unsupported-number-form",
            "This value is valid in Ghostty, but Spectre cannot yet represent an unlimited number."
          );
          return;
        }
        const parsed = parseNumber(option, value);
        if (parsed.status === "invalid") {
          rejectValue("invalid-number", "Enter a valid Ghostty number.");
          return;
        }
        if (parsed.status === "unsupported-form") {
          rejectValue(
            "unsupported-number-form",
            "This value is valid in Ghostty, but Spectre only reads ordinary decimal numbers here."
          );
          return;
        }
        if (parsed.status === "unsupported-range") {
          rejectValue(
            "unsupported-number-range",
            "This integer is valid in Ghostty but exceeds JavaScript's safe integer range, so Spectre cannot import it without losing precision."
          );
          return;
        }
        normalizedValue = parsed.value;
        candidateConfig[key] = parsed.value;
        const validation = validateConfigValue(option, parsed.value);
        for (const warning of validation.warnings) {
          diagnostics.push({
            code: "number-out-of-range",
            severity: "warning",
            lineNumber,
            key,
            message: warning,
          });
        }
        break;
      }
      case "enum": {
        const choice = parseEnumChoice(key, value);
        if (!option.options.some((entry) => entry.value === choice)) {
          rejectValue(
            "invalid-enum",
            `Use one of: ${option.options.map((entry) => entry.value || "(empty)").join(", ")}.`
          );
          return;
        }
        const removedIn = getChoiceRemovedIn(key, choice);
        if (removedIn) {
          diagnostics.push({
            code: "removed-choice",
            severity: "warning",
            lineNumber,
            key,
            rawValue,
            message: `Ghostty ${shortGhosttyVersion(removedIn)} and later reject this value and use the default.`,
          });
        }
        normalizedValue = choice;
        candidateConfig[key] = choice;
        break;
      }
      case "color":
      case "duration": {
        const validation = validateConfigValue(option, value);
        if (!validation.valid) {
          rejectValue(
            option.type === "color" ? "invalid-color" : "invalid-duration",
            validation.errors.join(" ")
          );
          return;
        }
        normalizedValue = validation.normalizedValue ?? value;
        candidateConfig[key] = normalizedValue;
        break;
      }
      case "keybind": {
        const validation = validateImportedKeybind(value);
        if (!validation.valid) {
          rejectValue("invalid-keybind", validation.errors.join(" "));
          return;
        }
        appendValue(candidateConfig, key, value);
        const runtimeWarnings = new Set(
          validation.runtimeDependentWarnings
        );
        for (const warning of validation.warnings) {
          diagnostics.push({
            code: runtimeWarnings.has(warning)
              ? "keybind-runtime-dependent"
              : "keybind-warning",
            severity: "warning",
            lineNumber,
            key,
            rawValue,
            message: warning,
          });
        }
        break;
      }
      case "palette": {
        const parsed = parsePaletteEntryDetailed(value);
        if (parsed.status === "missing-separator") {
          rejectValue(
            "palette-missing-separator",
            "Use Ghostty palette syntax N=COLOR."
          );
          return;
        }
        if (parsed.status === "invalid-index") {
          rejectValue(
            "invalid-palette-index",
            "Use a palette index from 0 through 255 in decimal, binary, octal, or hexadecimal form."
          );
          return;
        }
        if (parsed.status === "empty-color") {
          rejectValue("empty-palette-color", "Enter a palette color after =.");
          return;
        }

        const colorValidation = validateGhosttyColor(parsed.entry.color);
        if (!colorValidation.valid) {
          rejectValue(
            "invalid-palette-color",
            colorValidation.errors.join(" ")
          );
          return;
        }

        const color = String(
          colorValidation.normalizedValue ?? parsed.entry.color
        );
        const normalizedEntry = `${parsed.entry.index}=${color}`;
        normalizedValue = normalizedEntry;
        appendValue(candidateConfig, key, normalizedEntry);
        break;
      }
      case "string":
        if (option.repeatable) {
          appendValue(candidateConfig, key, value, false);
        } else {
          const validation = validateConfigValue(option, value);
          if (!validation.valid) {
            rejectValue(
              key === "selection-word-chars"
                ? "invalid-escape"
                : key.startsWith("window-padding-")
                  ? "invalid-padding"
                  : "invalid-limit",
              validation.errors.join(" ")
            );
            return;
          }
          candidateConfig[key] = value;
        }
        break;
      default:
        candidateConfig[key] = value;
    }

    instructions.push({
      lineNumber,
      key,
      rawValue,
      normalizedValue,
      disposition: "retained",
      known: true,
    });
  });

  const activeKnownInstructionIndexes = new Map<string, number[]>();
  instructions.forEach((instruction, index) => {
    if (!instruction.known) return;

    if (instruction.disposition === "reset") {
      const clearedIndexes = activeKnownInstructionIndexes.get(instruction.key) ?? [];
      const clearedLineNumbers = clearedIndexes.map(
        (clearedIndex) => instructions[clearedIndex].lineNumber
      );
      for (const clearedIndex of clearedIndexes) {
        const cleared = instructions[clearedIndex];
        cleared.disposition = "overridden";
        diagnostics.push({
          code: "reset-cleared-value",
          severity: "warning",
          lineNumber: cleared.lineNumber,
          key: instruction.key,
          rawValue: cleared.rawValue,
          message: `This value is cleared by the reset on line ${instruction.lineNumber}.`,
          relatedLineNumbers: [instruction.lineNumber],
        });
      }
      diagnostics.push({
        code: "explicit-reset",
        severity: "info",
        lineNumber: instruction.lineNumber,
        key: instruction.key,
        rawValue: instruction.rawValue,
        message: "This instruction resets the option to its Ghostty default.",
        relatedLineNumbers: clearedLineNumbers,
      });
      activeKnownInstructionIndexes.set(instruction.key, []);
      return;
    }

    if (instruction.disposition !== "retained") return;
    const indexes = activeKnownInstructionIndexes.get(instruction.key) ?? [];
    indexes.push(index);
    activeKnownInstructionIndexes.set(instruction.key, indexes);
  });

  for (const [key, indexes] of activeKnownInstructionIndexes) {
    if (isRepeatableOption(key)) continue;
    if (indexes.length < 2) continue;
    const winner = instructions[indexes[indexes.length - 1]];
    for (const index of indexes.slice(0, -1)) {
      const overridden = instructions[index];
      overridden.disposition = "overridden";
      diagnostics.push({
        code: "duplicate-overridden",
        severity: "warning",
        lineNumber: overridden.lineNumber,
        key,
        rawValue: overridden.rawValue,
        message: `A later valid value on line ${winner.lineNumber} wins.`,
        relatedLineNumbers: [winner.lineNumber],
      });
    }
  }

  for (const instruction of instructions) {
    if (
      instruction.key !== "config-file" ||
      instruction.disposition !== "retained"
    ) {
      continue;
    }
    diagnostics.push({
      code: "config-file-not-resolved",
      severity: "info",
      lineNumber: instruction.lineNumber,
      key: instruction.key,
      rawValue: instruction.rawValue,
      message:
        "Spectre did not read this referenced file. Ghostty may load it and change the final effective configuration at runtime.",
    });
  }

  for (const [key, occurrence] of unknownOptions) {
    diagnostics.push({
      code: "unknown-option",
      severity: "warning",
      lineNumber: instructions[occurrence.retainedInstructionIndex].lineNumber,
      key,
      message: occurrence.overriddenLineNumbers.length > 0
        ? "Spectre does not recognize this option. Its last occurrence will be retained as an unverified string."
        : "Spectre does not recognize this option. It will be retained as an unverified string.",
      relatedLineNumbers: occurrence.overriddenLineNumbers,
    });
  }
  diagnostics.sort((a, b) => a.lineNumber - b.lineNumber);

  const acceptedInstructionCount = instructions.filter(
    (instruction) =>
      instruction.disposition === "retained" ||
      instruction.disposition === "overridden" ||
      instruction.disposition === "reset"
  ).length;
  const effectiveInstructionCount = instructions.filter(
    (instruction) =>
      instruction.disposition === "retained" ||
      instruction.disposition === "reset"
  ).length;
  const instructionLineNumbers = new Set(
    instructions.map((instruction) => instruction.lineNumber)
  );
  const skippedLineNumbers = new Set(
    instructions
      .filter(
        (instruction) =>
          instruction.disposition === "ignored" ||
          instruction.disposition === "invalid"
      )
      .map((instruction) => instruction.lineNumber)
  );
  for (const diagnostic of diagnostics) {
    if (!instructionLineNumbers.has(diagnostic.lineNumber)) {
      skippedLineNumbers.add(diagnostic.lineNumber);
    }
  }
  const skippedLineCount = skippedLineNumbers.size;
  const normalizedConfig = normalizeConfigValues(candidateConfig);

  return {
    candidateConfig,
    normalizedConfig,
    instructions,
    diagnostics,
    summary: {
      acceptedInstructionCount,
      effectiveInstructionCount,
      skippedLineCount,
      resultingSettingCount: Object.keys(normalizedConfig).length,
    },
    hasMeaningfulInstruction: acceptedInstructionCount > 0,
  };
}
