import { describe, expect, it } from "vitest";
import { allOptions } from "@/data/ghostty-options";
import { exportGhosttyConfig } from "@/lib/utils/config-export";
import { analyzeGhosttyConfig } from "@/lib/utils/config-import-analysis";
import { normalizeConfigValues } from "@/lib/utils/config-normalization";
import { decodeConfig, encodeConfig } from "@/lib/utils/url-share";

describe("normalizeConfigValues", () => {
  it("reads a renamed key as the option's current id", () => {
    expect(normalizeConfigValues({ "scrollback-limit": 20_000_000 })).toEqual({
      "scrollback-limit-bytes": 20_000_000,
    });
  });

  it("keeps a value equal to the default under either name", () => {
    expect(normalizeConfigValues({ "scrollback-limit": 50_000_000 })).toEqual({
      "scrollback-limit-bytes": 50_000_000,
    });
    expect(normalizeConfigValues({ "scrollback-limit-bytes": 50_000_000 })).toEqual({
      "scrollback-limit-bytes": 50_000_000,
    });
  });

  it("keeps explicit values that equal the default, including false, zero and empty-looking ones", () => {
    const config = {
      "link-osc8": true,
      "mouse-hide-while-typing": false,
      "window-position-x": 0,
      "clipboard-write": "allow",
      "font-size": 13,
    };
    expect(normalizeConfigValues(config)).toEqual(config);
  });

  it("drops only the values that leave an option to Ghostty", () => {
    expect(
      normalizeConfigValues({
        title: "",
        background: "",
        "copy-on-select": "",
        "macos-option-as-alt": "",
        "window-position-x": null,
        "font-size": undefined,
        palette: [],
        keybind: [],
        "font-family": [],
      })
    ).toEqual({});
  });

  it("drops palette colors Ghostty can't read, which the editor stored half typed up to 0.8.0", () => {
    expect(normalizeConfigValues({ palette: ["1=#ff00", "2=#00ff00", "3=re", "200=dark slate gray"] })).toEqual({
      palette: ["2=#00ff00", "200=dark slate gray"],
    });
    expect(normalizeConfigValues({ palette: ["1=#ff00"] })).toEqual({});
  });

  // A default in our schema can be wrong, change in a Ghostty release or differ per platform.
  // None of that may cost someone a setting they wrote down.
  it("carries every option's own default through import, export, a share link and a reload", () => {
    const lines = allOptions
      .filter((option) => option.default !== null && option.default !== "" && !Array.isArray(option.default))
      .map((option) => ({ id: option.id, line: `${option.id} = ${option.default}` }));
    expect(lines.length).toBeGreaterThan(100);

    const imported = analyzeGhosttyConfig(lines.map(({ line }) => line).join("\n")).normalizedConfig;
    expect(lines.filter(({ id }) => !(id in imported))).toEqual([]);

    const shared = decodeConfig(encodeConfig(imported))!;
    expect(shared.config).toEqual({ ...imported });
    expect(normalizeConfigValues(JSON.parse(JSON.stringify(imported)))).toEqual(imported);

    const exported = analyzeGhosttyConfig(exportGhosttyConfig(imported)).normalizedConfig;
    expect(exported).toEqual(imported);
  });

  it("keeps every explicit copy-on-select choice, because Ghostty's own default depends on the platform", () => {
    for (const choice of ["none", "primary", "clipboard", "both"]) {
      expect(normalizeConfigValues({ "copy-on-select": choice })).toEqual({ "copy-on-select": choice });
    }
    expect(normalizeConfigValues({ "copy-on-select": "" })).toEqual({});
  });

  it("turns the boolean an option held before it became an enum into its string choice", () => {
    expect(normalizeConfigValues({ "window-padding-balance": true })).toEqual({
      "window-padding-balance": "true",
    });
    expect(normalizeConfigValues({ "window-padding-balance": "equal" })).toEqual({
      "window-padding-balance": "equal",
    });
  });

  it("leaves booleans on boolean options, and on keys the schema doesn't know", () => {
    expect(normalizeConfigValues({ "mouse-hide-while-typing": true, "future-option": true })).toEqual({
      "mouse-hide-while-typing": true,
      "future-option": true,
    });
  });
});
