// The `action` of a `command-palette-entry`. Ghostty reads it with its general config parser (`parseTaggedUnion` in
// cli/args.zig), not with the one for keybinds, so the two differ: here the name may have spaces around it, whole
// numbers may be hexadecimal, no parameter has a default, and a parameter with two parts names each of them.

import { parseFields } from "@/lib/security/typed-text";
import { trimGhosttyColorText as trimSpaces } from "@/lib/utils/ghostty-color";
import { findKeybindAction, INTEGER_PARAMETERS, type KeybindAction, unknownActionWarning } from "@/lib/utils/keybind-validation";
import { parseZigInteger, readZigFloat } from "@/lib/utils/zig-numbers";

const RESIZE_FIELDS = "0:up,1:10";
const WRITE_FILE_FIELDS = "action:open,emit:plain";

/** Whether the parameter gives each part its name, as in the example, and every part is one Ghostty reads. */
function hasParts(parameter: string, parts: Record<string, (value: string) => boolean>): boolean {
  const fields = parseFields(parameter);
  return (
    fields !== null &&
    fields.every(({ name, value }) => Object.hasOwn(parts, name) && parts[name](value)) &&
    Object.keys(parts).every((name) => fields.some((field) => field.name === name))
  );
}

const isOneOf = (...choices: string[]) => (value: string) => choices.includes(value);

function parameterError(definition: KeybindAction, parameter: string): string | null {
  const { action, hasParam, paramType, paramOptions, paramAliases, paramDesc } = definition;
  if (!hasParam) return parameter === "" ? null : `Action "${action}" does not accept a parameter.`;

  if (paramType === "resize") {
    const isPixels = (value: string) => {
      const pixels = parseZigInteger(value);
      return pixels !== null && pixels >= BigInt(0) && pixels <= BigInt(65535);
    };
    if (hasParts(parameter, { 0: isOneOf("up", "down", "left", "right"), 1: isPixels })) return null;
    return `In a palette entry, write this action in double quotes with numbered parts: "${action}:${RESIZE_FIELDS}".`;
  }
  if (action.startsWith("write_")) {
    if (hasParts(parameter, { action: isOneOf("copy", "paste", "open"), emit: isOneOf("plain", "vt", "html") })) return null;
    return `In a palette entry, write this action in double quotes with named parts: "${action}:${WRITE_FILE_FIELDS}".`;
  }
  if (paramType === "float") return readZigFloat(parameter) ? null : `Action "${action}" needs a number, such as ${action}:1.`;
  if (paramType) {
    const value = parseZigInteger(parameter);
    const [min, max] = INTEGER_PARAMETERS[paramType];
    return value !== null && value >= min && value <= max ? null : `Action "${action}" needs a whole number (${paramDesc}).`;
  }
  if (paramOptions && !paramOptions.includes(parameter) && !paramAliases?.includes(parameter)) {
    return `In a palette entry, action "${action}" needs one of these parameters: ${paramOptions.join(", ")}.`;
  }
  return null;
}

/** What is wrong with an action, or a warning for one that a Ghostty newer than Spectre's target may have. */
export function checkPaletteAction(text: string): { error: string } | { warning: string } | null {
  const colon = text.indexOf(":");
  const name = trimSpaces(colon === -1 ? text : text.slice(0, colon));
  if (name === "") return { error: "Enter an action." };
  if (name === "cursor_key") return { error: "Ghostty crashes on cursor_key in a palette entry." };

  const definition = findKeybindAction(name);
  if (definition) {
    const error = parameterError(definition, colon === -1 ? "" : text.slice(colon + 1));
    return error === null ? null : { error };
  }
  if (findKeybindAction(name.toLowerCase())) return { error: `Action names are case-sensitive: use "${name.toLowerCase()}".` };
  const warning = unknownActionWarning(name);
  return warning ? { warning } : { error: `Unknown action: "${name}".` };
}
