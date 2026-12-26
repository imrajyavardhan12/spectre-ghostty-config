import type { ConfigOption } from "@/lib/schema/types";

/**
 * The text after "Default" in a setting row, or null when the row shouldn't show one
 * (empty defaults, lists, palettes and keybinds).
 */
export function formatDefaultText(option: ConfigOption): string | null {
  if (option.defaultText) return option.defaultText;

  switch (option.type) {
    case "boolean":
      return option.default ? "on" : "off";
    case "number":
      return option.default === null ? null : String(option.default);
    case "string":
      if (option.repeatable || option.default === "") return null;
      return option.id === "selection-word-chars"
        ? JSON.stringify(option.default)
        : option.default;
    case "enum":
      // Show the label the control shows, e.g. "None" for a default of "false".
      if (option.default === "") return null;
      return option.options.find((choice) => choice.value === option.default)?.label ?? option.default;
    case "color":
    case "duration":
      return option.default === "" ? null : option.default;
    default:
      return null;
  }
}
