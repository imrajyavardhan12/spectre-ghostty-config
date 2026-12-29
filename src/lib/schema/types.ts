// Ghostty Configuration Schema Types

export type OptionType =
  | "string"
  | "number"
  | "boolean"
  | "enum"
  | "color"
  | "palette"
  | "keybind"
  | "duration";

export type Platform = "macos" | "linux" | "windows";

export type Category =
  | "fonts"
  | "colors"
  | "window"
  | "cursor"
  | "mouse"
  | "clipboard"
  | "keybinds"
  | "shell"
  | "application"
  | "quick-terminal"
  | "macos"
  | "linux"
  | "advanced";

export interface BaseConfigOption {
  id: string;
  name: string;
  description: string;
  type: OptionType;
  /**
   * What the control shows while the option isn't set. It never decides what is stored or exported:
   * a value the user set is kept even when it equals this. "" and null leave the control empty, either
   * because Ghostty has no default or because `defaultText` names it.
   */
  default: unknown;
  /** Ghostty's default on Linux, where it isn't the same as on macOS. `default` is the one on macOS then. */
  linuxDefault?: unknown;
  /** Shown as the default when `default` can't say it: it depends on the platform, device or Ghostty release, or the control stays empty. */
  defaultText?: string;
  category: Category;
  subcategory?: string;
  platform?: Platform[];
  sinceVersion?: string;
  /**
   * Ghostty renamed this option's key in release `in`. Earlier releases only know
   * `from`, which newer ones still accept, so imports map it here and exports
   * write it when the target predates the rename.
   */
  renamed?: { from: string; in: string };
  deprecated?: boolean;
  note?: string;
  hidden?: boolean; // Hide from settings UI (managed elsewhere)
}

export interface StringOption extends BaseConfigOption {
  type: "string";
  default: string;
  placeholder?: string;
  repeatable?: boolean;
  validValues?: ValueChoice[];
  /** Comma-separated flags Ghostty merges ("bell-features = audio,title"); otherwise one value. */
  multiValue?: boolean;
}

/** Scalar grammar from the pinned Ghostty Config.zig field type. */
export type NumberKind = "float" | "signed-integer" | "unsigned-integer";

interface NumberOptionBase extends BaseConfigOption {
  type: "number";
  default: number | null;
  linuxDefault?: number;
  /** The limits Ghostty holds the number to. */
  min?: number;
  max?: number;
  /** Ghostty starts with the number as it is, and holds it to the limits only when it reloads the config. */
  limitedOnReload?: boolean;
  /** Where the slider starts and ends, when that isn't at Ghostty's limits: they can be too far apart to drag between, or not exist. */
  sliderMin?: number;
  sliderMax?: number;
  step?: number;
}

export type NumberOption = NumberOptionBase &
  (
    | { numberKind: "float"; floatBits: 32 | 64; integerBits?: never }
    | {
        numberKind: "signed-integer" | "unsigned-integer";
        integerBits: 8 | 16 | 32 | 64;
        floatBits?: never;
      }
  );

export interface BooleanOption extends BaseConfigOption {
  type: "boolean";
  default: boolean;
  linuxDefault?: boolean;
}

/** A value the editor offers: a choice of an enum, or a suggestion for a text. */
export interface ValueChoice {
  value: string;
  label: string;
  description?: string;
  /** Release that introduced this value; absent means it predates 1.0. */
  sinceVersion?: string;
  /** Release that superseded this value. Ghostty still accepts it as an alias. */
  deprecatedIn?: string;
  /** Release that stopped accepting this value. */
  removedIn?: string;
}

export interface EnumOption extends BaseConfigOption {
  type: "enum";
  default: string;
  options: ValueChoice[];
}

export interface ColorOption extends BaseConfigOption {
  type: "color";
  default: string;
}

export interface PaletteOption extends BaseConfigOption {
  type: "palette";
  default: string[];
}

export interface KeybindOption extends BaseConfigOption {
  type: "keybind";
  default: string[];
}

export interface DurationOption extends BaseConfigOption {
  type: "duration";
  default: string;
  placeholder?: string;
}

export type ConfigOption =
  | StringOption
  | NumberOption
  | BooleanOption
  | EnumOption
  | ColorOption
  | PaletteOption
  | KeybindOption
  | DurationOption;

export interface ConfigCategory {
  id: Category;
  name: string;
  description?: string;
  icon?: string;
}

export interface ConfigGroup {
  id: string;
  name: string;
  category: Category;
  description?: string;
  options: ConfigOption[];
}

// Type for the config values store
export type ConfigValues = Record<string, unknown>;

// Hex color type
export type HexColor = `#${string}` | "";
