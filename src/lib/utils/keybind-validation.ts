// Keybind validation for Ghostty configuration
// Based on: https://ghostty.org/docs/config/keybind/reference

import { canonicalKey, TRIGGER_FLAGS } from "@/lib/utils/ghostty-keys";
import { parseZigDecimalInteger, readZigFloat } from "@/lib/utils/zig-numbers";

// Valid modifiers (with aliases)
const VALID_MODIFIERS = new Set([
  "shift",
  "ctrl", "control",
  "alt", "opt", "option",
  "super", "cmd", "command",
]);

// Special keybind values accepted by Ghostty in place of trigger=action.
// Source: Ghostty Config.zig documents `keybind=clear` to clear all keybindings.
const SPECIAL_KEYBIND_VALUES = new Set(["clear"]);

export type ActionCategory =
  | "basic"
  | "clipboard"
  | "font"
  | "scroll"
  | "selection"
  | "tab"
  | "split"
  | "window"
  | "system"
  | "text";

// Enhanced action definition with description and category
export interface KeybindAction {
  action: string;
  description: string;
  category: ActionCategory;
  hasParam: boolean;
  paramRequired?: boolean; // Defaults to true when hasParam is true
  paramDesc?: string;
  paramOptions?: string[]; // For actions with fixed param options
  /** Other spellings of the options that Ghostty reads. */
  paramAliases?: string[];
  /** For parameters Ghostty reads as a number, or as a direction and a number. */
  paramType?: "float" | "i16" | "isize" | "usize" | "resize";
  platform?: "macos" | "linux";
  deprecated?: boolean;
  deprecatedMessage?: string;
}

const WRITE_FILE_OPTIONS = ["copy", "paste", "open"].flatMap((action) => [action, `${action},html`, `${action},vt`]);

// All valid keybind actions with descriptions from official docs
// Source: https://ghostty.org/docs/config/keybind/reference
export const KEYBIND_ACTIONS: KeybindAction[] = [
  // === Basic ===
  {
    action: "ignore",
    description: "Ignore this key combination (won't process or forward to terminal)",
    category: "basic",
    hasParam: false
  },
  {
    action: "unbind",
    description: "Unbind a previously bound key binding",
    category: "basic",
    hasParam: false
  },
  {
    action: "reset",
    description: "Reset the terminal (fixes broken state, like running 'reset' command)",
    category: "basic",
    hasParam: false
  },

  // === Clipboard ===
  {
    action: "copy_to_clipboard",
    description: "Copy the selected text to the clipboard. Optional format param added in 1.3.0.",
    category: "clipboard",
    hasParam: true,
    paramRequired: false,
    paramDesc: "Format (optional): mixed (default), plain, html, vt",
    paramOptions: ["mixed", "plain", "html", "vt"]
  },
  {
    action: "paste_from_clipboard",
    description: "Paste the contents of the default clipboard",
    category: "clipboard",
    hasParam: false
  },
  {
    action: "paste_from_selection",
    description: "Paste the contents of the selection clipboard",
    category: "clipboard",
    hasParam: false
  },
  {
    action: "copy_url_to_clipboard",
    description: "Copy the URL under the cursor to the clipboard",
    category: "clipboard",
    hasParam: false
  },
  {
    action: "copy_title_to_clipboard",
    description: "Copy the terminal title to the clipboard",
    category: "clipboard",
    hasParam: false
  },

  // === Font ===
  {
    action: "increase_font_size",
    description: "Increase font size by specified points",
    category: "font",
    hasParam: true,
    paramDesc: "Amount in points (e.g., 1 or 1.5)",
    paramType: "float"
  },
  {
    action: "decrease_font_size",
    description: "Decrease font size by specified points",
    category: "font",
    hasParam: true,
    paramDesc: "Amount in points (e.g., 1 or 1.5)",
    paramType: "float"
  },
  {
    action: "reset_font_size",
    description: "Reset font size to the original configured size",
    category: "font",
    hasParam: false
  },
  {
    action: "set_font_size",
    description: "Set font size to a specific value in points",
    category: "font",
    hasParam: true,
    paramDesc: "Font size in points (e.g., 14)",
    paramType: "float"
  },

  // === Scroll ===
  {
    action: "scroll_to_top",
    description: "Scroll to the top of the scrollback buffer",
    category: "scroll",
    hasParam: false
  },
  {
    action: "scroll_to_bottom",
    description: "Scroll to the bottom of the screen",
    category: "scroll",
    hasParam: false
  },
  {
    action: "scroll_to_selection",
    description: "Scroll to the currently selected text",
    category: "scroll",
    hasParam: false
  },
  {
    action: "scroll_page_up",
    description: "Scroll the screen up by one page",
    category: "scroll",
    hasParam: false
  },
  {
    action: "scroll_page_down",
    description: "Scroll the screen down by one page",
    category: "scroll",
    hasParam: false
  },
  {
    action: "scroll_page_fractional",
    description: "Scroll by a fraction of a page (positive=down, negative=up)",
    category: "scroll",
    hasParam: true,
    paramDesc: "Fraction (e.g., 0.5 or -0.5)",
    paramType: "float"
  },
  {
    action: "scroll_page_lines",
    description: "Scroll by a number of lines (positive=down, negative=up)",
    category: "scroll",
    hasParam: true,
    paramDesc: "Number of lines (e.g., 3 or -3)",
    paramType: "i16"
  },
  {
    action: "jump_to_prompt",
    description: "Jump forward/back by prompts (requires shell integration)",
    category: "scroll",
    hasParam: true,
    paramDesc: "Number (positive=forward, negative=back)",
    paramType: "i16"
  },
  {
    action: "scroll_to_row",
    description: "Scroll to an absolute row; 0 is the first",
    category: "scroll",
    hasParam: true,
    paramDesc: "Row number (e.g., 0)",
    paramType: "usize"
  },
  {
    action: "start_search",
    description: "Open the search bar",
    category: "scroll",
    hasParam: false
  },
  {
    action: "search_selection",
    description: "Search for the selected text",
    category: "scroll",
    hasParam: false
  },
  {
    action: "search",
    description: "Search for a text; an empty text cancels the search",
    category: "scroll",
    hasParam: true,
    paramDesc: "Text to search for"
  },
  {
    action: "navigate_search",
    description: "Go to the next or previous search result",
    category: "scroll",
    hasParam: true,
    paramDesc: "Direction",
    paramOptions: ["next", "previous"]
  },
  {
    action: "end_search",
    description: "End the search and close the search bar",
    category: "scroll",
    hasParam: false
  },

  // === Selection ===
  {
    action: "select_all",
    description: "Select all text on the screen",
    category: "selection",
    hasParam: false
  },
  {
    action: "adjust_selection",
    description: "Adjust the current selection in the given direction",
    category: "selection",
    hasParam: true,
    paramDesc: "Direction",
    paramOptions: ["left", "right", "up", "down", "page_up", "page_down", "home", "end", "beginning_of_line", "end_of_line"]
  },

  // === Tab ===
  {
    action: "new_tab",
    description: "Open a new tab",
    category: "tab",
    hasParam: false
  },
  {
    action: "previous_tab",
    description: "Go to the previous tab",
    category: "tab",
    hasParam: false
  },
  {
    action: "next_tab",
    description: "Go to the next tab",
    category: "tab",
    hasParam: false
  },
  {
    action: "last_tab",
    description: "Go to the last tab",
    category: "tab",
    hasParam: false
  },
  {
    action: "goto_tab",
    description: "Go to a specific tab by index (1-based)",
    category: "tab",
    hasParam: true,
    paramDesc: "Tab index (e.g., 1, 2, 3)",
    paramType: "usize"
  },
  {
    action: "move_tab",
    description: "Move current tab by relative offset (wraps around)",
    category: "tab",
    hasParam: true,
    paramDesc: "Offset (e.g., 1 or -1)",
    paramType: "isize"
  },
  {
    action: "move_tab_to_new_window",
    description: "Move the current tab to a new window (1.4.0+)",
    category: "tab",
    hasParam: false
  },
  {
    action: "prompt_tab_title",
    description: "Change the title of the current tab in a prompt",
    category: "tab",
    hasParam: false
  },
  {
    action: "set_tab_title",
    description: "Set the title of the current tab; an empty title clears the override",
    category: "tab",
    hasParam: true,
    paramDesc: "Tab title"
  },
  {
    action: "toggle_tab_overview",
    description: "Toggle the tab overview (Linux with libadwaita 1.4+)",
    category: "tab",
    hasParam: false,
    platform: "linux"
  },
  {
    action: "close_tab",
    description: "Close the current tab and all its splits. Use 'right' param to close all tabs to the right.",
    category: "tab",
    hasParam: true,
    paramRequired: false,
    paramDesc: "Which tabs (optional): this (default), other, right",
    paramOptions: ["this", "other", "right"]
  },

  // === Split ===
  {
    action: "new_split",
    description: "Create a new split in the specified direction",
    category: "split",
    hasParam: true,
    paramRequired: false,
    paramDesc: "Direction",
    paramOptions: ["right", "down", "left", "up", "auto"]
  },
  {
    action: "goto_split",
    description: "Focus on a split in the specified direction or order",
    category: "split",
    hasParam: true,
    paramDesc: "Direction",
    paramOptions: ["right", "down", "left", "up", "previous", "next"],
    paramAliases: ["top", "bottom"]
  },
  {
    action: "toggle_split_zoom",
    description: "Zoom in/out of the current split (hides other splits)",
    category: "split",
    hasParam: false
  },
  {
    action: "resize_split",
    description: "Resize the current split in direction by pixels",
    category: "split",
    hasParam: true,
    paramDesc: "direction,pixels (e.g., up,10)",
    paramType: "resize"
  },
  {
    action: "equalize_splits",
    description: "Equalize the size of all splits in the window",
    category: "split",
    hasParam: false
  },

  // === Window ===
  {
    action: "new_window",
    description: "Open a new window (brings app to front if unfocused)",
    category: "window",
    hasParam: false
  },
  {
    action: "close_surface",
    description: "Close the current surface (window, tab, or split)",
    category: "window",
    hasParam: false
  },
  {
    action: "close_window",
    description: "Close the current window and all its tabs/splits",
    category: "window",
    hasParam: false
  },
  {
    action: "close_all_windows",
    description: "Close all windows (macOS only)",
    category: "window",
    hasParam: false,
    platform: "macos"
  },
  {
    action: "goto_window",
    description: "Navigate to a specific window by order (1.3.0+)",
    category: "window",
    hasParam: true,
    paramDesc: "Direction",
    paramOptions: ["next", "previous"]
  },
  {
    action: "toggle_background_opacity",
    description: "Toggle between 1.0 and configured background opacity (macOS, 1.3.0+)",
    category: "window",
    hasParam: false,
    platform: "macos"
  },
  {
    action: "toggle_fullscreen",
    description: "Toggle fullscreen mode for the current window",
    category: "window",
    hasParam: false
  },
  {
    action: "toggle_maximize",
    description: "Toggle maximize for the current window (Linux only)",
    category: "window",
    hasParam: false,
    platform: "linux"
  },
  {
    action: "toggle_window_decorations",
    description: "Toggle window decorations (titlebar, etc.) (Linux only)",
    category: "window",
    hasParam: false,
    platform: "linux"
  },
  {
    action: "toggle_window_float_on_top",
    description: "Toggle window always-on-top",
    category: "window",
    hasParam: false
  },
  {
    action: "reset_window_size",
    description: "Reset window to default size (macOS only)",
    category: "window",
    hasParam: false,
    platform: "macos"
  },
  {
    action: "prompt_surface_title",
    description: "Change surface title via popup prompt (Linux libadwaita 1.5+)",
    category: "window",
    hasParam: false,
    platform: "linux"
  },
  {
    action: "set_surface_title",
    description: "Set the title of the focused terminal; an empty title clears it",
    category: "window",
    hasParam: true,
    paramDesc: "Terminal title"
  },
  {
    action: "prompt_window_title",
    description: "Change the window title via popup prompt; it overrides the terminal's title (Linux, 1.4.0+)",
    category: "window",
    hasParam: false,
    platform: "linux"
  },
  {
    action: "set_window_title",
    description: "Set the title of the focused window; an empty title clears the override (Linux, 1.4.0+)",
    category: "window",
    hasParam: true,
    paramDesc: "Window title",
    platform: "linux"
  },

  // === System ===
  {
    action: "open_config",
    description: "Open the config file in the default OS editor. With new_window (GTK, 1.4.0+), edit it in $VISUAL or $EDITOR in a new Ghostty window.",
    category: "system",
    hasParam: true,
    paramRequired: false,
    paramOptions: ["os_open", "new_window"]
  },
  {
    action: "reload_config",
    description: "Reload the configuration file",
    category: "system",
    hasParam: false
  },
  {
    action: "toggle_quick_terminal",
    description: "Toggle the quick terminal dropdown",
    category: "system",
    hasParam: false
  },
  {
    action: "toggle_command_palette",
    description: "Toggle the command palette",
    category: "system",
    hasParam: false
  },
  {
    action: "toggle_visibility",
    description: "Toggle application visibility",
    category: "system",
    hasParam: false
  },
  {
    action: "toggle_secure_input",
    description: "Toggle secure input mode",
    category: "system",
    hasParam: false
  },
  {
    action: "check_for_updates",
    description: "Check for application updates",
    category: "system",
    hasParam: false
  },
  {
    action: "inspector",
    description: "Control the terminal inspector visibility",
    category: "system",
    hasParam: true,
    paramDesc: "Mode",
    paramOptions: ["toggle", "show", "hide"]
  },
  {
    action: "show_gtk_inspector",
    description: "Show the GTK inspector (Linux only)",
    category: "system",
    hasParam: false,
    platform: "linux"
  },
  {
    action: "show_on_screen_keyboard",
    description: "Show the on-screen keyboard (Linux GTK only)",
    category: "system",
    hasParam: false,
    platform: "linux"
  },
  {
    action: "undo",
    description: "Undo the last action",
    category: "system",
    hasParam: false
  },
  {
    action: "redo",
    description: "Redo the last undone action",
    category: "system",
    hasParam: false
  },
  {
    action: "quit",
    description: "Quit the application",
    category: "system",
    hasParam: false
  },
  {
    action: "clear_screen",
    description: "Clear the screen and all scrollback",
    category: "system",
    hasParam: false
  },
  {
    action: "toggle_mouse_reporting",
    description: "Toggle mouse reporting to the TUI on/off (1.3.0+)",
    category: "system",
    hasParam: false
  },
  {
    action: "toggle_readonly",
    description: "Turn read-only mode on or off, which keeps input from reaching the terminal",
    category: "system",
    hasParam: false
  },
  {
    action: "activate_key_table",
    description: "Activate a named key table for modal keybinding (1.3.0+)",
    category: "system",
    hasParam: true,
    paramDesc: "Table name (e.g., resize)"
  },
  {
    action: "activate_key_table_once",
    description: "Activate a named key table for one binding invocation (1.3.0+)",
    category: "system",
    hasParam: true,
    paramDesc: "Table name (e.g., resize)"
  },
  {
    action: "deactivate_key_table",
    description: "Deactivate the currently active key table (1.3.0+)",
    category: "system",
    hasParam: false
  },
  {
    action: "deactivate_all_key_tables",
    description: "Deactivate all active key tables (1.3.0+)",
    category: "system",
    hasParam: false
  },
  {
    action: "end_key_sequence",
    description: "End an active key sequence, flushing prior keys to the terminal (1.3.0+)",
    category: "system",
    hasParam: false
  },

  // === Text/Input ===
  {
    action: "csi",
    description: "Send a CSI sequence (without ESC [ prefix)",
    category: "text",
    hasParam: true,
    paramDesc: "CSI sequence (e.g., 0m to reset styles)"
  },
  {
    action: "esc",
    description: "Send an ESC sequence",
    category: "text",
    hasParam: true,
    paramDesc: "ESC sequence"
  },
  {
    action: "text",
    description: "Send the specified text (Zig string literal syntax)",
    category: "text",
    hasParam: true,
    paramDesc: "Text to send"
  },
  {
    action: "write_scrollback_file",
    description: "Write entire scrollback to a temp file",
    category: "text",
    hasParam: true,
    paramDesc: "Action, with an optional format",
    paramOptions: WRITE_FILE_OPTIONS,
    paramAliases: ["copy,plain", "paste,plain", "open,plain"]
  },
  {
    action: "write_screen_file",
    description: "Write screen contents to a temp file",
    category: "text",
    hasParam: true,
    paramDesc: "Action, with an optional format",
    paramOptions: WRITE_FILE_OPTIONS,
    paramAliases: ["copy,plain", "paste,plain", "open,plain"]
  },
  {
    action: "write_selection_file",
    description: "Write selected text to a temp file",
    category: "text",
    hasParam: true,
    paramDesc: "Action, with an optional format",
    paramOptions: WRITE_FILE_OPTIONS,
    paramAliases: ["copy,plain", "paste,plain", "open,plain"]
  },
];

// Build a set of action names for quick lookup
/** Actions Ghostty reads that the picker leaves out: crash exists to test Ghostty's crash reports. */
const UNLISTED_ACTIONS: KeybindAction[] = [
  { action: "crash", description: "Crash Ghostty", category: "system", hasParam: true, paramDesc: "Thread", paramOptions: ["main", "io", "render"] },
];

const ACTIONS_BY_NAME = new Map([...KEYBIND_ACTIONS, ...UNLISTED_ACTIONS].map((action) => [action.action, action]));

/** An action Ghostty has, by its exact name. */
export function findKeybindAction(name: string): KeybindAction | undefined {
  return ACTIONS_BY_NAME.get(name);
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export interface TriggerValidation {
  valid: boolean;
  error?: string;
  prefixes: string[];
  modifiers: string[];
  key: string;
}

export interface ActionValidation {
  valid: boolean;
  error?: string;
  action: string;
  param?: string;
}

const MODIFIER_ALIASES: Record<string, string> = { control: "ctrl", opt: "alt", option: "alt", cmd: "super", command: "super" };

/** Ghostty's names for keys that people, and Spectre up to 0.7.3, write differently. */
const KEY_NAME_CORRECTIONS: Record<string, string> = {
  esc: "escape",
  return: "enter",
  pageup: "page_up",
  pagedown: "page_down",
  equals: "equal",
  grave: "backquote",
  audio_mute: "audio_volume_mute",
  media_next: "media_track_next",
  media_prev: "media_track_previous",
};

/** Why Ghostty can't read this part of a trigger as a key. */
function describeInvalidKey(part: string): string {
  if (part !== part.trim()) return "Remove the spaces: Ghostty reads them as part of the key name";
  const colon = part.indexOf(":");
  if (colon > 0) {
    const prefix = part.slice(0, colon);
    if (prefix === "physical") return `Invalid key: "${part}". Use a physical key name, such as key_a or digit_1`;
    if (TRIGGER_FLAGS.has(prefix)) return `The "${prefix}:" prefix must come first`;
    if (TRIGGER_FLAGS.has(prefix.toLowerCase())) return `Prefixes are case-sensitive: use "${prefix.toLowerCase()}"`;
    return `Invalid prefix: "${prefix}". Valid prefixes: ${Array.from(TRIGGER_FLAGS).join(", ")}`;
  }
  const lowercase = part.toLowerCase();
  if (Object.hasOwn(KEY_NAME_CORRECTIONS, lowercase)) return `Invalid key: "${part}". Use "${KEY_NAME_CORRECTIONS[lowercase]}"`;
  const hint = canonicalKey(lowercase) !== null ? ` (key names are case-sensitive: use "${lowercase}")` : "";
  return `Invalid key: "${part}"${hint}`;
}

/** Reads one trigger the way Ghostty does. Only the first one in a sequence can have prefixes. */
export function validateTrigger(trigger: string, allowPrefixes = true): TriggerValidation {
  const result: TriggerValidation = {
    valid: true,
    prefixes: [],
    modifiers: [],
    key: "",
  };
  const fail = (error: string): TriggerValidation => ({ ...result, valid: false, error });

  let rest = trigger;
  while (allowPrefixes) {
    const colon = rest.indexOf(":");
    const prefix = rest.slice(0, Math.max(colon, 0));
    if (!TRIGGER_FLAGS.has(prefix)) break;
    if (result.prefixes.includes(prefix)) return fail(`Duplicate prefix: "${prefix}"`);
    result.prefixes.push(prefix);
    rest = rest.slice(colon + 1);
  }
  if (rest === "") return fail("Trigger cannot be empty");

  // An empty part before the end is the literal plus key, as in `ctrl++`.
  const parts = rest.split("+");
  if (parts[parts.length - 1] === "") parts.pop();

  let keyFound = false;
  for (const part of parts) {
    if (VALID_MODIFIERS.has(part)) {
      const modifier = MODIFIER_ALIASES[part] ?? part;
      if (result.modifiers.includes(modifier)) return fail(`Duplicate modifier: "${part}"`);
      result.modifiers.push(modifier);
      continue;
    }
    if (VALID_MODIFIERS.has(part.toLowerCase())) return fail(`Modifiers are case-sensitive: use "${part.toLowerCase()}"`);
    if (keyFound) return fail("Only one key is allowed per trigger (multiple keys found)");
    if (canonicalKey(part) === null) return fail(describeInvalidKey(part));
    result.key = part === "" ? "+" : part;
    keyFound = true;
  }

  // Ghostty reads a trigger without a key, but no key press can ever match it.
  return keyFound ? result : fail("No key specified in trigger");
}

// Validate trigger sequences (handles ">" separator like ctrl+x>2)
export interface TriggerSequenceValidation {
  valid: boolean;
  error?: string;
  sequences: TriggerValidation[];
}

export function validateTriggerSequence(triggerSeq: string): TriggerSequenceValidation {
  const result: TriggerSequenceValidation = {
    valid: true,
    sequences: [],
  };

  if (!triggerSeq) {
    return { valid: false, error: "Trigger cannot be empty", sequences: [] };
  }

  // Split by > to get individual triggers in the sequence. Empty parts are
  // invalid rather than silently disappearing (a>>b, >a, and a>).
  const triggerParts = triggerSeq.split(">");

  if (triggerParts.some((trigger) => trigger === "")) {
    const emptyIndex = triggerParts.findIndex((trigger) => trigger === "");
    return {
      valid: false,
      error: `Sequence part ${emptyIndex + 1}: Trigger cannot be empty`,
      sequences: [],
    };
  }

  if (triggerParts.length === 0) {
    return { valid: false, error: "Invalid trigger format", sequences: [] };
  }

  for (let i = 0; i < triggerParts.length; i++) {
    const triggerPart = triggerParts[i];
    const validation = validateTrigger(triggerPart, i === 0);
    result.sequences.push(validation);

    if (!validation.valid) {
      result.valid = false;
      result.error = triggerParts.length > 1 ? `Sequence part ${i + 1}: ${validation.error}` : validation.error;
      break;
    }
  }

  if (
    result.valid &&
    triggerParts.length > 1 &&
    result.sequences.some((trigger) =>
      trigger.prefixes.some((prefix) => prefix === "global" || prefix === "all")
    )
  ) {
    return {
      ...result,
      valid: false,
      error: "Global and all prefixes cannot be used with trigger sequences",
    };
  }

  return result;
}

export const INTEGER_PARAMETERS: Record<"i16" | "isize" | "usize", [min: bigint, max: bigint]> = {
  i16: [BigInt(-32768), BigInt(32767)],
  isize: [-(BigInt(1) << BigInt(63)), (BigInt(1) << BigInt(63)) - BigInt(1)],
  usize: [BigInt(0), (BigInt(1) << BigInt(64)) - BigInt(1)],
};
const RESIZE_DIRECTIONS = ["up", "down", "left", "right"];

/** What is wrong with a parameter Ghostty reads as a number, or null when it can read it. */
function numberParameterError(type: NonNullable<KeybindAction["paramType"]>, parameter: string): string | null {
  if (type === "float") return readZigFloat(parameter) ? null : "must be a number";
  if (type === "resize") {
    const [direction, amount, ...others] = parameter.split(",");
    const pixels = parseZigDecimalInteger(amount ?? "");
    const readable = others.length === 0 && RESIZE_DIRECTIONS.includes(direction) && pixels !== null;
    return readable && pixels >= BigInt(0) && pixels <= BigInt(65535) ? null : "must be a direction and a number of pixels, such as up,10";
  }
  const value = parseZigDecimalInteger(parameter);
  const [min, max] = INTEGER_PARAMETERS[type];
  if (value !== null && value >= min && value <= max) return null;
  return type === "usize" ? "must be a whole number, 0 or more" : `must be a whole number${type === "i16" ? ` from ${min} to ${max}` : ""}`;
}

export function validateAction(actionStr: string): ActionValidation {
  const result: ActionValidation = {
    valid: true,
    action: "",
  };

  if (!actionStr || actionStr.trim() === "") {
    return { ...result, valid: false, error: "Action cannot be empty" };
  }

  // Split by : to separate action from param
  const colonIndex = actionStr.indexOf(":");

  if (colonIndex === -1) {
    // No parameter
    result.action = actionStr;
  } else {
    result.action = actionStr.slice(0, colonIndex);
    result.param = actionStr.slice(colonIndex + 1);
  }

  if (result.action !== result.action.trim()) {
    return { ...result, valid: false, error: "Remove the spaces around the action: Ghostty reads them as part of its name" };
  }

  if (result.action === "cursor_key") {
    return { ...result, valid: false, error: "Ghostty can't read cursor_key from a config" };
  }

  // Ghostty matches action names exactly (Binding.zig Action.parse).
  if (!ACTIONS_BY_NAME.has(result.action) && ACTIONS_BY_NAME.has(result.action.toLowerCase())) {
    return {
      ...result,
      valid: false,
      error: `Action names are case-sensitive: use "${result.action.toLowerCase()}"`,
    };
  }

  // Check if action exists
  if (!ACTIONS_BY_NAME.has(result.action)) {
    return {
      ...result,
      valid: false,
      error: `Unknown action: "${result.action}"`
    };
  }

  const actionDef = ACTIONS_BY_NAME.get(result.action)!;
  const hasParameter = colonIndex !== -1;
  if (!actionDef.hasParam && hasParameter) {
    return {
      ...result,
      valid: false,
      error: `Action "${result.action}" does not accept a parameter`,
    };
  }

  if (actionDef.hasParam) {
    const requiresParam = actionDef.paramRequired !== false;
    if (!hasParameter || (result.param === "" && !EMPTY_PARAMETER_ACTIONS.has(result.action))) {
      if (requiresParam || hasParameter) {
        return {
          ...result,
          valid: false,
          error: `Action "${result.action}" requires a parameter (${actionDef.paramDesc})`,
        };
      }
    }

    if (
      result.param !== undefined &&
      actionDef.paramOptions &&
      !actionDef.paramOptions.includes(result.param) &&
      !actionDef.paramAliases?.includes(result.param)
    ) {
      return {
        ...result,
        valid: false,
        error: `Action "${result.action}" parameter must be one of: ${actionDef.paramOptions.join(", ")}`,
      };
    }

    const numberError = actionDef.paramType && result.param !== undefined ? numberParameterError(actionDef.paramType, result.param) : null;
    if (numberError) return { ...result, valid: false, error: `Action "${result.action}" parameter ${numberError}` };
  }

  return result;
}

interface KeyTableBinding {
  binding: string;
  bindingWithAction: string;
}

const EMPTY_PARAMETER_ACTIONS = new Set([
  "activate_key_table",
  "activate_key_table_once",
  "csi",
  "esc",
  "search",
  "set_surface_title",
  "set_tab_title",
  "set_window_title",
  "text",
]);

export function findKeybindDelimiter(input: string): number {
  let offset = 0;
  while (offset < input.length) {
    const equalsIndex = input.indexOf("=", offset);
    if (equalsIndex === -1) return -1;
    const next = input[equalsIndex + 1];
    if (next === "+" || next === "=") {
      offset = equalsIndex + 1;
      continue;
    }
    return equalsIndex;
  }
  return -1;
}

function parseKeyTableBinding(input: string, equalsIndex: number): KeyTableBinding | null {
  const triggerEnd = equalsIndex === -1 ? input.length : equalsIndex;
  const slashIndex = input.slice(0, triggerEnd).indexOf("/");

  if (slashIndex === -1) return null;

  const tableName = input.slice(0, slashIndex);

  // Ghostty treats an empty table name as a regular slash key binding so
  // `/=new_tab` and `ctrl+/=new_tab` style bindings continue to work.
  if (tableName.length === 0) return null;

  // Ghostty intentionally ignores + and > before the slash because those can
  // be part of normal trigger syntax. This preserves slash-key bindings such
  // as `ctrl+/=new_tab` instead of treating `ctrl+` as a table name.
  if (/[+>]/.test(tableName)) return null;

  return {
    binding: input.slice(slashIndex + 1, triggerEnd),
    bindingWithAction: input.slice(slashIndex + 1),
  };
}

function addTriggerSequenceErrors(result: ValidationResult, trigger: string): void {
  const triggerValidation = validateTriggerSequence(trigger);

  if (!triggerValidation.valid) {
    result.valid = false;
    if (triggerValidation.error) {
      result.errors.push(triggerValidation.error);
    }
  }
}

function addActionErrorsAndWarnings(result: ValidationResult, action: string): void {
  const actionValidation = validateAction(action);

  if (!actionValidation.valid && actionValidation.error) {
    result.errors.push(actionValidation.error);
    result.valid = false;
  }

  if (actionValidation.action === "close_all_windows") {
    result.warnings.push("close_all_windows is deprecated. Use all:close_window instead.");
  }
}

export function validateKeybind(keybind: string): ValidationResult {
  const result: ValidationResult = {
    valid: true,
    errors: [],
    warnings: [],
  };

  if (!keybind || keybind.trim() === "") {
    return { valid: false, errors: ["Keybind cannot be empty"], warnings: [] };
  }

  if (SPECIAL_KEYBIND_VALUES.has(keybind)) {
    return result;
  }

  const equalsIndex = findKeybindDelimiter(keybind);
  const tableBinding = parseKeyTableBinding(keybind, equalsIndex);

  if (equalsIndex === -1) {
    if (tableBinding && tableBinding.binding === "") {
      return result;
    }

    return {
      valid: false,
      errors: ["Invalid format. Expected: trigger=action (e.g., ctrl+c=copy_to_clipboard)"],
      warnings: []
    };
  }

  // Nothing is trimmed: an entry is exported as it is, in quotes if needed, and Ghostty reads the spaces inside them.
  const trigger = keybind.slice(0, equalsIndex);
  const action = keybind.slice(equalsIndex + 1);

  if (trigger === "chain") {
    addActionErrorsAndWarnings(result, action);
    return result;
  }

  if (trigger.endsWith(":chain")) {
    result.valid = false;
    result.errors.push("Chained actions cannot have prefixes");
    addActionErrorsAndWarnings(result, action);
    return result;
  }

  if (tableBinding) {
    if (tableBinding.bindingWithAction.startsWith("chain=")) {
      result.valid = false;
      result.errors.push("Chained actions cannot be prefixed with a key table");
      addActionErrorsAndWarnings(result, action);
      return result;
    }

    addTriggerSequenceErrors(result, tableBinding.binding);
    addActionErrorsAndWarnings(result, action);
    return result;
  }

  addTriggerSequenceErrors(result, trigger);
  addActionErrorsAndWarnings(result, action);

  return result;
}

/** What is wrong with the trigger and the action of a new keybind, each from its own field. An empty field has no errors. */
export function validateKeybindFields(trigger: string, action: string): { triggerErrors: string[]; actionErrors: string[] } {
  // Any action completes the trigger, which may also start with a key table or be `chain`.
  const keybind = `${trigger}=ignore`;
  const actionError = action === "" ? undefined : validateAction(action).error;
  let triggerErrors: string[] = [];
  if (trigger !== "" && findKeybindDelimiter(keybind) !== trigger.length) {
    triggerErrors = ["Enter only the keys here, and choose the action in the next field"];
  } else if (trigger !== "") {
    triggerErrors = validateKeybind(keybind).errors;
  }
  return { triggerErrors, actionErrors: actionError === undefined ? [] : [actionError] };
}

const FUTURE_ACTION_NAME_PATTERN = /^[a-z][a-z0-9_]*$/;
const UNKNOWN_ACTION_ERROR_PATTERN = /^Unknown action: "([^"]+)"$/;

/** The note for an action a newer Ghostty may have, or null for a name no action could have. */
export function unknownActionWarning(name: string): string | null {
  return FUTURE_ACTION_NAME_PATTERN.test(name)
    ? `Action "${name}" is not in Spectre's Ghostty target. Ghostty runtime support is unverified.`
    : null;
}

/**
 * Validate source-file keybind syntax without coupling imports to Spectre's
 * pinned action-name list. Structurally valid future action names remain
 * reviewable; known actions still receive their parameter validation.
 */
export interface ImportedKeybindValidationResult extends ValidationResult {
  runtimeDependentWarnings: string[];
}

export function validateImportedKeybind(
  keybind: string
): ImportedKeybindValidationResult {
  const validation = validateKeybind(keybind);
  const runtimeWarnings: string[] = [];
  const errors = validation.errors.filter((error) => {
    const warning = unknownActionWarning(error.match(UNKNOWN_ACTION_ERROR_PATTERN)?.[1] ?? "");
    if (warning === null) return true;
    runtimeWarnings.push(warning);
    return false;
  });

  return {
    valid: errors.length === 0,
    errors,
    warnings: [...validation.warnings, ...runtimeWarnings],
    runtimeDependentWarnings: runtimeWarnings,
  };
}

// Helper to get autocomplete suggestions for actions
export function getActionSuggestions(partial: string): typeof KEYBIND_ACTIONS {
  const lower = partial.toLowerCase();
  return KEYBIND_ACTIONS.filter(a => a.action.includes(lower));
}

// Helper to get common keybind examples
export const KEYBIND_EXAMPLES = [
  { trigger: "ctrl+c", action: "copy_to_clipboard", description: "Copy selection" },
  { trigger: "ctrl+v", action: "paste_from_clipboard", description: "Paste" },
  { trigger: "ctrl+shift+t", action: "new_tab", description: "New tab" },
  { trigger: "ctrl+shift+n", action: "new_window", description: "New window" },
  { trigger: "ctrl+plus", action: "increase_font_size:1", description: "Increase font" },
  { trigger: "ctrl+minus", action: "decrease_font_size:1", description: "Decrease font" },
  { trigger: "ctrl+0", action: "reset_font_size", description: "Reset font size" },
  { trigger: "ctrl+shift+w", action: "close_tab", description: "Close tab" },
  { trigger: "f11", action: "toggle_fullscreen", description: "Toggle fullscreen" },
];
