import { describe, expect, it } from 'vitest';
import { analyzeGhosttyConfig } from '@/lib/utils/config-import-analysis';

describe('analyzeGhosttyConfig', () => {
  it('describes a valid config without applying it', () => {
    const analysis = analyzeGhosttyConfig(`
# Existing Ghostty config
font-size = 16
font-family = "JetBrains Mono"
cursor-style = bar
`);

    expect(analysis.candidateConfig).toEqual({
      'font-size': 16,
      'font-family': 'JetBrains Mono',
      'cursor-style': 'bar',
    });
    expect(analysis.normalizedConfig).toEqual(analysis.candidateConfig);
    expect(analysis.instructions).toEqual([
      {
        lineNumber: 3,
        key: 'font-size',
        rawValue: '16',
        normalizedValue: 16,
        disposition: 'retained',
        known: true,
      },
      {
        lineNumber: 4,
        key: 'font-family',
        rawValue: '"JetBrains Mono"',
        normalizedValue: 'JetBrains Mono',
        disposition: 'retained',
        known: true,
      },
      {
        lineNumber: 5,
        key: 'cursor-style',
        rawValue: 'bar',
        normalizedValue: 'bar',
        disposition: 'retained',
        known: true,
      },
    ]);
    expect(analysis.diagnostics).toEqual([]);
    expect(analysis.summary).toEqual({
      acceptedInstructionCount: 3,
      effectiveInstructionCount: 3,
      skippedLineCount: 0,
      resultingSettingCount: 3,
    });
    expect(analysis.hasMeaningfulInstruction).toBe(true);
  });

  it('normalizes unknown option values as unverified safe candidate data', () => {
    const analysis = analyzeGhosttyConfig(`
future-command = left=right
future-double = "double = value"
future-single = 'single = value'
future-empty =
future-quoted-empty = ""
future-unmatched = "literal
future-unmatched-single = '
`);

    expect(analysis.candidateConfig).toEqual({
      'future-command': 'left=right',
      'future-double': 'double = value',
      'future-single': 'single = value',
      'future-empty': '',
      'future-quoted-empty': '',
      'future-unmatched': '"literal',
      'future-unmatched-single': "'",
    });
    expect(Object.getPrototypeOf(analysis.candidateConfig)).toBeNull();
    expect(Object.getPrototypeOf(analysis.normalizedConfig)).toBeNull();
    expect(analysis.diagnostics).toHaveLength(7);
    expect(analysis.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'unknown-option',
          severity: 'warning',
          lineNumber: 2,
          key: 'future-command',
        }),
      ])
    );
    expect(analysis.instructions.every((instruction) => !instruction.known)).toBe(true);
  });

  it('retains the last repeated unknown value and reports every related line', () => {
    const analysis = analyzeGhosttyConfig(`
future-option = first
future-option = "second = value"
future-option =
`);

    expect(analysis.candidateConfig['future-option']).toBe('');
    expect(
      analysis.instructions.map((instruction) => instruction.disposition)
    ).toEqual(['overridden', 'overridden', 'retained']);
    expect(analysis.summary).toMatchObject({
      acceptedInstructionCount: 3,
      effectiveInstructionCount: 1,
      skippedLineCount: 0,
      resultingSettingCount: 1,
    });

    const unknownDiagnostics = analysis.diagnostics.filter(
      (diagnostic) => diagnostic.code === 'unknown-option'
    );
    expect(unknownDiagnostics).toHaveLength(1);
    expect(unknownDiagnostics[0]).toMatchObject({
      lineNumber: 4,
      relatedLineNumbers: [2, 3],
    });
  });

  it('handles many repeated unknown options with one effective value', () => {
    const source = Array.from(
      { length: 10_000 },
      (_, index) => `future-option = value-${index}`
    ).join('\n');

    const analysis = analyzeGhosttyConfig(source);

    expect(analysis.candidateConfig['future-option']).toBe('value-9999');
    expect(analysis.instructions).toHaveLength(10_000);
    expect(analysis.instructions[0].disposition).toBe('overridden');
    expect(analysis.instructions[9_999].disposition).toBe('retained');
    expect(analysis.diagnostics).toHaveLength(1);
    expect(analysis.diagnostics[0].relatedLineNumbers).toHaveLength(9_999);
    expect(analysis.diagnostics[0].relatedLineNumbers?.[0]).toBe(1);
    expect(analysis.diagnostics[0].relatedLineNumbers?.[9_998]).toBe(9_999);
    expect(analysis.summary).toMatchObject({
      acceptedInstructionCount: 10_000,
      effectiveInstructionCount: 1,
      skippedLineCount: 0,
      resultingSettingCount: 1,
    });
  });

  it('rejects unsafe or non-Ghostty unknown option names', () => {
    const analysis = analyzeGhosttyConfig(`
__proto__ = polluted
constructor = polluted
prototype = polluted
toString = polluted
future_option = invalid
Future-option = invalid
future--option = invalid
-future = invalid
future- = invalid
 = missing
future-option-2 = retained
`);

    expect(analysis.candidateConfig).toEqual({
      'future-option-2': 'retained',
    });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(
      analysis.diagnostics.filter(
        (diagnostic) => diagnostic.code === 'unsafe-option-name'
      )
    ).toHaveLength(9);
    expect(analysis.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'empty-key',
          severity: 'error',
          lineNumber: 11,
        }),
      ])
    );
    expect(
      analysis.instructions.filter(
        (instruction) => instruction.disposition === 'invalid'
      )
    ).toHaveLength(10);
    expect(analysis.summary.skippedLineCount).toBe(10);
  });

  it('keeps resets meaningful when they leave nothing set', () => {
    const analysis = analyzeGhosttyConfig(`
font-size =
cursor-style =
`);

    expect(analysis.candidateConfig).toEqual({});
    expect(analysis.normalizedConfig).toEqual({});
    expect(analysis.instructions.map((instruction) => instruction.disposition)).toEqual([
      'reset',
      'reset',
    ]);
    expect(analysis.summary.resultingSettingCount).toBe(0);
    expect(analysis.hasMeaningfulInstruction).toBe(true);
  });

  it('retains the last valid scalar occurrence and relates overridden lines to each winner', () => {
    const analysis = analyzeGhosttyConfig(`font-size = 14
font-size = invalid
font-size = 16
cursor-style = bar
cursor-style = underline`);

    expect(analysis.candidateConfig).toEqual({
      'font-size': 16,
      'cursor-style': 'underline',
    });
    expect(
      analysis.instructions.map((instruction) => instruction.disposition)
    ).toEqual([
      'overridden',
      'invalid',
      'retained',
      'overridden',
      'retained',
    ]);
    expect(
      analysis.diagnostics.filter(
        (diagnostic) => diagnostic.code === 'duplicate-overridden'
      )
    ).toEqual([
      expect.objectContaining({
        lineNumber: 1,
        key: 'font-size',
        rawValue: '14',
        relatedLineNumbers: [3],
        severity: 'warning',
      }),
      expect.objectContaining({
        lineNumber: 4,
        key: 'cursor-style',
        rawValue: 'bar',
        relatedLineNumbers: [5],
        severity: 'warning',
      }),
    ]);
    expect(analysis.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'invalid-number',
          lineNumber: 2,
        }),
      ])
    );
    expect(analysis.summary).toEqual({
      acceptedInstructionCount: 4,
      effectiveInstructionCount: 2,
      skippedLineCount: 1,
      resultingSettingCount: 2,
    });
  });

  it('clears earlier scalar and repeatable values on explicit resets before retaining later values', () => {
    const analysis = analyzeGhosttyConfig(`font-family = First
font-family = Second
font-size = 14
font-family =
font-size =
font-family = After
font-family = Fallback
font-size = invalid`);

    expect(analysis.candidateConfig).toEqual({
      'font-family': ['After', 'Fallback'],
    });
    expect(
      analysis.instructions.map((instruction) => instruction.disposition)
    ).toEqual([
      'overridden',
      'overridden',
      'overridden',
      'reset',
      'reset',
      'retained',
      'retained',
      'invalid',
    ]);

    const cleared = analysis.diagnostics.filter(
      (diagnostic) => diagnostic.code === 'reset-cleared-value'
    );
    expect(cleared).toEqual([
      expect.objectContaining({
        lineNumber: 1,
        rawValue: 'First',
        relatedLineNumbers: [4],
      }),
      expect.objectContaining({
        lineNumber: 2,
        rawValue: 'Second',
        relatedLineNumbers: [4],
      }),
      expect.objectContaining({
        lineNumber: 3,
        rawValue: '14',
        relatedLineNumbers: [5],
      }),
    ]);

    const resets = analysis.diagnostics.filter(
      (diagnostic) => diagnostic.code === 'explicit-reset'
    );
    expect(resets).toEqual([
      expect.objectContaining({
        severity: 'info',
        lineNumber: 4,
        key: 'font-family',
        relatedLineNumbers: [1, 2],
      }),
      expect.objectContaining({
        severity: 'info',
        lineNumber: 5,
        key: 'font-size',
        relatedLineNumbers: [3],
      }),
    ]);
    expect(analysis.summary).toEqual({
      acceptedInstructionCount: 7,
      effectiveInstructionCount: 4,
      skippedLineCount: 1,
      resultingSettingCount: 1,
    });
  });

  it('keeps each consecutive explicit reset meaningful for review', () => {
    const analysis = analyzeGhosttyConfig(`font-size =
font-size =`);

    expect(analysis.candidateConfig).toEqual({});
    expect(
      analysis.instructions.map((instruction) => instruction.disposition)
    ).toEqual(['reset', 'reset']);
    expect(analysis.summary).toEqual({
      acceptedInstructionCount: 2,
      effectiveInstructionCount: 2,
      skippedLineCount: 0,
      resultingSettingCount: 0,
    });
    expect(analysis.hasMeaningfulInstruction).toBe(true);
  });

  it('allows a later scalar value after an explicit reset', () => {
    const analysis = analyzeGhosttyConfig(`font-size = 14
font-size =
font-size = 16`);

    expect(analysis.candidateConfig['font-size']).toBe(16);
    expect(
      analysis.instructions.map((instruction) => instruction.disposition)
    ).toEqual(['overridden', 'reset', 'retained']);
    expect(analysis.summary).toMatchObject({
      acceptedInstructionCount: 3,
      effectiveInstructionCount: 2,
      skippedLineCount: 0,
      resultingSettingCount: 1,
    });
  });

  it('applies Ghostty file-level double-quote removal before known empty resets', () => {
    const analysis = analyzeGhosttyConfig(`font-family = Before
font-family = ""
font-family = After
font-family = ''
title = ""
command = ''
mouse-hide-while-typing = ""`);

    expect(analysis.candidateConfig).toEqual({
      'font-family': ['After', "''"],
      command: "''",
    });
    expect(analysis.normalizedConfig).toEqual(analysis.candidateConfig);
    expect(
      analysis.instructions.map((instruction) => instruction.disposition)
    ).toEqual([
      'overridden',
      'reset',
      'retained',
      'retained',
      'reset',
      'retained',
      'reset',
    ]);
    expect(
      analysis.diagnostics.filter(
        (diagnostic) => diagnostic.code === 'explicit-reset'
      )
    ).toEqual([
      expect.objectContaining({ lineNumber: 2, relatedLineNumbers: [1] }),
      expect.objectContaining({ lineNumber: 5, relatedLineNumbers: [] }),
      expect.objectContaining({ lineNumber: 7, relatedLineNumbers: [] }),
    ]);
    expect(analysis.summary.skippedLineCount).toBe(0);
  });

  it('lets a quoted empty scalar reset an earlier valid value', () => {
    const analysis = analyzeGhosttyConfig(`font-size = 16
font-size = ""`);

    expect(analysis.candidateConfig).toEqual({});
    expect(
      analysis.instructions.map((instruction) => instruction.disposition)
    ).toEqual(['overridden', 'reset']);
    expect(analysis.summary).toEqual({
      acceptedInstructionCount: 2,
      effectiveInstructionCount: 1,
      skippedLineCount: 0,
      resultingSettingCount: 0,
    });
  });

  it.each([
    ['font-family-bold', 'Bold One', 'Bold Two'],
    ['font-family-italic', 'Italic One', 'Italic Two'],
    ['font-family-bold-italic', 'Bold Italic One', 'Bold Italic Two'],
    ['font-feature', 'calt', 'liga'],
    ['font-variation', 'wght=400', 'wdth=90'],
    ['font-variation-bold', 'wght=600', 'wdth=95'],
    ['font-variation-italic', 'ital=1', 'slnt=-10'],
    ['font-variation-bold-italic', 'wght=600', 'ital=1'],
    ['font-codepoint-map', 'U+ABCD=Font One', 'U+1234=Font Two'],
    ['input', 'raw:first', 'raw:second'],
  ])('preserves repeated %s values in source order', (key, first, second) => {
    const analysis = analyzeGhosttyConfig(
      `${key} = ${first}\n${key} = ${second}`
    );

    expect(analysis.candidateConfig[key]).toEqual([first, second]);
    expect(
      analysis.instructions.map((instruction) => instruction.disposition)
    ).toEqual(['retained', 'retained']);
    expect(
      analysis.diagnostics.some(
        (diagnostic) => diagnostic.code === 'duplicate-overridden'
      )
    ).toBe(false);
  });

  it('preserves relative order for effective font and environment occurrences', () => {
    const analysis = analyzeGhosttyConfig(`font-family = Primary
env = FIRST=1
font-family = Fallback One
env = SECOND=2
font-family = Fallback Two
env = ""
env = AFTER=3`);

    expect(analysis.candidateConfig).toEqual({
      'font-family': ['Primary', 'Fallback One', 'Fallback Two'],
      env: 'AFTER=3',
    });
    expect(
      analysis.instructions.map((instruction) => instruction.disposition)
    ).toEqual([
      'retained',
      'overridden',
      'retained',
      'overridden',
      'retained',
      'reset',
      'retained',
    ]);
    expect(
      analysis.instructions
        .filter(
          (instruction) =>
            instruction.disposition === 'retained' ||
            instruction.disposition === 'reset'
        )
        .map((instruction) => [
          instruction.lineNumber,
          instruction.key,
          instruction.normalizedValue,
        ])
    ).toEqual([
      [1, 'font-family', 'Primary'],
      [3, 'font-family', 'Fallback One'],
      [5, 'font-family', 'Fallback Two'],
      [6, 'env', undefined],
      [7, 'env', 'AFTER=3'],
    ]);
    expect(analysis.summary).toMatchObject({
      acceptedInstructionCount: 7,
      effectiveInstructionCount: 5,
      skippedLineCount: 0,
      resultingSettingCount: 2,
    });
  });

  it('preserves Ghostty file-level resets, nested required paths, and optional paths', () => {
    const analysis = analyzeGhosttyConfig(`config-file = first
config-file = ""
config-file = second
config-file =
config-file = after-reset
gtk-custom-css = "?quoted-optional.css"
gtk-custom-css = ?optional.css
custom-shader = """"
custom-shader = ""?required.glsl""`);

    expect(analysis.candidateConfig).toEqual({
      'config-file': 'after-reset',
      'gtk-custom-css': ['?quoted-optional.css', '?optional.css'],
      'custom-shader': '"?required.glsl"',
    });
    expect(
      analysis.instructions.map((instruction) => instruction.disposition)
    ).toEqual([
      'overridden',
      'reset',
      'overridden',
      'reset',
      'retained',
      'retained',
      'retained',
      'ignored',
      'retained',
    ]);

    expect(
      analysis.diagnostics.filter(
        (diagnostic) => diagnostic.code === 'quoted-empty-path-ignored'
      )
    ).toEqual([
      expect.objectContaining({
        severity: 'info',
        lineNumber: 8,
        key: 'custom-shader',
        rawValue: '""""',
      }),
    ]);
    expect(analysis.summary).toEqual({
      acceptedInstructionCount: 8,
      effectiveInstructionCount: 6,
      skippedLineCount: 1,
      resultingSettingCount: 3,
    });
  });

  it('resets repeatable custom parsers after file-level quoted-empty normalization', () => {
    const analysis = analyzeGhosttyConfig(`font-variation = wght=400
font-variation = ""
clipboard-codepoint-map = U+2500=U+002D
clipboard-codepoint-map = ""`);

    expect(analysis.candidateConfig).toEqual({});
    expect(
      analysis.instructions.map((instruction) => instruction.disposition)
    ).toEqual(['overridden', 'reset', 'overridden', 'reset']);
    expect(
      analysis.diagnostics.filter(
        (diagnostic) => diagnostic.code === 'explicit-reset'
      )
    ).toEqual([
      expect.objectContaining({ lineNumber: 2, relatedLineNumbers: [1] }),
      expect.objectContaining({ lineNumber: 4, relatedLineNumbers: [3] }),
    ]);
    expect(analysis.summary).toMatchObject({
      acceptedInstructionCount: 4,
      effectiveInstructionCount: 2,
      skippedLineCount: 0,
      resultingSettingCount: 0,
    });
  });

  it('keeps an earlier valid scalar when a later occurrence is invalid', () => {
    const analysis = analyzeGhosttyConfig(`font-size = 16
font-size = invalid`);

    expect(analysis.candidateConfig['font-size']).toBe(16);
    expect(
      analysis.instructions.map((instruction) => instruction.disposition)
    ).toEqual(['retained', 'invalid']);
    expect(
      analysis.diagnostics.some(
        (diagnostic) => diagnostic.code === 'duplicate-overridden'
      )
    ).toBe(false);
    expect(analysis.summary).toMatchObject({
      acceptedInstructionCount: 1,
      effectiveInstructionCount: 1,
      skippedLineCount: 1,
    });
  });

  it('parses Ghostty boolean tokens exactly and rejects other values', () => {
    const trueTokens = ['1', 't', 'T', 'true'];
    const falseTokens = ['0', 'f', 'F', 'false'];

    for (const token of trueTokens) {
      expect(
        analyzeGhosttyConfig(`mouse-hide-while-typing = ${token}`).candidateConfig[
          'mouse-hide-while-typing'
        ]
      ).toBe(true);
    }
    for (const token of falseTokens) {
      expect(
        analyzeGhosttyConfig(`mouse-hide-while-typing = ${token}`).candidateConfig[
          'mouse-hide-while-typing'
        ]
      ).toBe(false);
    }

    const invalid = analyzeGhosttyConfig('mouse-hide-while-typing = yes');
    expect(invalid.candidateConfig).toEqual({});
    expect(invalid.instructions[0].disposition).toBe('invalid');
    expect(invalid.diagnostics[0]).toMatchObject({
      code: 'invalid-boolean',
      severity: 'error',
      lineNumber: 1,
      key: 'mouse-hide-while-typing',
    });
    expect(invalid.summary.skippedLineCount).toBe(1);
    expect(invalid.hasMeaningfulInstruction).toBe(false);
  });

  it('uses upstream numeric kinds and rejects partial or unsafe numbers', () => {
    expect(analyzeGhosttyConfig('font-size = 1.5e1').candidateConfig['font-size']).toBe(15);
    expect(
      analyzeGhosttyConfig('scrollback-limit-bytes = 0x10').candidateConfig[
        'scrollback-limit-bytes'
      ]
    ).toBe(16);
    expect(
      analyzeGhosttyConfig('scrollback-limit-bytes = 0o10').candidateConfig[
        'scrollback-limit-bytes'
      ]
    ).toBe(8);
    expect(
      analyzeGhosttyConfig('scrollback-limit-bytes = 0b10').candidateConfig[
        'scrollback-limit-bytes'
      ]
    ).toBe(2);
    expect(
      analyzeGhosttyConfig('window-position-x = -0x10').candidateConfig[
        'window-position-x'
      ]
    ).toBe(-16);
    expect(
      analyzeGhosttyConfig('font-thicken-strength = 255').candidateConfig[
        'font-thicken-strength'
      ]
    ).toBe(255);
    expect(
      analyzeGhosttyConfig('image-storage-limit = 4294967295').candidateConfig[
        'image-storage-limit'
      ]
    ).toBe(4294967295);
    expect(
      analyzeGhosttyConfig(
        'scrollback-limit-bytes = 9007199254740991'
      ).candidateConfig['scrollback-limit-bytes']
    ).toBe(Number.MAX_SAFE_INTEGER);

    for (const source of [
      'scrollback-limit-bytes = -1',
      'font-thicken-strength = 256',
      'window-position-x = 40000',
      'image-storage-limit = 4294967296',
      'font-size = 12abc',
      'font-size = Infinity',
      'font-size = 1e39',
    ]) {
      const analysis = analyzeGhosttyConfig(source);
      expect(analysis.candidateConfig).toEqual({});
      expect(analysis.diagnostics[0].code).toBe('invalid-number');
      expect(analysis.instructions[0].disposition).toBe('invalid');
    }

    const unsafeInteger = analyzeGhosttyConfig(
      'scrollback-limit-bytes = 9007199254740992'
    );
    expect(unsafeInteger.candidateConfig).toEqual({});
    expect(unsafeInteger.diagnostics[0]).toMatchObject({
      code: 'unsupported-number-range',
      severity: 'error',
    });
    expect(unsafeInteger.diagnostics[0].message).toMatch(/valid in Ghostty/i);
  });

  it('preserves finite f32 source values while checking f32 range', () => {
    const analysis = analyzeGhosttyConfig('font-size = 1e-50');

    expect(analysis.candidateConfig['font-size']).toBe(1e-50);
    expect(analysis.diagnostics[0].code).toBe('number-out-of-range');
  });

  it('retains finite f64 values beyond the f32 range', () => {
    const analysis = analyzeGhosttyConfig('faint-opacity = 1e39');

    expect(analysis.candidateConfig['faint-opacity']).toBe(1e39);
    expect(analysis.diagnostics[0]).toMatchObject({
      code: 'number-out-of-range',
      severity: 'warning',
    });
  });

  it('reports structured mouse multipliers as valid Ghostty syntax not yet representable by Spectre', () => {
    const analysis = analyzeGhosttyConfig(
      'mouse-scroll-multiplier = precision:0.1,discrete:3'
    );

    expect(analysis.candidateConfig).toEqual({});
    expect(analysis.diagnostics[0]).toMatchObject({
      code: 'unsupported-number-form',
      severity: 'error',
      key: 'mouse-scroll-multiplier',
    });
    expect(analysis.diagnostics[0].message).toMatch(/valid in Ghostty/i);

    for (const value of [
      'foo:1',
      'precision:bar',
      'precision:1,,discrete:3',
    ]) {
      const invalid = analyzeGhosttyConfig(
        `mouse-scroll-multiplier = ${value}`
      );
      expect(invalid.diagnostics[0].code).toBe('invalid-number');
      expect(invalid.diagnostics[0].message).not.toMatch(/valid in Ghostty/i);
    }
  });

  it('uses Ghostty mouse multiplier clamp bounds', () => {
    for (const value of ['0.05', '100']) {
      const analysis = analyzeGhosttyConfig(
        `mouse-scroll-multiplier = ${value}`
      );
      expect(analysis.diagnostics).toEqual([]);
    }

    for (const value of ['0.001', '10001']) {
      const analysis = analyzeGhosttyConfig(
        `mouse-scroll-multiplier = ${value}`
      );
      expect(analysis.diagnostics[0].code).toBe('number-out-of-range');
    }
  });

  it('retains out-of-range numbers with Ghostty clamp warnings', () => {
    const analysis = analyzeGhosttyConfig('cursor-opacity = 2');

    expect(analysis.candidateConfig['cursor-opacity']).toBe(2);
    expect(analysis.diagnostics[0]).toMatchObject({
      code: 'number-out-of-range',
      severity: 'warning',
      lineNumber: 1,
      key: 'cursor-opacity',
    });
    expect(analysis.summary.skippedLineCount).toBe(0);
  });

  it('accepts Ghostty terminal-relative colors only for supported options', () => {
    const valid = analyzeGhosttyConfig(`
cursor-color = cell-foreground
selection-background = cell-background
search-foreground = cell-background
`);
    expect(valid.candidateConfig).toEqual({
      'cursor-color': 'cell-foreground',
      'selection-background': 'cell-background',
      'search-foreground': 'cell-background',
    });

    const invalid = analyzeGhosttyConfig('background = cell-foreground');
    expect(invalid.candidateConfig).toEqual({});
    expect(invalid.diagnostics[0].code).toBe('invalid-color');
  });

  it('retains effective config-file directives without resolving included files', () => {
    const analysis = analyzeGhosttyConfig(`config-file = base
font-size = 16
config-file = "?quoted-optional"
config-file = ""
config-file = ?after
config-file = ""?required""`);

    expect(analysis.candidateConfig).toEqual({
      'font-size': 16,
      'config-file': ['?after', '"?required"'],
    });
    expect(
      analysis.instructions.map((instruction) => instruction.disposition)
    ).toEqual([
      'overridden',
      'retained',
      'overridden',
      'reset',
      'retained',
      'retained',
    ]);
    expect(
      analysis.diagnostics.filter(
        (diagnostic) => diagnostic.code === 'config-file-not-resolved'
      )
    ).toEqual([
      expect.objectContaining({
        severity: 'info',
        lineNumber: 5,
        key: 'config-file',
        rawValue: '?after',
      }),
      expect.objectContaining({
        severity: 'info',
        lineNumber: 6,
        key: 'config-file',
        rawValue: '""?required""',
      }),
    ]);
    expect(analysis.summary).toEqual({
      acceptedInstructionCount: 6,
      effectiveInstructionCount: 4,
      skippedLineCount: 0,
      resultingSettingCount: 2,
    });
  });

  it('preserves supported keybind forms and excludes invalid syntax without blocking future actions', () => {
    const analysis = analyzeGhosttyConfig(`keybind = clear
keybind = chain=goto_split:left
keybind = resize/ctrl+h=resize_split:left,10
keybind = resize/
keybind = ctrl+/=new_tab
keybind = ctrl+a=copy_to_clipboard
keybind = ctrl+a=copy_to_clipboard
keybind = ctrl+shift+x=future_action:arg
keybind = ctrl+x=future action
keybind = ctrl+c copy_to_clipboard
keybind = ctrl+ctrl+c=new_tab
keybind = chain=
keybind = global:chain=goto_split:left
keybind = resize/chain=goto_split:left`);

    expect(analysis.candidateConfig.keybind).toEqual([
      'clear',
      'chain=goto_split:left',
      'resize/ctrl+h=resize_split:left,10',
      'resize/',
      'ctrl+/=new_tab',
      'ctrl+a=copy_to_clipboard',
      'ctrl+a=copy_to_clipboard',
      'ctrl+shift+x=future_action:arg',
    ]);
    expect(
      analysis.instructions.map((instruction) => instruction.disposition)
    ).toEqual([
      'retained',
      'retained',
      'retained',
      'retained',
      'retained',
      'retained',
      'retained',
      'retained',
      'invalid',
      'invalid',
      'invalid',
      'invalid',
      'invalid',
      'invalid',
    ]);
    expect(
      analysis.diagnostics.filter(
        (diagnostic) => diagnostic.code === 'invalid-keybind'
      )
    ).toHaveLength(6);
    expect(analysis.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'keybind-runtime-dependent',
          severity: 'warning',
          lineNumber: 8,
          key: 'keybind',
        }),
      ])
    );
    expect(analysis.summary).toEqual({
      acceptedInstructionCount: 8,
      effectiveInstructionCount: 8,
      skippedLineCount: 6,
      resultingSettingCount: 1,
    });
  });

  it('imports equals and plus key triggers while rejecting invalid parameters, sequences, and flags', () => {
    const analysis = analyzeGhosttyConfig(`keybind = ctrl+==new_tab
keybind = ==text:=hello
keybind = ctrl+==text:
keybind = ctrl++=new_tab
keybind = ctrl+x=goto_split:banana
keybind = ctrl+x=new_tab:garbage
keybind = ctrl+x>>c=new_tab
keybind = global:global:ctrl+a=new_tab`);

    expect(analysis.candidateConfig.keybind).toEqual([
      'ctrl+==new_tab',
      '==text:=hello',
      'ctrl+==text:',
      'ctrl++=new_tab',
    ]);
    expect(
      analysis.instructions.map((instruction) => instruction.disposition)
    ).toEqual([
      'retained',
      'retained',
      'retained',
      'retained',
      'invalid',
      'invalid',
      'invalid',
      'invalid',
    ]);
    expect(
      analysis.diagnostics.filter(
        (diagnostic) => diagnostic.code === 'invalid-keybind'
      )
    ).toHaveLength(4);
    expect(analysis.summary).toMatchObject({
      acceptedInstructionCount: 4,
      effectiveInstructionCount: 4,
      skippedLineCount: 4,
    });
  });

  it('requires and validates Ghostty index=color palette syntax without positional fallback', () => {
    const analysis = analyzeGhosttyConfig(`palette = 0=ffffff
palette = 0b10=red
palette = 0o10=#123
palette = "0xF=medium spring green"
palette = +1=blue
palette = 1_0=yellow
palette = #ffffff
palette = nope=#ffffff
palette = 256=#ffffff
palette = 1=
palette = 2=not-a-color
palette = 3=cell-foreground`);

    expect(analysis.candidateConfig.palette).toEqual([
      '0=#ffffff',
      '2=red',
      '8=#123',
      '15=medium spring green',
      '1=blue',
      '10=yellow',
    ]);
    expect(
      analysis.instructions.map((instruction) => instruction.disposition)
    ).toEqual([
      'retained',
      'retained',
      'retained',
      'retained',
      'retained',
      'retained',
      'invalid',
      'invalid',
      'invalid',
      'invalid',
      'invalid',
      'invalid',
    ]);
    expect(analysis.diagnostics.map((diagnostic) => diagnostic.code)).toEqual([
      'palette-missing-separator',
      'invalid-palette-index',
      'invalid-palette-index',
      'empty-palette-color',
      'invalid-palette-color',
      'invalid-palette-color',
    ]);
    expect(analysis.summary).toEqual({
      acceptedInstructionCount: 6,
      effectiveInstructionCount: 6,
      skippedLineCount: 6,
      resultingSettingCount: 1,
    });
  });

  it('accepts Ghostty custom icon color lists', () => {
    const valid = analyzeGhosttyConfig(
      'macos-icon-screen-color = #112233, medium spring green, abc'
    );
    expect(valid.candidateConfig['macos-icon-screen-color']).toBe(
      '#112233, medium spring green, abc'
    );

    const invalid = analyzeGhosttyConfig(
      'macos-icon-screen-color = #112233, not-a-color'
    );
    expect(invalid.candidateConfig).toEqual({});
    expect(invalid.diagnostics[0].code).toBe('invalid-color');
  });

  it('diagnoses invalid enum, color, and duration values', () => {
    const analysis = analyzeGhosttyConfig(`
cursor-style = rainbow
background = definitely-not-a-color
resize-overlay-duration = 1.5s
`);

    expect(analysis.candidateConfig).toEqual({});
    expect(analysis.diagnostics.map((diagnostic) => diagnostic.code)).toEqual([
      'invalid-enum',
      'invalid-color',
      'invalid-duration',
    ]);
    expect(analysis.summary.skippedLineCount).toBe(3);
  });

  it('keeps valid settings when other known values are invalid', () => {
    const analysis = analyzeGhosttyConfig(`
font-size = 16
mouse-hide-while-typing = maybe
cursor-style = bar
`);

    expect(analysis.normalizedConfig).toEqual({
      'font-size': 16,
      'cursor-style': 'bar',
    });
    expect(analysis.summary).toMatchObject({
      acceptedInstructionCount: 2,
      effectiveInstructionCount: 2,
      skippedLineCount: 1,
      resultingSettingCount: 2,
    });
    expect(analysis.hasMeaningfulInstruction).toBe(true);
  });

  it('cannot apply a file with no meaningful instruction', () => {
    const analysis = analyzeGhosttyConfig(`
# Comment only
not an instruction
`);

    expect(analysis.candidateConfig).toEqual({});
    expect(analysis.normalizedConfig).toEqual({});
    expect(analysis.diagnostics).toEqual([
      {
        code: 'malformed-line',
        severity: 'warning',
        lineNumber: 3,
        message: 'Expected key = value syntax.',
      },
    ]);
    expect(analysis.summary.skippedLineCount).toBe(1);
    expect(analysis.hasMeaningfulInstruction).toBe(false);
  });

  it('keeps valid window padding as written and reports invalid padding', () => {
    expect(
      analyzeGhosttyConfig('window-padding-x = 2,4\nwindow-padding-y = 6').candidateConfig
    ).toEqual({ 'window-padding-x': '2,4', 'window-padding-y': '6' });

    const analysis = analyzeGhosttyConfig('window-padding-x = 10%');
    expect(analysis.candidateConfig).toEqual({});
    expect(analysis.diagnostics[0]).toMatchObject({ code: 'invalid-padding', severity: 'error' });
  });
});
