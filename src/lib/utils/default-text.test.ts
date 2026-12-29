import { describe, expect, it } from "vitest";
import { allOptions, getOptionById } from "@/data/ghostty-options";
import { getDefaultOn } from "./config-options";
import { formatDefaultText } from "./default-text";

function defaultTextFor(id: string) {
  const option = getOptionById(id);
  if (!option) throw new Error(`missing option ${id}`);
  return formatDefaultText(option);
}

describe("defaults that differ by system", () => {
  it("has the ones of Ghostty 1.4.0 on Linux, and says so beside the setting", () => {
    const different = allOptions.filter((option) => option.linuxDefault !== undefined);
    expect(different.map((option) => [option.id, getDefaultOn(option, "macos"), getDefaultOn(option, "linux")])).toEqual([
      ["font-size", 13, 12],
      ["quit-after-last-window-closed", false, true],
      ["quick-terminal-autohide", true, false],
    ]);
    expect(different.filter((option) => !option.defaultText)).toEqual([]);
  });
});

describe("formatDefaultText", () => {
  it("shows booleans as on/off", () => {
    expect(defaultTextFor("mouse-hide-while-typing")).toBe("off");
    expect(defaultTextFor("cursor-click-to-move")).toBe("on");
  });

  it("shows numbers and enum values as written", () => {
    expect(defaultTextFor("window-padding-x")).toBe("2");
  });

  it("shows an enum default as the label the control shows", () => {
    expect(defaultTextFor("cursor-style")).toBe("Block");
    expect(defaultTextFor("window-subtitle")).toBe("None");
  });

  it("names the platforms when Ghostty's default differs between them", () => {
    expect(defaultTextFor("font-size")).toBe("13 on macOS, 12 elsewhere");
    expect(defaultTextFor("quit-after-last-window-closed")).toBe("on for Linux, off elsewhere");
  });

  it("names Ghostty's default when the control stays empty", () => {
    expect(defaultTextFor("background")).toBe("#282c34");
    expect(defaultTextFor("gtk-quick-terminal-namespace")).toBe("ghostty-quick-terminal");
    expect(defaultTextFor("shell-integration-features")).toBe("cursor,no-sudo,title,path");
  });

  it("shows no default for options Ghostty leaves unset", () => {
    expect(defaultTextFor("window-position-x")).toBeNull();
    expect(defaultTextFor("macos-option-as-alt")).toBeNull();
    expect(defaultTextFor("auto-update")).toBeNull();
  });

  it("quotes selection-word-chars so its whitespace is visible", () => {
    expect(defaultTextFor("selection-word-chars")).toMatch(/^".*"$/);
  });

  it("returns null for empty defaults, repeatable strings, palettes and keybinds", () => {
    expect(defaultTextFor("title")).toBeNull();
    expect(defaultTextFor("palette")).toBeNull();
    expect(defaultTextFor("keybind")).toBeNull();
  });
});
