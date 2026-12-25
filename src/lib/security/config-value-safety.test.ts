import { describe, expect, it } from "vitest";
import {
  containsConfigLineBreak,
  containsUnsafeValueCharacters,
  showTextDirection,
} from "@/lib/security/config-value-safety";

describe("config value safety", () => {
  it("flags line breaks that would split an exported config line", () => {
    for (const value of ["a\nb", "a\rb", ["ok", "a\nb"]]) {
      expect(containsConfigLineBreak(value), JSON.stringify(value)).toBe(true);
    }
  });

  it("accepts single-line values and non-string values", () => {
    for (const value of ["JetBrains Mono", "a\tb", ["ok", "fine"], 14, true, null]) {
      expect(containsConfigLineBreak(value), JSON.stringify(value)).toBe(false);
      expect(containsUnsafeValueCharacters(value), JSON.stringify(value)).toBe(false);
    }
  });

  it("rejects control and line-separator characters from untrusted values", () => {
    for (const value of [
      "a\nb",
      "a\rb",
      "a\x00b",
      "a\x1b[31mb",
      "a\x7fb",
      "a\u0085b",
      "a\u2028b",
      "a\u2029b",
      ["ok", "a\x1bb"],
    ]) {
      expect(containsUnsafeValueCharacters(value), JSON.stringify(value)).toBe(true);
    }
  });
});

describe("showTextDirection", () => {
  it("writes out characters that would reorder what the reader sees, and no others", () => {
    expect(showTextDirection("a\u202eb\u2066c")).toBe("a\\u{202e}b\\u{2066}c");
    expect(showTextDirection("título 日本 \u{1f469}\u200d\u{1f4bb}")).toBe("título 日本 \u{1f469}\u200d\u{1f4bb}");
  });
});
