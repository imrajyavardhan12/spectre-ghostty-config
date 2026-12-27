import { allOptions } from "../src/data/ghostty-options";
import { KEYBIND_ACTIONS } from "../src/lib/utils/keybind-validation";

/**
 * Sample values for every type an option can have in Ghostty's Config.zig. `generate-ghostty-value-verdicts.ts`
 * asks the real Ghostty which of them it accepts. Samples only need to be interesting, not right or wrong.
 */

const BOOLEANS = ["true", "false", "1", "0", "t", "f", "T", "F", "TRUE", "False", "yes", "no", "on", "off", "2"];

const INTEGERS = [
  "0", "1", "5", "007", "+5", "-0", "-1", "-5", "1_000", "1__0", "_1", "1_", "0x10", "0X1F", "0b101", "0o17", "0xg", "1.5", "1.0",
  "1e3", ".5", "5px", "5 5", "255", "256", "32767", "32768", "-32768", "-32769", "4294967295", "4294967296", "9007199254740991",
  "18446744073709551615", "18446744073709551616", "unlimited", "abc", "--5", "+", "-",
];

const FLOATS = [
  "0", "1", "13", "13.5", "-1", "-0.5", "+1.5", ".5", "5.", ".", "1e3", "1E-2", "1e", "1_0.5", "1_.5", "1e400", "1e39", "0x1p4", "0x1.8p1",
  "0x10", "inf", "-inf", "nan", "infinity", "1,5", "1.5.2", "1.5px", "50%", "abc", "--1", "+",
];

const DURATIONS = [
  "0", "00", "5", "5s", "5 s", "750ms", "1h30m", "1h 30m", "1h30", "1h 0", "0 5s", "1y2w3d4h5m6s7ms8us9ns", "8µs", "5S", "1.5s", "-5s", "+5s", "1_000ms",
  "s", "5x", "5sec", "5min", "5s,", "99999999999999999999s", "18446744073709551615y", "abc",
  "1 h 30 m", "0 5s", "0s 0", "5s 1h 0", "\"5s \"", "\" 5s\"", "5μs", "5 ", "18446744073709551616ns", "00000000000000000000005s",
];

const COLORS = [
  "#fff", "#ffffff", "ffffff", "fff", "#FFFFFF", "#ffff", "#fffff", "#fffffff", "#ffffffff", "#fffffffff", "#ffffffffffff", "#ggg", "#", "white",
  "White", "ForestGreen", "forest green", "medium spring green", "grey50", "nocolor", "rgb:ff/ff/ff", "rgb:f/f/f", "rgb:fff/fff/fff",
  "rgb:ffff/ffff/ffff", "rgb:ff/ff", "rgb:ff/ff/ff/ff", "rgb:fffff/f/f", "RGB:ff/ff/ff", "rgbi:0/0.5/1", "rgbi:1.0/1.0/1.0", "rgbi:1.5/0/0",
  "rgbi:-1/0/0", "rgb(1,2,3)", "0xffffff", "transparent", "cell-foreground", "cell-background", "bright", "\" bright\"", "\" red \"", "red,blue", "true", "none",
];

const TEXT = [
  "hello", "hello world", "\"quoted\"", "\"\"", "\"a", "a\"b", "'single'", "a=b", "a,b", "a:b", "true", "false", "default", "0", "#fff", "\\n", "\\", "ünï✓",
];

const PATHS = [
  "/no/such/file", "~/no/such/file", "no/such file", "?/no/such/file", "?\"/no/such/file\"", "\"?/no/such/file\"", "?", "?\"\"", "\"\"", "~", "a,b",
];

const CODEPOINT_RANGES = [
  "U+E000=Name", "U+E000-U+E0A0=Name", "U+E000-U+E0A0,U+F000=Name", "U+E000, U+F000=Name", "U+E000 = Name With Spaces", "U+E000=", "=Name", "U+E000",
  "E000=Name", "u+e000=Name", "U+e000=Name", "U+E0A0-U+E000=Name", "U+E000-=Name", "U+E000-E0A0=Name", "U+=Name", "U+110000=Name", "U+FFFFFFFF=Name", "U+ZZ=Name",
  "U+E000,=Name", ",U+E000=Name", "U+E000 - U+E0A0=Name", "U+E000-U+E0A0-U+F000=Name", "U+2500=U+002D", "U+2500=U+ZZ", "U+2500=-", "U+0041=a=b", "Name",
  "U+E000-U+E0A0,=Name", "U+E000-U+E0A0, =Name", "U+E000-U+E0A0,,U+F000=Name", "U+E000,,U+F000=Name", "U+E000-U+E0A0 U+F000=Name", ",=Name", "U+1FFFFF=Name", "U+200000=Name",
  "U+2500=U+", "U+2500=U+25_00", "U+2500=U++25", "U+2500=U+-0", "U+2500=U+200000", "U+2500=u+zz",
];

/** Types with a format of their own. */
export const TYPE_SAMPLES: Record<string, string[]> = {
  bool: BOOLEANS,
  u8: INTEGERS,
  i16: INTEGERS,
  u32: INTEGERS,
  u64: INTEGERS,
  Limit: INTEGERS,
  f32: FLOATS,
  f64: FLOATS,
  Duration: DURATIONS,
  Color: COLORS,
  TerminalColor: COLORS,
  BoldColor: COLORS,
  ColorList: [...COLORS, "red, blue", "red,,blue", "red, ,blue", ",red", "red,", ",", "red,nocolor", Array(64).fill("red").join(","), Array(65).fill("red").join(",")],
  Palette: [
    "0=#fff", "0=ffffff", "0 = #ffffff", "15=red", "16=#ffffff", "255=#ffffff", "256=#ffffff", "-1=#ffffff", "+1=#ffffff", "0x1=#ffffff", "0b1=#ffffff",
    "0o7=#ffffff", "1_0=#ffffff", "a=#ffffff", "0=", "0", "=#ffffff", "0=nocolor", "0=rgb:ff/ff/ff", "0=#fff,1=#000", "0:#ffffff", "#ffffff", "0==#fff", "1.0=#fff",
  ],
  "[]const u8": TEXT,
  FontStyle: TEXT,
  RepeatableString: [...TEXT, "-calt", "calt=0", "calt off", "+liga", "ss01=2", "-calt, -liga", "cal", "toolong", "\"calt\" 1", "ss01=x"],
  Path: PATHS,
  RepeatablePath: PATHS,
  WorkingDirectory: ["home", "inherit", "/no/such/dir", "~/no/such/dir", "relative/dir", "\"home\"", "\"\"", "HOME"],
  Command: ["fish", "/bin/zsh -l", "direct:nvim foo", "shell:nvim foo", "direct: nvim", "shell:", "other:nvim", "\"nvim\"", "DIRECT:nvim", "direct:", "\"shell: \"", "\" \"", "shell:direct:"],
  SelectionWordChars: [" \t'\"", "\\t", "\\n", "\\\\", "\\", "\\q", "\\x41", "\\x4", "\\u{41}", "\\u{}", "\\u{110000}", "\\u0041", "abc", "│", "\\'\\\"", "\\0"],
  WindowPadding: [
    "0", "2", "2,4", "2, 4", " 2 , 4", "2,", ",4", "2,4,6", "2 4", "2.5", "-1", "-0", "+2", "1_0", "0x10", "2px", "4294967295", "4294967296", "abc", "2,abc", ",",
  ],
  MetricModifier: [
    "0", "1", "-1", "+1", "20%", "-20%", "+20%", "15.5%", "-150%", "0%", "%", "20 %", " 20%", "1.5", "1_0", "1_0%", "0x10", "0x1p4%", "inf%", "nan%", "1e1%", "1e1", "abc",
    "abc%", "20%%", "2147483647", "2147483648", "-2147483648", "-2147483649", "10px", "007", "\" 20%\"", "\"20 \"", "-2_0%",
  ],
  RepeatableFontVariation: [
    "wght=400", "wght = 400", "wght=400.5", "wght=-10", "wght=+10", "wght=1e2", "wght=1_0", "wght=inf", "wght=nan", "wght=0x10", "wght=", "wght", "=400", "wgh=400", "weight=400",
    "WGHT=400", "wg t=400", "wght:400", "wght=abc", "wght=400,slnt=-10", "wght=400 slnt=1", "'wght'=400", "wght==400", "wghé=1", "wé1=1",
  ],
  RepeatableCodepointMap: CODEPOINT_RANGES,
  RepeatableClipboardCodepointMap: CODEPOINT_RANGES,
  MouseScrollMultiplier: [
    ...FLOATS, "precision:0.1", "discrete:3", "precision:0.1,discrete:3", "precision:0.1, discrete:3", "discrete:3,precision:0.1", "precision:", "precision", "other:1",
    "precision:abc", "precision:1,2", "precision:1,precision:2", "precision:1,", "precision=1", "precision: 1", "precision :1", "Precision:1", "\"precision:1\"", "precision:\"1\"", "precision:\"1", "precision:1,,discrete:3", ",precision:1", "precision:0x10", "precision:1,\u00a0discrete:3", "precision:\"\\x31\"",
  ],
  BackgroundBlur: [...BOOLEANS, "20", "255", "256", "-1", "-0", "+5", "0x14", "1_0", "1.5", "radius", "macos-glass-regular", "macos-glass-clear", "macos-glass", "abc", "\" true\"", "\" 20\""],
  Theme: [
    "light:Dracula,dark:Nord", "dark:Nord,light:Dracula", "light:Dracula, dark:Nord", "light: Dracula , dark: Nord", "light:Dracula", "dark:Nord", "light:Dracula,", "Dracula,Nord",
    "light=Dracula,dark=Nord", "light:Dracula,dark:Nord,other:X", "other:Dracula", "light:,dark:Nord", "Light:Dracula,Dark:Nord", "light:Dracula,light:Nord,dark:Nord",
    "light:\"Dracula\",dark:\"Nord\"", "\" Dracula \"", "\"light:Dracula , dark:Nord\"", "light:Dracula,,dark:Nord", "light:Dracula,dark:Nord,", "/a:b", "a,b", "light:Dracula,\u00a0dark:Nord", "light:Dracula\u00a0,dark:Nord", "light:\"a,b\",dark:c",
    "light:\"a\\u{D800}\",dark:b", "light:a\\u{D800},dark:b", "light:a\\u{110000},dark:b", "light:a\\q,dark:b", "light:\"a\"b\",dark:c", "light:\"a\"\"b\",dark:c",
  ],
  RepeatableStringMap: ["KEY=value", "KEY = value", "KEY=", "KEY", "=value", "KEY=a=b", "KEY=\"a b\"", "my key=value", "=", "KEY value"],
  RepeatableReadableIO: ["raw:hello", "raw:hello\\n", "raw:\\q", "raw:\\", "raw:", "path:/no/such/file", "path:", "path:~/x", "hello", "hello\\q", "hello\\", "other:hello", "RAW:hello", "\\x41", "\\x4", ":", "\\u{D800}", "\\\\u{D800}", "\\u{DFFF}", "\\u{E000}", "\\u{110000}"],
  RepeatableLink: ["regex:abc", "abc"],
  Keybinds: [
    "ctrl+a=new_tab", "ctrl + a = new_tab", "ctrl+a = new_tab", "a=new_tab", "ctrl+shift+a=new_tab", "shift+ctrl+a=new_tab", "ctrl+ctrl+a=new_tab", "ctrl+a+b=new_tab", "ctrl+=new_tab",
    "ctrl=new_tab", "+=new_tab", "ctrl++=new_tab", "==new_tab", "ctrl+==new_tab", "ctrl+plus=new_tab", "ctrl+equal=new_tab", "ctrl+a=", "ctrl+a", "=new_tab", "ctrl+a=nope",
    "ctrl+nope=new_tab", "hyper+a=new_tab", "cmd+a=new_tab", "command+a=new_tab", "super+a=new_tab", "opt+a=new_tab", "option+a=new_tab", "alt+a=new_tab", "control+a=new_tab", "CTRL+a=new_tab",
    "ctrl+A=new_tab", "ctrl+key_a=new_tab", "ctrl+KeyA=new_tab", "ctrl+physical:a=new_tab", "physical:a=new_tab", "ctrl+one=new_tab", "ctrl+digit_1=new_tab", "ctrl+1=new_tab", "ctrl+ö=new_tab",
    "ctrl+arrow_up=new_tab", "ctrl+up=new_tab", "ctrl+page_up=new_tab", "ctrl+f13=new_tab", "ctrl+f25=new_tab", "ctrl+f26=new_tab", "ctrl+space=new_tab", "ctrl+catch_all=new_tab", "catch_all=ignore",
    "ctrl+a>b=new_tab", "ctrl+a>ctrl+b=new_tab", "ctrl+a>=new_tab", ">a=new_tab", "ctrl+a>b>c=new_tab", "ctrl+a > b=new_tab",
    "global:ctrl+a=new_tab", "all:ctrl+a=new_tab", "unconsumed:ctrl+a=new_tab", "performable:ctrl+a=new_tab", "global:unconsumed:ctrl+a=new_tab", "global:global:ctrl+a=new_tab", "nope:ctrl+a=new_tab",
    "global:ctrl+a>b=new_tab", "all:ctrl+a>b=new_tab", "unconsumed:ctrl+a>b=new_tab", "performable:ctrl+a>b=new_tab",
    "clear", "clear=", "table/ctrl+a=new_tab", "table/", "table/=", "table/clear", "/ctrl+a=new_tab", "ta ble/ctrl+a=new_tab", "chain=new_tab", "chain=nope", "global:chain=new_tab", "ctrl+a>chain=new_tab",
    "ctrl+a=unbind", "ctrl+a=ignore", "ctrl+a=ignore:x", "ctrl+a=new_tab:x", "ctrl+a=new_tab ", "ctrl+a=text:hello", "ctrl+a=text:\\x15", "ctrl+a=text:\\q", "ctrl+a=text:", "ctrl+a=text",
    "ctrl+a=csi:17~", "ctrl+a=csi", "ctrl+a=esc:d", "ctrl+a=goto_tab:1", "ctrl+a=goto_tab:0", "ctrl+a=goto_tab:-1", "ctrl+a=goto_tab:x", "ctrl+a=goto_tab", "ctrl+a=goto_tab:1.5", "ctrl+a=goto_tab:0x1",
    "ctrl+a=move_tab:-1", "ctrl+a=move_tab:+1", "ctrl+a=move_tab", "ctrl+a=increase_font_size:1", "ctrl+a=increase_font_size:1.5", "ctrl+a=increase_font_size:-1", "ctrl+a=increase_font_size", "ctrl+a=set_font_size:12",
    "ctrl+a=scroll_page_fractional:-0.5", "ctrl+a=scroll_page_fractional:.5", "ctrl+a=scroll_page_fractional:inf", "ctrl+a=scroll_page_fractional:x", "ctrl+a=scroll_page_lines:-3", "ctrl+a=scroll_page_lines:99999",
    "ctrl+a=scroll_to_row:5", "ctrl+a=scroll_to_row:-5", "ctrl+a=jump_to_prompt:-1", "ctrl+a=jump_to_prompt:99999", "ctrl+a=adjust_selection:left", "ctrl+a=adjust_selection:nope", "ctrl+a=adjust_selection",
    "ctrl+a=new_split", "ctrl+a=new_split:right", "ctrl+a=new_split:auto", "ctrl+a=new_split:nope", "ctrl+a=goto_split:previous", "ctrl+a=goto_split:up", "ctrl+a=goto_split:top", "ctrl+a=goto_split", "ctrl+a=resize_split:up,10",
    "ctrl+a=resize_split:up, 10", "ctrl+a=resize_split:up", "ctrl+a=resize_split:10,up", "ctrl+a=resize_split:up,-1", "ctrl+a=resize_split:up,10,5", "ctrl+a=toggle_split_zoom", "ctrl+a=equalize_splits", "ctrl+a=goto_window:next",
    "ctrl+a=goto_window:up", "ctrl+a=goto_window", "ctrl+a=close_tab", "ctrl+a=close_tab:this", "ctrl+a=close_tab:other", "ctrl+a=close_tab:right", "ctrl+a=close_tab:nope", "ctrl+a=copy_to_clipboard", "ctrl+a=copy_to_clipboard:mixed",
    "ctrl+a=copy_to_clipboard:html", "ctrl+a=copy_to_clipboard:vt", "ctrl+a=copy_to_clipboard:plain", "ctrl+a=copy_to_clipboard:text", "ctrl+a=copy_to_clipboard:nope", "ctrl+a=copy_to_clipboard:", "ctrl+a=copy_url_to_clipboard", "ctrl+a=copy_title_to_clipboard",
    "ctrl+a=write_screen_file:open", "ctrl+a=write_screen_file:open,html", "ctrl+a=write_screen_file:open,nope", "ctrl+a=write_screen_file:nope", "ctrl+a=write_screen_file", "ctrl+a=write_scrollback_file:copy", "ctrl+a=write_selection_file:paste",
    "ctrl+a=inspector:toggle", "ctrl+a=inspector:nope", "ctrl+a=inspector", "ctrl+a=toggle_window_decorations", "ctrl+a=toggle_quick_terminal", "ctrl+a=toggle_command_palette", "ctrl+a=quit", "ctrl+a=crash:main", "ctrl+a=crash:nope",
    "ctrl+a=crash", "ctrl+a=search:hello", "ctrl+a=search:", "ctrl+a=search", "ctrl+a=start_search", "ctrl+a=end_search", "ctrl+a=navigate_search:next", "ctrl+a=navigate_search:up", "ctrl+a=activate_key_table:foo", "ctrl+a=activate_key_table_once:foo",
    "ctrl+a=activate_key_table", "ctrl+a=deactivate_key_table", "ctrl+a=deactivate_all_key_tables", "ctrl+a=set_surface_title:x", "ctrl+a=set_surface_title", "ctrl+a=set_tab_title:x", "ctrl+a=set_window_title:x", "ctrl+a=prompt_window_title",
    "ctrl+a=open_config", "ctrl+a=open_config:new_window", "ctrl+a=open_config:nope", "ctrl+a=reload_config", "ctrl+a=close_all_windows", "ctrl+a=undo", "ctrl+a=toggle_readonly", "ctrl+a=toggle_mouse_reporting", "ctrl+a=move_tab_to_new_window",
    ":=new_tab", "global::=new_tab", "ctrl+:=new_tab", "global:/=new_tab", "/=new_tab", "ctrl+>=new_tab", ">=new_tab", "global:=new_tab", ":a=new_tab", "global :a=new_tab", " a=new_tab", "ctrl+ =new_tab",
    '" ctrl+a=new_tab"', '"ctrl+a=new_tab "', '" =new_tab"', "ctrl+a> =new_tab", "physical:one=new_tab", "global:physical:one=new_tab", "physical:one>a=new_tab", "ctrl+a>global:b=new_tab", "ctrl+a>unconsumed:b=new_tab", "ctrl+a>physical:one=new_tab", "ctrl=ignore", "ctrl+a= new_tab", "ctrl+a=new_tab: ",
    "foo/ctrl+a=new_tab:", "foo/ctrl+a>b=new_tab", "foo/ ctrl+a=new_tab", "foo /ctrl+a=new_tab", "foo/global:ctrl+a=new_tab", "global:foo/ctrl+a=new_tab", "foo/chain=new_tab", "chain=copy_to_clipboard:plain", "chain= new_tab",
    "ctrl+a=paste_from_clipboard", "ctrl+a=paste_from_selection", "ctrl+a=cursor_key:a,b", "ctrl+a=cursor_key:a", "ctrl+a=cursor_key", "ctrl+a=NEW_TAB", "ctrl+a=new-tab",
  ],
  KeyRemapSet: [
    "ctrl=super", "ctrl = super", "left_ctrl=right_alt", "ctrl=ctrl", "cmd=ctrl", "opt=alt", "control=command", "shift=alt", "a=b", "ctrl=a", "ctrl=", "=ctrl", "ctrl", "ctrl+shift=alt", "ctrl=alt,shift=ctrl", "CTRL=super", "caps_lock=ctrl", "left_nope=ctrl",
    "right_super=left_super", "ctrl:super", "_ctrl=super", "left_cmd=right_opt", "left__ctrl=super", "\" ctrl=super\"", "\"ctrl=super \"", "ctrl=super=alt",
  ],
  RepeatableCommand: [
    "title:Foo,action:new_tab", "title:Foo, action:new_tab", "title:Foo,description:Bar,action:new_tab", "title:\"Foo, Bar\",action:new_tab", "title:Foo,action:\"text:a,b\"", "title:Foo", "action:new_tab", "title:Foo,action:nope", "title:,action:new_tab",
    "title:Foo,action:", "title:Foo,action:new_tab,other:x", "title=Foo,action=new_tab", "clear", "Clear", "title:Foo,action:goto_tab:1", "title:Foo,action:goto_tab", "Foo", "title:\"Foo,action:new_tab", "title:Foo,action:new_tab,",
    "title: Foo , action: new_tab", "Title:Foo,action:new_tab", "title:Foo,title:Bar,action:new_tab", "title:Fo\\qo,action:new_tab", "title:\"Fo\\qo\",action:new_tab", "title:a\\u{41},action:new_tab", "title:a,,action:new_tab", "title:a,action:unbind", "title:a,action:clear", "title:a,action:new_tab,description:", "title:\"a\\\",action:new_tab",
    "title:a,action:\"goto_tab:\\x31\"", "title:a,action:nope,action:new_tab", "title:a,action:\" new_tab\"", "title:a,action:text :b", "title:a,action:new_tab\u00a0,description:x", "title:a,\u00a0action:new_tab", "title:a,action:new_tab :", "title:a,action:new_tab: x", "title:a,action::", "title:a,action:NEW_TAB", "title:a,action:Bad Name", "\" clear\"", "title:a,action:text:b=c", "title:a,action:=new_tab",
  ],
  QuickTerminalSize: [
    "20%", "300px", "20%,300px", "300px,20%", "20%, 300px", " 20% , 300px ", "20", "300", "20.5%", "300.5px", "0%", "0px", "150%", "-20%", "-300px", "+20%", "+5px", "20%,", ",20%", "20%,300px,5%", "%", "px", "20 %", "300 px", "300PX", "abc", "4294967295px",
    "4294967296px", "1_0px", "0x10px", "1e1%", "inf%", "nan%", "20%%", "-0%", "-0x0%", "-0x1%", "-nan%", "-inf%", "-1e-50%", "1e39%", "\" 20%\"", "\"20% \"", ",", "20%\"",
  ],
};

const NUMBER_PARAMETERS = ["1", "0", "+1", "-1", "-0", "1.5", ".5", "1.", "1_0", "1__0", "0x1", "0x.8", "0x1.", "0x.", "0x", "0x1_0", "0x1__0", "0x_1", "0x1_", "0x1_.8", "-0X1.8P-1", "0x1p1_0", "0x1p", "1e2", "1e1_0", "1_.5", ".", "inf", "-Inf", "infinity", "nan", "99999", "32767", "32768", "-32768", "-32769", "18446744073709551615", "18446744073709551616", "9223372036854775807", "9223372036854775808", "", " 1", "x"];

/** Parameters for keybind actions, by their type in Binding.zig. Enum parameters are read from the source. */
export const ACTION_PARAMETER_SAMPLES: Record<string, string[]> = {
  "[]const u8": ["", "x"],
  f32: NUMBER_PARAMETERS,
  i16: NUMBER_PARAMETERS,
  usize: NUMBER_PARAMETERS,
  isize: NUMBER_PARAMETERS,
  WriteScreen: ["copy", "paste", "open"].flatMap((action) => [action, ...["plain", "vt", "html", "text", ""].map((format) => `${action},${format}`)]),
  SplitResizeParameter: ["up,10", "down,0", "left,65535", "right,65536", "up,-0", "up,-1", "up,1.5", "up,1_0", "up,+5", "up, 10", "up,10,5", "up", "up,", "10,up", "top,10", ""],
  CursorKey: ["application", "normal", "a,b"],
};

/** The same for command palette entries, which name the parts of a parameter. */
export const PALETTE_PARAMETER_SAMPLES: Record<string, string[]> = {
  ...ACTION_PARAMETER_SAMPLES,
  WriteScreen: ["copy", "open,html", "action:copy,emit:plain", "emit:vt, action:paste", "action:open,emit:html,", "action:open", "emit:html", "action:nope,emit:html", "action:open,emit:text", "action:open,emit:html,x:y", ""],
  SplitResizeParameter: ["up,10", "0:up,1:10", "1:0x10,0:left", "0:down,1:65535", "0:down,1:65536", "0:down,1:-1", "0:top,1:10", "0:up", ""],
};

/** Key names Ghostty doesn't have, or spells another way. */
export const KEY_NEAR_MISSES = [
  "return", "esc", "pageup", "pagedown", "PAGEUP", "ENTER", "KEY_A", "keya", "numpad0", "NUMPAD_0", "audio_mute", "media_next", "media_prev", "equals", "grave", "Plus", "Up", "kp0",
  "f0", "f26", "F25", "Return", "unidentified", "ctrl_left", "super_left", "physical:plus", "physical:a", "physical:key_a", ":", "/", ">", "\"", " ", "é", "👍", "👨‍👩‍👧", "e\u0301",
];

/** Samples for a plain enum: every value Ghostty names, plus near misses. */
export function enumSamples(tags: string[]): string[] {
  return [...tags, ...BOOLEANS, tags[0].toUpperCase(), tags[0].replaceAll("-", "_"), `${tags[0]},`, `${tags[0]}x`, "nope", "auto", "none", "default"];
}

/** Samples for a packed struct of flags ("a,no-b"): every flag Ghostty names, plus near misses. */
export function flagSamples(flags: string[]): string[] {
  const [first, second = first] = flags;
  return [
    ...flags, ...flags.map((flag) => `no-${flag}`), ...BOOLEANS, flags.join(","), `${first},no-${second}`, `${first}, no-${second}`, `${first} ,no-${second}`, `${first},no-${first}`,
    `${first},`, `,${first}`, `${first},,${second}`, ",", `${first},nope`, `no-no-${first}`, `no-`, `${first}=true`, first.toUpperCase(), `" ${first}"`, `" true"`, `no- ${first}`, `${first} ${second}`, `true,${first}`, "nope", "none", "all", "default",
  ];
}

/** Every value Spectre offers for an option: its choices, suggestions, placeholder, default and keybind actions. */
export function offeredValues(id: string): string[] {
  const option = allOptions.find((candidate) => candidate.id === id)!;
  if (option.type === "keybind") {
    return KEYBIND_ACTIONS.flatMap(({ action, hasParam, paramRequired, paramOptions = [] }) => [
      ...(hasParam && paramRequired !== false ? [] : [`ctrl+a=${action}`]),
      ...paramOptions.map((parameter) => `ctrl+a=${action}:${parameter}`),
    ]);
  }
  return [
    ...("options" in option ? option.options.map((choice) => choice.value) : []),
    ...("validValues" in option ? (option.validValues ?? []).map((choice) => choice.value) : []),
    "placeholder" in option ? option.placeholder : undefined,
    option.default,
  ].filter((value): value is string => typeof value === "string" && value !== "");
}
