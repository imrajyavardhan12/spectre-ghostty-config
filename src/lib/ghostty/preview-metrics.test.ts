import { describe, expect, it } from 'vitest';
import { getCellMetrics, parseMetricModifier, resolveMetricModifiers } from './preview-metrics';

/** JetBrains Mono at 13 points on a Retina screen. */
const FACE = { width: 15.6, ascent: 26.52, descent: 7.8, size: 26 };

const adjust = (config: Record<string, unknown>) => getCellMetrics(FACE, resolveMetricModifiers(config));

describe('parseMetricModifier', () => {
  it('reads whole pixels and percentages, both as a change', () => {
    expect(parseMetricModifier('2')).toEqual({ add: 2 });
    expect(parseMetricModifier('-1')).toEqual({ add: -1 });
    expect(parseMetricModifier('50%')).toEqual({ multiply: 1.5 });
    expect(parseMetricModifier('-25%')).toEqual({ multiply: 0.75 });
    expect(parseMetricModifier('-150%')).toEqual({ multiply: 0 });
  });

  it('ignores what Ghostty rejects, and what is not set', () => {
    for (const text of ['', '1.5', '2px', '%', 'inf%', '2147483648', undefined, null, 3]) {
      expect(parseMetricModifier(text), String(text)).toBeNull();
    }
  });
});

describe('getCellMetrics', () => {
  // The expected numbers come from Ghostty's own `Metrics.zig`, run on this face with these settings.
  it.each([
    [{}, { width: 16, height: 34, baseline: 8, underlinePosition: 30, strikethroughPosition: 18, overlinePosition: 0 }],
    // The odd pixel goes above this text, and comes off below it when the row shrinks.
    [{ 'adjust-cell-height': '5' }, { height: 39, baseline: 10, underlinePosition: 33, strikethroughPosition: 21, overlinePosition: 3 }],
    [{ 'adjust-cell-height': '-5' }, { height: 29, baseline: 5, underlinePosition: 28, strikethroughPosition: 16, overlinePosition: -2 }],
    [{ 'adjust-cell-height': '20%' }, { height: 41, baseline: 11, underlinePosition: 34, strikethroughPosition: 22, overlinePosition: 4 }],
    [{ 'adjust-cell-height': '-100%' }, { height: 1, baseline: 0, underlinePosition: 14, strikethroughPosition: 2, overlinePosition: -16 }],
    // A percentage of the baseline is worked out before the row grows, one of the underline after it.
    [{ 'adjust-cell-height': '50%', 'adjust-font-baseline': '50%' }, { height: 51, baseline: 20 }],
    [{ 'adjust-cell-height': '50%', 'adjust-underline-position': '10%' }, { baseline: 16, underlinePosition: 43 }],
    [{ 'adjust-cell-height': '50%', 'adjust-overline-position': '-3' }, { overlinePosition: 6 }],
    [{ 'adjust-overline-position': '50%', 'adjust-strikethrough-thickness': '-9' }, { overlinePosition: 0, strikethroughThickness: 1 }],
    [{ 'adjust-underline-position': '-99', 'adjust-cursor-height': '-99' }, { underlinePosition: 0, cursorHeight: 1 }],
  ])('gives the same lengths as Ghostty for %j', (config, lengths) => {
    expect(adjust(config)).toMatchObject(lengths);
  });

  it('changes each thickness on its own, and leaves the cursor as tall as the font', () => {
    const thicknesses = { underlineThickness: 2, strikethroughThickness: 2, overlineThickness: 2, boxThickness: 2, cursorThickness: 1 };
    expect(adjust({ 'adjust-cell-height': '20' })).toMatchObject({ ...thicknesses, cursorHeight: 34 });
    for (const [id, metric] of [
      ['adjust-underline-thickness', 'underlineThickness'],
      ['adjust-strikethrough-thickness', 'strikethroughThickness'],
      ['adjust-overline-thickness', 'overlineThickness'],
      ['adjust-box-thickness', 'boxThickness'],
      ['adjust-cursor-thickness', 'cursorThickness'],
    ] as const) {
      expect(adjust({ [id]: '3' }), id).toMatchObject({ ...thicknesses, [metric]: thicknesses[metric] + 3 });
    }
  });

  it('keeps text in the middle of a wider cell, and at the left of a narrower one', () => {
    expect(adjust({}).textLeft).toBeCloseTo(0.2);
    expect(adjust({ 'adjust-cell-width': '10' }).textLeft).toBeCloseTo(5.2);
    // 5.8 pixels too narrow on each side: only the part of a pixel stays.
    expect(adjust({ 'adjust-cell-width': '-12' })).toMatchObject({ width: 4 });
    expect(adjust({ 'adjust-cell-width': '-12' }).textLeft).toBeCloseTo(-0.8);
  });

  it('never makes a cell or a line smaller than a pixel', () => {
    expect(getCellMetrics({ width: 0.06, ascent: 0.1, descent: 0.03, size: 0.1 })).toMatchObject({
      width: 1,
      height: 1,
      underlineThickness: 1,
    });
  });
});
