// The key names Ghostty reads in a keybind trigger (src/input/key.zig and Trigger.parse in src/input/Binding.zig).
// `ghostty-value-verdicts.test.ts` checks every name here against Ghostty's own answers.

/** Flags Ghostty reads before a trigger. `physical:` isn't one: it is only part of some old key names. */
export const TRIGGER_FLAGS = new Set(["all", "global", "unconsumed", "performable"]);

const range = (prefix: string, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => `${prefix}${from + index}`);

const PHYSICAL_KEYS = new Set([
  ...Array.from("abcdefghijklmnopqrstuvwxyz", (letter) => `key_${letter}`),
  ...range("digit_", 0, 9),
  ...range("numpad_", 0, 9),
  ...range("f", 1, 25),
  "backquote", "backslash", "bracket_left", "bracket_right", "comma", "equal", "intl_backslash", "intl_ro", "intl_yen",
  "minus", "period", "quote", "semicolon", "slash",
  "alt_left", "alt_right", "backspace", "caps_lock", "context_menu", "control_left", "control_right", "enter",
  "meta_left", "meta_right", "shift_left", "shift_right", "space", "tab", "convert", "kana_mode", "non_convert",
  "delete", "end", "help", "home", "insert", "page_down", "page_up",
  "arrow_down", "arrow_left", "arrow_right", "arrow_up",
  "num_lock", "numpad_add", "numpad_backspace", "numpad_clear", "numpad_clear_entry", "numpad_comma", "numpad_decimal",
  "numpad_divide", "numpad_enter", "numpad_equal", "numpad_memory_add", "numpad_memory_clear", "numpad_memory_recall",
  "numpad_memory_store", "numpad_memory_subtract", "numpad_multiply", "numpad_paren_left", "numpad_paren_right",
  "numpad_subtract", "numpad_separator", "numpad_up", "numpad_down", "numpad_right", "numpad_left", "numpad_begin",
  "numpad_home", "numpad_end", "numpad_insert", "numpad_delete", "numpad_page_up", "numpad_page_down",
  "escape", "fn", "fn_lock", "print_screen", "scroll_lock", "pause",
  "browser_back", "browser_favorites", "browser_forward", "browser_home", "browser_refresh", "browser_search", "browser_stop",
  "eject", "launch_app_1", "launch_app_2", "launch_mail",
  "media_play_pause", "media_select", "media_stop", "media_track_next", "media_track_previous",
  "power", "sleep", "audio_volume_down", "audio_volume_mute", "audio_volume_up", "wake_up",
  "copy", "cut", "paste",
]);

// Ghostty 1.1.x key names still accepted (Binding.zig
// `backwards_compatible_keys`), mapped to the key they now resolve to.
const LEGACY_KEYS: Record<string, string> = (() => {
  const map: Record<string, string> = {
    plus: "u:+",
    apostrophe: "u:'",
    grave_accent: "p:backquote",
    left_bracket: "p:bracket_left",
    right_bracket: "p:bracket_right",
    "physical:apostrophe": "p:quote",
    "physical:grave_accent": "p:backquote",
    "physical:left_bracket": "p:bracket_left",
    "physical:right_bracket": "p:bracket_right",
  };
  const digits = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
  digits.forEach((name, digit) => {
    map[name] = `u:${digit}`;
    map[`physical:${name}`] = `p:digit_${digit}`;
  });
  for (const direction of ["up", "down", "left", "right"]) {
    map[direction] = `p:arrow_${direction}`;
    map[`physical:${direction}`] = `p:arrow_${direction}`;
  }
  const keypad = [
    ...Array.from({ length: 10 }, (_, digit) => String(digit)),
    "add", "subtract", "multiply", "divide", "decimal", "enter", "equal",
    "separator", "left", "right", "up", "down", "page_up", "page_down",
    "home", "end", "insert", "delete", "begin",
  ];
  for (const name of keypad) {
    map[`kp_${name}`] = `p:numpad_${name}`;
    map[`physical:kp_${name}`] = `p:numpad_${name}`;
  }
  const sides: Array<[string, string]> = [
    ["shift", "shift"], ["control", "control"], ["alt", "alt"], ["super", "meta"],
  ];
  for (const [legacy, modern] of sides) {
    for (const side of ["left", "right"]) {
      map[`${side}_${legacy}`] = `p:${modern}_${side}`;
      map[`physical:${side}_${legacy}`] = `p:${modern}_${side}`;
    }
  }
  return map;
})();

/** The key a W3C code such as `KeyA` or `PageUp` names. Ghostty first tries it in lowercase, then with underscores. */
function fromW3C(code: string): string | null {
  if (!/^[A-Za-z0-9_]+$/.test(code)) return null;
  const lowercase = code.toLowerCase();
  if (PHYSICAL_KEYS.has(lowercase)) return lowercase;
  const snake = code.replace(/(?<!^)[A-Z0-9]/g, "_$&").toLowerCase();
  return PHYSICAL_KEYS.has(snake) ? snake : null;
}

/** Canonical identity for a trigger's key ("p:" physical, "u:" typed character), or null if Ghostty rejects it. */
export function canonicalKey(part: string): string | null {
  // An empty part comes from the second plus in `ctrl++`.
  if (part === "") return "u:+";
  if (PHYSICAL_KEYS.has(part)) return `p:${part}`;
  // Trigger hashing case-folds codepoints, so `ctrl+A` equals `ctrl+a`.
  if (Array.from(part).length === 1) return `u:${part.toLowerCase()}`;
  const physical = fromW3C(part);
  if (physical) return `p:${physical}`;
  if (part === "catch_all") return "catch_all";
  return Object.hasOwn(LEGACY_KEYS, part) ? LEGACY_KEYS[part] : null;
}
