import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import compatibility from "../../../compatibility.json";
import {
  GHOSTTY_BUILTIN_THEMES,
  GHOSTTY_BUILTIN_THEMES_ADDED_IN,
} from "@/data/ghostty-builtin-themes";
import {
  classifyThemeAppearance,
  parseThemeCatalog,
  serializeThemeCatalog,
  THEME_CATALOG_MAX_BYTES,
  type ThemeCatalog,
} from "./theme-catalog";

function validEntry(overrides: Record<string, unknown> = {}) {
  return {
    name: "Dracula",
    appearance: "dark",
    background: "#282a36",
    foreground: "#f8f8f2",
    palette: Array(16).fill("#000000"),
    ...overrides,
  };
}

describe("theme catalog", () => {
  describe("classifyThemeAppearance", () => {
    it("classifies dark, light, and mid-tone boundary backgrounds by BT.601 luminance", () => {
      expect(classifyThemeAppearance("#000000")).toBe("dark");
      expect(classifyThemeAppearance("#282a36")).toBe("dark");
      expect(classifyThemeAppearance("#7f7f7f")).toBe("dark");
      expect(classifyThemeAppearance("#808080")).toBe("light");
      expect(classifyThemeAppearance("#faf4ed")).toBe("light");
      expect(classifyThemeAppearance("#ffffff")).toBe("light");
      // Pure green has higher perceptual weight (0.587) than pure blue (0.114).
      expect(classifyThemeAppearance("#00ff00")).toBe("light");
      expect(classifyThemeAppearance("#0000ff")).toBe("dark");
    });

    it("falls back to dark on malformed color strings", () => {
      expect(classifyThemeAppearance("")).toBe("dark");
      expect(classifyThemeAppearance("not-a-hex")).toBe("dark");
    });
  });

  describe("parseThemeCatalog", () => {
    it("accepts a valid catalog and strips unexpected fields", () => {
      const sparsePalette = Array(16).fill("#000000");
      sparsePalette[15] = "";
      const parsed = parseThemeCatalog({
        version: 1,
        ghosttyVersion: "1.4.0",
        extra: "ignored",
        themes: [
          validEntry({
            cursorColor: "#f8f8f2",
            palette: sparsePalette,
            addedIn: "1.4.0",
            unexpected: true,
          }),
        ],
      });

      expect(parsed).toEqual({
        version: 1,
        ghosttyVersion: "1.4.0",
        themes: [
          {
            name: "Dracula",
            appearance: "dark",
            background: "#282a36",
            foreground: "#f8f8f2",
            cursorColor: "#f8f8f2",
            palette: sparsePalette,
            addedIn: "1.4.0",
          },
        ],
      });
    });

    it("rejects malformed shapes, wrong versions, unsafe names, and invalid colors", () => {
      expect(() => parseThemeCatalog(null)).toThrow(/JSON object/);
      expect(() => parseThemeCatalog({ version: 2, ghosttyVersion: "1.4.0", themes: [validEntry()] })).toThrow(
        /Unsupported theme catalog version/
      );
      expect(() => parseThemeCatalog({ version: 1, ghosttyVersion: "1.4.0", themes: [] })).toThrow(
        /invalid themes list/
      );
      expect(() =>
        parseThemeCatalog({ version: 1, ghosttyVersion: "1.4.0", themes: [validEntry({ name: "__proto__" })] })
      ).toThrow(/Invalid theme name/);
      expect(() =>
        parseThemeCatalog({ version: 1, ghosttyVersion: "1.4.0", themes: [validEntry({ name: "Bad\nName" })] })
      ).toThrow(/Invalid theme name/);
      expect(() =>
        parseThemeCatalog({ version: 1, ghosttyVersion: "1.4.0", themes: [validEntry({ name: "toString" })] })
      ).toThrow(/Invalid theme name/);
      expect(() =>
        parseThemeCatalog({ version: 1, ghosttyVersion: "1.4.0", themes: [validEntry({ name: "Bad\u2028Name" })] })
      ).toThrow(/Invalid theme name/);
      expect(() =>
        parseThemeCatalog({ version: 1, ghosttyVersion: "1.4.0", themes: [validEntry({ appearance: "auto" })] })
      ).toThrow(/Invalid appearance/);
      expect(() =>
        parseThemeCatalog({ version: 1, ghosttyVersion: "1.4.0", themes: [validEntry({ background: "red" })] })
      ).toThrow(/Invalid background\/foreground/);
      expect(() =>
        parseThemeCatalog({
          version: 1,
          ghosttyVersion: "1.4.0",
          themes: [validEntry({ palette: ["#000000"] })],
        })
      ).toThrow(/Invalid palette/);
      const badSlotPalette = Array(16).fill("#000000");
      badSlotPalette[3] = "not-a-color";
      expect(() =>
        parseThemeCatalog({
          version: 1,
          ghosttyVersion: "1.4.0",
          themes: [validEntry({ palette: badSlotPalette })],
        })
      ).toThrow(/Invalid palette/);
      expect(() =>
        parseThemeCatalog({
          version: 1,
          ghosttyVersion: "1.4.0",
          themes: [validEntry({ cursorColor: "javascript:alert(1)" })],
        })
      ).toThrow(/Invalid cursorColor/);
    });

    it("round-trips through serializeThemeCatalog", () => {
      const catalog: ThemeCatalog = {
        version: 1,
        ghosttyVersion: "1.4.0",
        themes: [validEntry() as ThemeCatalog["themes"][number]],
      };
      expect(parseThemeCatalog(JSON.parse(serializeThemeCatalog(catalog)))).toEqual(catalog);
    });
  });

  describe("committed public/ghostty-themes.json", () => {
    it("stays synchronized with compatibility.json and ghostty-builtin-themes.ts", () => {
      const rawText = readFileSync(
        resolve(process.cwd(), "public/ghostty-themes.json"),
        "utf8"
      );
      expect(Buffer.byteLength(rawText, "utf8")).toBeLessThan(THEME_CATALOG_MAX_BYTES);

      const catalog = parseThemeCatalog(JSON.parse(rawText));
      expect(serializeThemeCatalog(catalog)).toBe(rawText);
      expect(catalog.ghosttyVersion).toBe(compatibility.ghostty.stableVersion);
      expect(catalog.themes.map((t) => t.name)).toEqual([...GHOSTTY_BUILTIN_THEMES]);

      const addedInFromCatalog = Object.fromEntries(
        catalog.themes
          .filter((t) => t.addedIn !== undefined)
          .map((t) => [t.name, t.addedIn])
      );
      expect(addedInFromCatalog).toEqual(GHOSTTY_BUILTIN_THEMES_ADDED_IN);
    });
  });
});
