import { describe, expect, it } from 'vitest';
import { getOptionById } from '@/data/ghostty-options';
import {
  validateConfigValue,
  validateGhosttyColor,
} from '@/lib/utils/config-validation';
import type { ColorOption, DurationOption, NumberOption } from '@/lib/schema/types';

const colorOption: ColorOption = {
  id: 'background',
  name: 'Background',
  description: 'Background color',
  type: 'color',
  default: '',
  category: 'colors',
};

const durationOption: DurationOption = {
  id: 'resize-overlay-duration',
  name: 'Resize Overlay Duration',
  description: 'How long to show the resize overlay.',
  type: 'duration',
  default: '750ms',
  category: 'window',
};

const numberOption: NumberOption = {
  id: 'cursor-opacity',
  name: 'Cursor Opacity',
  description: 'Opacity of the cursor.',
  type: 'number',
  numberKind: 'float',
  floatBits: 64,
  default: 1,
  category: 'cursor',
  min: 0,
  max: 1,
};

describe('validateConfigValue', () => {
  it('validates general Ghostty colors without terminal-relative extensions', () => {
    expect(validateGhosttyColor('#abc').valid).toBe(true);
    expect(validateGhosttyColor('medium spring green').valid).toBe(true);
    expect(validateGhosttyColor('cell-foreground').valid).toBe(false);
    expect(validateGhosttyColor('not-a-color').valid).toBe(false);
  });

  it('accepts Ghostty color syntax from docs and source', () => {
    expect(validateConfigValue(colorOption, '#aabbcc').valid).toBe(true);
    expect(validateConfigValue(colorOption, 'aabbcc').valid).toBe(true);
    expect(validateConfigValue(colorOption, '#abc').valid).toBe(true);
    expect(validateConfigValue(colorOption, 'black').valid).toBe(true);
    expect(validateConfigValue(colorOption, 'medium spring green').valid).toBe(true);
  });

  it('accepts terminal-relative colors only for supported Ghostty options', () => {
    const cursorColorOption: ColorOption = {
      ...colorOption,
      id: 'cursor-color',
      name: 'Cursor Color',
    };

    expect(
      validateConfigValue(cursorColorOption, 'cell-foreground').valid
    ).toBe(true);
    expect(
      validateConfigValue(cursorColorOption, 'cell-background').valid
    ).toBe(true);
    expect(validateConfigValue(colorOption, 'cell-foreground').valid).toBe(false);
  });

  it('rejects malformed color values and unknown color names', () => {
    const malformedHex = validateConfigValue(colorOption, '#12345');
    const unknownName = validateConfigValue(colorOption, 'not a real color');

    expect(malformedHex.valid).toBe(false);
    expect(malformedHex.errors).toContain('Use a hex color such as #RRGGBB, rgb:RR/GG/BB, rgbi:0.0/0.5/1.0, or a named X11 color.');
    expect(unknownName.valid).toBe(false);
    expect(unknownName.errors).toContain('Use a hex color such as #RRGGBB, rgb:RR/GG/BB, rgbi:0.0/0.5/1.0, or a named X11 color.');
  });

  it('accepts Ghostty duration sequences with documented units', () => {
    expect(validateConfigValue(durationOption, '1h30m').valid).toBe(true);
    expect(validateConfigValue(durationOption, '45s').valid).toBe(true);
    expect(validateConfigValue(durationOption, '750ms').valid).toBe(true);
    expect(validateConfigValue(durationOption, '100us').valid).toBe(true);
    expect(validateConfigValue(durationOption, '50µs').valid).toBe(true);
    expect(validateConfigValue(durationOption, '1w 2d').valid).toBe(true);
    expect(validateConfigValue(durationOption, '0').valid).toBe(true);
    expect(validateConfigValue(durationOption, '1h 0').valid).toBe(true);
  });

  it('rejects malformed duration values', () => {
    expect(validateConfigValue(durationOption, '1 h 30 m').errors).toEqual(['Put the unit right after the number, such as 1s.']);
    expect(validateConfigValue(durationOption, '99999999999999999999s').errors).toEqual(['Use a number up to 18446744073709551615.']);
    expect(validateConfigValue(durationOption, '1').errors).toContain('A duration without a unit is only valid when it is exactly 0.');
    expect(validateConfigValue(durationOption, '1.5s').errors).toContain('Duration values must use whole numbers followed by units.');
    expect(validateConfigValue(durationOption, '10fortnights').errors).toContain('Unknown duration unit "fortnights". Use y, w, d, h, m, s, ms, us, µs, or ns.');
  });

  it('warns when numeric values are outside the Ghostty clamp range', () => {
    const result = validateConfigValue(numberOption, 2);

    expect(result.valid).toBe(true);
    expect(result.warnings).toContain('Ghostty will clamp values above 1 down to 1.');
  });

  it('rejects non-finite numeric values', () => {
    const result = validateConfigValue(numberOption, Number.NaN);

    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Enter a valid number.');
  });

  // Ghostty's WindowPadding.parseCLI: split at the first comma, trim spaces and tabs, parseInt(u32, _, 10).
  it.each(['window-padding-x', 'window-padding-y'])('accepts one or two whole numbers for %s', (id) => {
    const option = getOptionById(id)!;
    for (const value of ['', '0', '2', '2,4', '2, 4', ' 2 ,\t4 ', '+5', '-0', '1_000', '4294967295,0']) {
      expect(validateConfigValue(option, value), value).toMatchObject({ valid: true, normalizedValue: value });
    }
  });

  it.each(['window-padding-x', 'window-padding-y'])('rejects what Ghostty cannot read for %s', (id) => {
    const option = getOptionById(id)!;
    for (const value of [' ', 'abc', '-3', '1.5', '10%', '2px', '2,', ',2', ',', '2,4,6', '2 4', '0x10', '1_', '4294967296', 2]) {
      expect(validateConfigValue(option, value).valid, String(value)).toBe(false);
    }
  });

  it('checks very long padding text without slowing down', () => {
    const started = performance.now();
    expect(validateConfigValue(getOptionById('window-padding-x')!, `1${' '.repeat(100_000)}x`).valid).toBe(false);
    // Trimming with a regex like /[ \t]+$/ takes seconds on this input.
    expect(performance.now() - started).toBeLessThan(250);
  });

  it('names the sides in the padding error', () => {
    expect(validateConfigValue(getOptionById('window-padding-x')!, '10%').errors[0]).toContain('left,right');
    expect(validateConfigValue(getOptionById('window-padding-y')!, '10%').errors[0]).toContain('top,bottom');
  });
});
