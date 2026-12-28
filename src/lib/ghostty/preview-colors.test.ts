import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import catalog from '../../../public/ghostty-themes.json';
import {
  contrastRatio,
  generateExtendedColors,
  getCellBackground,
  getCellForeground,
  getCursorColors,
  getShownBackground,
  PREVIEW_BACKDROP,
  resolvePreviewColors,
  resolveTitleColor,
  XTERM_COLORS,
} from './preview-colors';

type Cell = Parameters<typeof getCellForeground>[0];
const cell = (style: Partial<Cell> = {}): Cell => ({
  text: 'a', foreground: null, background: null, bold: false, faint: false, inverse: false, highlight: null, ...style,
});
const WINDOW = { background: '#101010', foreground: '#f0f0f0' };
const textOf = (style: Partial<Cell>, config: Record<string, unknown> = {}) =>
  getCellForeground(cell(style), resolvePreviewColors({ ...WINDOW, ...config })).text;
const fillOf = (style: Partial<Cell>, config: Record<string, unknown> = {}) =>
  getCellBackground(cell(style), resolvePreviewColors({ ...WINDOW, ...config }));

describe('resolvePreviewColors', () => {
  it("starts from Ghostty's own colors", () => {
    const colors = resolvePreviewColors({});

    expect(colors).toMatchObject({
      background: '#282c34', foreground: '#ffffff', cursor: '#ffffff', cursorText: '#282c34', bold: null,
      backgroundOpacity: 1, cursorOpacity: 1, faintOpacity: 0.5, minimumContrast: 1,
      highlights: {
        selection: { foreground: '#282c34', background: '#ffffff' },
        search: { foreground: '#000000', background: '#ffe082' },
        'search-selected': { foreground: '#000000', background: '#f2a57e' },
      },
    });
    expect(colors.palette).toHaveLength(256);
    expect([1, 15, 16, 21, 231, 232, 255].map((index) => colors.palette[index])).toEqual([
      '#cc6666', '#eaeaea', '#000000', '#0000ff', '#ffffff', '#080808', '#eeeeee',
    ]);
  });

  it('reads every form of color, and keeps the default for one Ghostty would refuse', () => {
    expect(resolvePreviewColors({ background: 'rgb:00/00/ff', foreground: 'black', 'cursor-color': 'fff' })).toMatchObject({
      background: '#0000ff', foreground: '#000000', cursor: '#ffffff',
    });
    expect(resolvePreviewColors({ background: '#12', 'bold-color': 'Bright', 'search-background': 'cell' })).toEqual(
      resolvePreviewColors({})
    );
  });

  it('takes palette entries by number, the last one for a number, and the old list of plain colors', () => {
    const { palette } = resolvePreviewColors({ palette: ['0=#000000', '2=00ff00', '0xF=#ffffff', '100=red', '2=#00ee00', '3=no'] });

    expect([0, 2, 3, 15, 100].map((index) => palette[index])).toEqual(['#000000', '#00ee00', '#f0c674', '#ffffff', '#ff0000']);
    expect(resolvePreviewColors({ palette: ['#111111', '#222222'] }).palette.slice(0, 2)).toEqual(['#111111', '#222222']);
  });

  it('keeps opacities and the contrast in the range Ghostty does', () => {
    const read = (value: unknown) => {
      const colors = resolvePreviewColors({
        'background-opacity': value, 'cursor-opacity': value, 'faint-opacity': value, 'minimum-contrast': value,
      });
      return [colors.backgroundOpacity, colors.cursorOpacity, colors.faintOpacity, colors.minimumContrast];
    };

    expect(read(-1)).toEqual([0, 0, 0, 1]);
    expect(read(50)).toEqual([1, 1, 1, 21]);
    expect(read('0.25')).toEqual([0.25, 0.25, 0.25, 1]);
    expect(read('')).toEqual([1, 1, 0.5, 1]);
  });

  it('generates the extended palette only from a palette color, and never over one that is set', () => {
    const extended = (config: Record<string, unknown>) => resolvePreviewColors(config).palette.slice(16);

    expect(extended({ 'palette-generate': true })).toEqual(XTERM_COLORS);
    expect(extended({ palette: ['1=#ff0000'] })).toEqual(XTERM_COLORS);
    const generated = extended({ 'palette-generate': true, palette: ['1=#ff0000', '20=#123456'] });
    expect(generated[0]).toBe('#282c34');
    expect(generated[4]).toBe('#123456');
    expect(generated[5]).not.toBe(XTERM_COLORS[5]);
  });
});

// The cases Ghostty tests its own `generate256Color` with.
describe('generateExtendedColors', () => {
  const { palette: ansi } = resolvePreviewColors({});
  const [black, white] = ['#000000', '#ffffff'];
  const corners = (colors: string[]) => [colors[0], colors[215]];
  const grays = (colors: string[]) => colors.slice(216).map((color) => contrastRatio(color, black));
  const ascending = (values: number[]) => [...values].sort((a, b) => a - b);

  it('runs from the background to the foreground in a dark theme, harmonious or not', () => {
    const colors = generateExtendedColors(ansi, black, white, false);

    expect(colors).toHaveLength(240);
    expect(corners(colors)).toEqual([black, white]);
    expect(grays(colors)).toEqual(ascending(grays(colors)));
    expect(generateExtendedColors(ansi, black, white, true)).toEqual(colors);
  });

  it('runs from dark to light in a light theme too, unless harmonious', () => {
    const colors = generateExtendedColors(ansi, white, black, false);
    const harmonious = generateExtendedColors(ansi, white, black, true);

    expect(corners(colors)).toEqual([black, white]);
    expect(grays(colors)).toEqual(ascending(grays(colors)));
    expect(corners(harmonious)).toEqual([white, black]);
    expect(grays(harmonious)).toEqual(ascending(grays(harmonious)).reverse());
  });

  it('has colors 1 to 6 at the other corners of the cube', () => {
    const colors = generateExtendedColors(ansi, black, white, false);
    const corner = (red: number, green: number, blue: number) => colors[red * 36 + green * 6 + blue];

    expect([corner(5, 0, 0), corner(0, 5, 0), corner(5, 5, 0), corner(0, 0, 5), corner(5, 0, 5), corner(0, 5, 5)]).toEqual(
      ansi.slice(1, 7)
    );
  });
});

describe('the colors of a cell', () => {
  it('are the window’s, or the ones of the palette', () => {
    expect(textOf({})).toEqual({ color: '#f0f0f0', alpha: 1 });
    expect(fillOf({})).toBeNull();
    expect(textOf({ foreground: 1 })).toEqual({ color: '#cc6666', alpha: 1 });
    expect(fillOf({ background: 1 })).toEqual({ color: '#cc6666', alpha: 1 });
  });

  it('swap for inverse text, at full strength', () => {
    const faded = { 'background-opacity': 0.5, 'background-opacity-cells': true };

    expect(textOf({ inverse: true }, faded)).toEqual({ color: '#101010', alpha: 1 });
    expect(fillOf({ inverse: true }, faded)).toEqual({ color: '#f0f0f0', alpha: 1 });
    expect(textOf({ inverse: true, foreground: 1, background: 2 })).toEqual({ color: '#b5bd68', alpha: 1 });
    expect(fillOf({ inverse: true, foreground: 1, background: 2 })).toEqual({ color: '#cc6666', alpha: 1 });
  });

  it('follow bold-color: plain text takes it, the first eight colors turn bright', () => {
    const colors = (bold: string) =>
      [{}, { foreground: 1 }, { foreground: 9 }, { foreground: 100 }].map(
        (style) => textOf({ bold: true, ...style }, { 'bold-color': bold }).color
      );

    expect(colors('')).toEqual(['#f0f0f0', '#cc6666', '#d54e53', XTERM_COLORS[84]]);
    expect(colors('bright')).toEqual(['#f0f0f0', '#d54e53', '#d54e53', XTERM_COLORS[84]]);
    expect(colors('#00ff00')).toEqual(['#00ff00', '#d54e53', '#d54e53', XTERM_COLORS[84]]);
    expect(textOf({}, { 'bold-color': '#00ff00' }).color).toBe('#f0f0f0');
  });

  it('fade faint text by faint-opacity', () => {
    expect(textOf({ faint: true }).alpha).toBe(0.5);
    expect(textOf({ faint: true }, { 'faint-opacity': 0.2 }).alpha).toBe(0.2);
  });

  it('fade a background of their own only with background-opacity-cells', () => {
    expect(fillOf({ background: 1 }, { 'background-opacity': 0.5 })).toEqual({ color: '#cc6666', alpha: 1 });
    expect(fillOf({ background: 1 }, { 'background-opacity': 0.5, 'background-opacity-cells': true })?.alpha).toBe(0.5);
  });

  it.each([
    ['selection', 'selection'],
    ['search', 'search'],
    ['search-selected', 'search-selected'],
  ] as const)('follow the settings of a %s, and can keep the colors of the cell', (highlight, setting) => {
    const style = { highlight, foreground: 1 };
    const config = { [`${setting}-foreground`]: '#00ff00', [`${setting}-background`]: '#0000ff', 'background-opacity': 0.5 };
    expect(textOf(style, config).color).toBe('#00ff00');
    expect(fillOf(style, config)).toEqual({ color: '#0000ff', alpha: 1 });

    const swapped = { [`${setting}-foreground`]: 'cell-background', [`${setting}-background`]: 'cell-foreground' };
    expect([textOf(style, swapped).color, fillOf(style, swapped)?.color]).toEqual(['#101010', '#cc6666']);
    // For inverse text, the cell's colors are the swapped ones.
    const inverse = { ...style, inverse: true };
    expect([textOf(inverse, swapped).color, fillOf(inverse, swapped)?.color]).toEqual(['#cc6666', '#101010']);
  });
});

describe('minimum-contrast', () => {
  it('replaces text too close to its cell with black or white, whichever stands out more', () => {
    expect(textOf({ foreground: 0 }).color).toBe('#1d1f21');
    expect(textOf({ foreground: 0 }, { 'minimum-contrast': 1.1 }).color).toBe('#1d1f21');
    expect(textOf({ foreground: 0 }, { 'minimum-contrast': 3 }).color).toBe('#ffffff');
    expect(textOf({ background: 15 }, { 'minimum-contrast': 3 }).color).toBe('#000000');
    expect(textOf({ foreground: 1 }, { 'minimum-contrast': 3 }).color).toBe('#cc6666');
  });

  it('counts how faint the text is, and draws the replacement at full strength', () => {
    const config = { 'minimum-contrast': 7 };

    expect(textOf({}, config)).toEqual({ color: '#f0f0f0', alpha: 1 });
    expect(textOf({ faint: true }, { ...config, 'faint-opacity': 0.1 })).toEqual({ color: '#ffffff', alpha: 1 });
  });

  it('leaves blocks and lines alone, but not an underline', () => {
    const colors = resolvePreviewColors({ ...WINDOW, 'minimum-contrast': 21 });
    for (const text of ['█', '─', '▀', '\ue0b0', '\u{1fb00}']) {
      expect(getCellForeground(cell({ text, foreground: 0 }), colors).text.color, text).toBe('#1d1f21');
    }
    expect(getCellForeground(cell({ text: '█', foreground: 0 }), colors).lines.color).toBe('#ffffff');
  });
});

describe('the cursor', () => {
  const cursorOn = (style: Partial<Cell>, config: Record<string, unknown> = {}) =>
    getCursorColors(cell(style), resolvePreviewColors({ ...WINDOW, ...config }));

  it('has the window’s colors the other way around, or its own', () => {
    expect(cursorOn({ foreground: 1 })).toEqual({
      cursor: { color: '#f0f0f0', alpha: 1 }, text: { color: '#101010', alpha: 1 },
    });
    expect(cursorOn({}, { 'cursor-color': '#ff0000', 'cursor-text': '#00ff00', 'cursor-opacity': 0.4 })).toEqual({
      cursor: { color: '#ff0000', alpha: 0.4 }, text: { color: '#00ff00', alpha: 1 },
    });
  });

  it('can follow the cell it is on', () => {
    const config = { 'cursor-color': 'cell-foreground', 'cursor-text': 'cell-background' };

    expect(cursorOn({ foreground: 1, background: 2 }, config)).toMatchObject({
      cursor: { color: '#cc6666' }, text: { color: '#b5bd68' },
    });
    expect(cursorOn({ foreground: 1, inverse: true }, config)).toMatchObject({
      cursor: { color: '#101010' }, text: { color: '#cc6666' },
    });
  });

  it('keeps its contrast to the cell', () => {
    expect(cursorOn({}, { 'cursor-color': '#111111', 'minimum-contrast': 3 }).cursor.color).toBe('#ffffff');
  });
});

describe('the background of the window', () => {
  it('lets the page through by background-opacity', () => {
    const shown = (opacity: unknown) =>
      getShownBackground(resolvePreviewColors({ background: '#ffffff', 'background-opacity': opacity }));

    expect([1, 2, 0, -1, 0.5].map(shown)).toEqual(['#ffffff', '#ffffff', PREVIEW_BACKDROP, PREVIEW_BACKDROP, '#8a8b8a']);
  });

  it('knows the color of the page behind the preview', () => {
    const css = readFileSync('src/app/globals.css', 'utf8');
    const dark = css.slice(css.indexOf('color-scheme: dark'));
    expect(/--background:\s*(#[0-9a-f]{6})/.exec(dark)?.[1]).toBe(PREVIEW_BACKDROP);
  });
});

describe('resolveTitleColor', () => {
  it('measures contrast as WCAG does', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#ffffff', '#767676')).toBeCloseTo(4.54, 2);
  });

  it('softens the text color where it stays readable, and uses more of it where it does not', () => {
    expect(resolveTitleColor('#000000', '#ffffff', 0.6)).toBe('#999999');
    // Rose Pine Dawn
    expect(resolveTitleColor('#faf4ed', '#575279', 0.6)).toBe('#575279');
    expect(resolveTitleColor('#ffffff', '#eeeeee', 0.6)).toBe('#000000');
    expect(resolveTitleColor('#101010', '#202020', 0.6)).toBe('#ffffff');
  });

  it.each([0.6, 1])('is readable in every built-in theme at strength %d', (strength) => {
    const faint = catalog.themes.filter(
      ({ background, foreground }) =>
        contrastRatio(resolveTitleColor(background, foreground, strength), background) < 4.5
    );
    expect(faint.map(({ name }) => name)).toEqual([]);
  });
});
