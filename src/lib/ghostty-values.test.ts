import { describe, expect, it } from "vitest";
import { getOptionById } from "@/data/ghostty-options";
import { getVisibleChoices } from "@/lib/ghostty-versions";
import type { EnumOption } from "@/lib/schema/types";
import { validateSharedConfig } from "@/lib/security/validate-shared-config";
import { exportGhosttyConfig } from "@/lib/utils/config-export";
import { analyzeGhosttyConfig } from "@/lib/utils/config-import-analysis";
import { normalizeConfigValues } from "@/lib/utils/config-normalization";
import { validateConfigValue } from "@/lib/utils/config-validation";

// Expected results were read from Ghostty 1.4 (`+validate-config` and `+show-config`) and its Config.zig.

function imported(line: string) {
  const analysis = analyzeGhosttyConfig(line);
  return { config: { ...analysis.normalizedConfig }, code: analysis.diagnostics.find((d) => d.severity === "error")?.code };
}

const isValid = (id: string, value: unknown) => validateConfigValue(getOptionById(id)!, value).valid;

describe("choices match Ghostty's", () => {
  it.each([
    ["confirm-close-surface", "always"],
    ["fullscreen", "non-native-visible-menu"],
    ["fullscreen", "non-native-padded-notch"],
    ["macos-icon", "custom"],
    // Replaced spellings are kept as written: the release they were written for reads no other.
    ["window-decoration", "false"],
    ["macos-dock-drop-behavior", "window"],
    ["gtk-single-instance", "desktop"],
    ["gtk-tabs-location", "hidden"],
  ])("imports and exports %s = %s", (key, value) => {
    expect(imported(`${key} = ${value}`)).toEqual({ config: { [key]: value }, code: undefined });
    expect(exportGhosttyConfig({ [key]: value })).toContain(`${key} = ${value}\n`);
  });

  it.each([
    ["window-decoration", "1", "true"],
    ["window-decoration", "f", "false"],
    ["cursor-style-blink", "T", "true"],
    ["cursor-style-blink", "0", "false"],
    ["background-image-position", "center-center", "center"],
  ])("reads %s = %s as %s", (key, written, value) => {
    expect(imported(`${key} = ${written}`).config).toEqual({ [key]: value });
  });

  it.each([
    ["confirm-close-surface", "1"],
    ["fullscreen", "t"],
  ])("rejects %s = %s", (key, value) => {
    expect(imported(`${key} = ${value}`)).toEqual({ config: {}, code: "invalid-enum" });
  });

  it("reads what earlier versions saved", () => {
    const saved = { "confirm-close-surface": false, "gtk-tabs-location": "left" };
    expect({ ...normalizeConfigValues(saved) }).toEqual({ "confirm-close-surface": "false", "gtk-tabs-location": "left" });
    expect({ ...validateSharedConfig({ "confirm-close-surface": true }).config }).toEqual({ "confirm-close-surface": "true" });
  });
});

describe("a choice Ghostty removed", () => {
  const option = getOptionById("gtk-tabs-location") as EnumOption;
  const labels = (target: string, current: string) =>
    getVisibleChoices(option, target, false, current).map((choice) => choice.label);

  it("is offered to the releases that had it, and otherwise only while selected", () => {
    expect(labels("1.1.3", "top")).toContain("Left");
    expect(labels("1.4.0", "top")).toEqual(["Top", "Bottom", "Hidden"]);
    expect(labels("1.4.0", "left")).toEqual(["Top", "Bottom", "Left (removed in 1.2)", "Hidden"]);
  });

  it("is kept with a warning on import and on export for a release without it", () => {
    const analysis = analyzeGhosttyConfig("gtk-tabs-location = left");
    expect({ ...analysis.normalizedConfig }).toEqual({ "gtk-tabs-location": "left" });
    expect(analysis.diagnostics).toMatchObject([{ code: "removed-choice", severity: "warning" }]);

    const warning = "no longer accepted by Ghostty 1.4.0: gtk-tabs-location = left.";
    expect(exportGhosttyConfig(analysis.normalizedConfig, null, "1.4.0")).toContain(warning);
    expect(exportGhosttyConfig(analysis.normalizedConfig)).toContain(warning);
    expect(exportGhosttyConfig(analysis.normalizedConfig, null, "1.1.3")).not.toContain("no longer accepted");
  });
});

describe("numbers match Ghostty's", () => {
  it.each([
    ["window-width", 100.5, false],
    ["window-width", 100, true],
    ["window-width", -1, false],
    ["window-position-x", -32768, true],
    ["window-position-x", 32768, false],
    ["font-thicken-strength", 256, false],
    ["scrollback-limit-bytes", Number.MAX_SAFE_INTEGER, true],
    ["font-size", 13.5, true],
  ])("%s = %s is valid: %s", (id, value, expected) => {
    expect(isValid(id, value)).toBe(expected);
  });

  it.each([
    ["window-width = 1_000", { "window-width": 1000 }],
    ["window-width = -0", { "window-width": 0 }],
    ["window-position-y = -1_0", { "window-position-y": -10 }],
    ["font-size = 1_0.5", { "font-size": 10.5 }],
  ])("imports %s", (line, config) => {
    const result = imported(line).config;
    expect(Object.entries(result).map(([key, value]) => [key, Number(value) + 0])).toEqual(Object.entries(config));
    expect(exportGhosttyConfig(result)).toContain(` = ${Object.values(config)[0]}\n`);
  });

  it.each(["font-size = inf", "font-size = nan", "font-size = 0x10", "font-size = 1e39", "background-opacity = 1e400"])("says %s is valid but unsupported", (line) => {
    expect(imported(line)).toEqual({ config: {}, code: "unsupported-number-form" });
  });

  it("drops the fraction an earlier version saved for a whole-number option, also in share links", () => {
    const saved = { "window-width": 100.5, "font-size": 13.5 };
    const repaired = { "window-width": 100, "font-size": 13.5 };
    expect({ ...normalizeConfigValues(saved) }).toEqual(repaired);
    expect({ ...validateSharedConfig(saved).config }).toEqual(repaired);
  });
});

describe("a saved number the option can't hold", () => {
  // Zero is a real limit for these: no processes, no memory, no history, no clipboard writes.
  it.each([
    ["linux-cgroup-processes-limit", -1],
    ["linux-cgroup-memory-limit", -1],
    ["linux-cgroup-memory-limit", 0.5],
    ["scrollback-limit-bytes", -1],
    ["clipboard-write-limit-bytes", -1],
    ["window-position-x", 40000],
  ])("leaves %s unset instead of turning %s into a limit", (key, value) => {
    expect({ ...normalizeConfigValues({ [key]: value }) }).toEqual({});
    expect({ ...validateSharedConfig({ [key]: value }).config }).toEqual({});
  });

  it("keeps a huge limit Ghostty reads, as the largest exact number", () => {
    for (const key of ["scrollback-limit-bytes", "linux-cgroup-memory-limit"]) {
      expect({ ...normalizeConfigValues({ [key]: 1e16 }) }).toEqual({ [key]: Number.MAX_SAFE_INTEGER });
      expect({ ...validateSharedConfig({ [key]: 1e16 }).config }).toEqual({ [key]: Number.MAX_SAFE_INTEGER });
      expect({ ...normalizeConfigValues({ [key]: 2 ** 64 }) }).toEqual({});
    }
  });

  it("keeps an explicit zero", () => {
    expect(normalizeConfigValues({ "scrollback-limit-bytes": 0 })["scrollback-limit-bytes"]).toBe(0);
  });
});

describe("window padding saved by an earlier version", () => {
  it.each(["10%", "2.5", "2px", "2,", "1,2,3"])("clears %j, which Ghostty can't read", (value) => {
    const saved = { "window-padding-x": value, "window-padding-y": value, "font-size": 14 };
    expect({ ...normalizeConfigValues(saved) }).toEqual({ "font-size": 14 });
    const shared = validateSharedConfig(saved);
    expect({ ...shared.config }).toEqual({ "font-size": 14 });
    expect(shared.dropped.map(({ key }) => key)).toEqual(["window-padding-x", "window-padding-y"]);
  });

  // Presets stored padding as numbers until June 2026.
  it("reads a number as the text it stands for", () => {
    const saved = { "window-padding-x": 16, "window-padding-y": 0 };
    const text = { "window-padding-x": "16", "window-padding-y": "0" };
    expect({ ...normalizeConfigValues(saved) }).toEqual(text);
    expect({ ...validateSharedConfig(saved).config }).toEqual(text);
    expect({ ...normalizeConfigValues({ "window-padding-x": 2.5 }) }).toEqual({});
    expect({ ...validateSharedConfig({ "window-padding-x": -1 }).config }).toEqual({});
  });

  it.each(["0", "12", "2,4", " 2 , 4 "])("keeps %j as written", (value) => {
    expect({ ...normalizeConfigValues({ "window-padding-x": value }) }).toEqual({ "window-padding-x": value });
    expect({ ...validateSharedConfig({ "window-padding-x": value }).config }).toEqual({ "window-padding-x": value });
  });
});

describe("text Ghostty can't read, saved by an earlier version", () => {
  it.each([
    ["quick-terminal-size", "20"],
    ["adjust-cell-height", "10px"],
    ["shell-integration-features", "cursor,"],
    ["bold-color", "nocolor"],
    ["background-blur", "300"],
    ["theme", "light:Dracula"],
    ["resize-overlay-duration", "99999999999999999999s"],
  ])("clears %s = %j in saved settings and links", (key, value) => {
    const saved = { [key]: value, title: "ok" };
    expect({ ...normalizeConfigValues(saved) }).toEqual({ title: "ok" });
    const shared = validateSharedConfig(saved);
    expect({ ...shared.config }).toEqual({ title: "ok" });
    expect(shared.dropped.map((dropped) => dropped.key)).toEqual([key]);
  });

  it("removes the space durations allowed before a unit", () => {
    expect({ ...normalizeConfigValues({ "undo-timeout": "1 h 30 m" }) }).toEqual({ "undo-timeout": "1h 30m" });
  });

  it("keeps a bad line in a list, where the editor explains it", () => {
    const env = ["EDITOR=nvim", "OOPS"];
    expect({ ...normalizeConfigValues({ env }) }).toEqual({ env });
    expect({ ...validateSharedConfig({ env }).config }).toEqual({ env });
  });

  it("reads a number or a boolean as the text it stands for", () => {
    const saved = { "background-blur": 20, "font-synthetic-style": false };
    const text = { "background-blur": "20", "font-synthetic-style": "false" };
    expect({ ...normalizeConfigValues(saved) }).toEqual(text);
    expect({ ...validateSharedConfig(saved).config }).toEqual(text);
  });
});

describe("command palette entries", () => {
  const id = "command-palette-entry";
  const problems = (action: string) => {
    const { errors, warnings } = validateConfigValue(getOptionById(id)!, `title:a,action:${action}`);
    return [...errors, ...warnings].join(" ");
  };

  // Ghostty reads these with other rules than the same action in a keybind.
  it("needs the parameters a keybind can leave out", () => {
    expect(problems("copy_to_clipboard")).toContain("needs one of these parameters: mixed, plain, html, vt");
    expect(problems("copy_to_clipboard:mixed")).toBe("");
  });

  it("suggests a form Ghostty reads for a parameter with two parts", () => {
    for (const action of ["resize_split:up,10", "write_screen_file:open"]) {
      const suggestion = /"([^"]+)"\.$/.exec(problems(`"${action}"`))?.[1];
      expect(suggestion).toMatch(new RegExp(`^${action.split(":")[0]}:`));
      expect(problems(`"${suggestion}"`)).toBe("");
    }
  });

  it("keeps an action a newer Ghostty may have, with a warning", () => {
    const line = "title:Later,action:future_action:1";
    const { candidateConfig, diagnostics } = analyzeGhosttyConfig(`${id} = ${line}`);
    expect(candidateConfig[id]).toEqual(line);
    expect(diagnostics).toMatchObject([{ code: "keybind-runtime-dependent", severity: "warning" }]);
  });

  it("rejects the action that crashes Ghostty", () => {
    expect(imported(`${id} = title:a,action:"cursor_key:normal:a,application:b"`)).toEqual({ config: {}, code: "invalid-format" });
  });
});

describe("selection-word-chars", () => {
  const id = "selection-word-chars";

  it.each([" \t;,", "\\t;", "\\u{2502}|", "\\x41", "\\\\", "\\'\\\"", "\\u{10FFFF}"])("accepts %j", (text) => {
    expect(isValid(id, text)).toBe(true);
  });

  it.each(["\\|", "\\q", "a\\", "\\u003c", "\\u{}", "\\u{110000}", "\\x4", "\\0"])("rejects %j", (text) => {
    expect(isValid(id, text)).toBe(false);
    expect(imported(`${id} = ${text}`)).toEqual({ config: {}, code: "invalid-format" });
  });

  it("handles very long text, and share links drop it before looking at it", () => {
    const long = "a\\q".repeat(2_000_000);
    expect(isValid(id, long)).toBe(false);
    expect(validateSharedConfig({ [id]: long, title: "ok" }).config).toEqual({ title: "ok" });
  });

  it("repairs the broken escapes earlier versions offered, in saved settings and share links", () => {
    const broken = " \t`\\|:\\u003c\\u003e$";
    expect(normalizeConfigValues({ [id]: broken })[id]).toBe(" \t`|:<>$");
    expect(validateSharedConfig({ [id]: broken }).config[id]).toBe(" \t`|:<>$");
    expect(normalizeConfigValues({ [id]: " ;\\" })[id]).toBe(" ;\\\\");
    expect(normalizeConfigValues({ [id]: "a\\q\\t\\u{110000}" })[id]).toBe("a\\\\q\\t\\\\u{110000}");
    // An escaped backslash before the same characters is what the user meant.
    expect(normalizeConfigValues({ [id]: "\\\\|\\\\u003c" })[id]).toBe("\\\\|\\\\u003c");
  });
});

describe("whitespace and quotes survive an export", () => {
  it.each([
    ["title", "\tab\t"],
    ["title", '"ab"'],
    ["title", '"'],
    ["title", 'a"b'],
    ["title", " a b "],
    ["selection-word-chars", "\t;,"],
  ])("%s = %j", (key, value) => {
    expect(imported(exportGhosttyConfig({ [key]: value })).config).toEqual({ [key]: value });
  });
});

describe("keybinds saved by an earlier version", () => {
  it("reads the plain format under the name the picker used to give it", () => {
    const saved = { keybind: ["ctrl+c=copy_to_clipboard:text", "ctrl+x=text:copy_to_clipboard:text", "ctrl+y=text:a=copy_to_clipboard:text", "==new_tab"] };
    const repaired = { keybind: ["ctrl+c=copy_to_clipboard:plain", "ctrl+x=text:copy_to_clipboard:text", "ctrl+y=text:a=copy_to_clipboard:text", "==new_tab"] };
    expect({ ...normalizeConfigValues(saved) }).toEqual(repaired);
    expect(validateSharedConfig(saved)).toMatchObject({ config: repaired, dropped: [] });
  });
});
