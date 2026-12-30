import type { Ghostty } from 'ghostty-web';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadEngine } from '@/test/load-engine';
import { mapConfigToTerminalOptions } from './config-mapper';
import type { CanvasProbe } from './preview-probe';
import { drawPreview } from './preview-renderer';
import { OVERLINE } from './preview-screen';

// Fonts with JetBrains Mono's proportions: 0.6 wide, 1.02 up, 0.3 down. "Narrow" isn't monospaced, and "Tall" looks
// half as big. "!=", "=>", "->" and "<=" are ligatures.
// Letter spacing breaks "->", and moves "<=" only once.
let ignoresFeatures = false;
const probe: CanvasProbe = {
  hasCharacter: () => true,
  // Rounded to whole pixels for each character, as browsers do on some screens.
  getWidth: (_, size, text) => Math.round(size * 0.6) * text.length,
  hasStyle: (family) => family !== '"Monaco"',
  measure: (family) => ({
    ascent: 1.02, descent: 0.3, width: 0.6, asciiHeight: 1, ideographWidth: null,
    xHeight: family === '"Tall"' ? 0.275 : 0.55,
    isMonospaced: family !== '"Narrow"',
  }),
  canSpace: (_, characters) => !/->|<=/.test(characters.join('')),
  keepsLigatures: (_, characters) => !characters.join('').includes('->'),
  splitLigatures: (_, characters) =>
    (characters.join('').match(/!=|=>|->|<=|./g) ?? []).map((group) => [...group]),
  findLigatureGlyph: (_, characters) => characters.length - 1,
};
vi.mock('./preview-probe', async (original) => ({
  ...(await original<typeof import('./preview-probe')>()),
  ignoresFontFeatures: () => ignoresFeatures,
  withCanvasProbe: (_: string, ask: (canvasProbe: CanvasProbe) => unknown) => ask(probe),
}));

interface Drawn {
  call: 'rect' | 'text';
  args: unknown[];
  color: string;
  alpha: number;
  font: string;
  /** Whether the browser may make up a style, when it draws text. */
  synthesis?: string;
  spacing?: string;
}

/** A canvas that keeps what is drawn on it. */
function fakeCanvas() {
  const drawn: Drawn[] = [];
  let origin = [0, 0];
  const context = {
    clearRect: () => {},
    setTransform: () => { origin = [0, 0]; },
    translate: (x: number, y: number) => { origin = [origin[0] + x, origin[1] + y]; },
    font: '',
    fillStyle: '',
    globalAlpha: 1,
    letterSpacing: '0px',
    fillRect(x: number, y: number, ...size: number[]) {
      const args = [origin[0] + x, origin[1] + y, ...size];
      drawn.push({ call: 'rect', args, color: this.fillStyle, alpha: this.globalAlpha, font: this.font });
    },
    fillText(text: string, x: number, y: number) {
      const args = [text, origin[0] + x, origin[1] + y];
      const synthesis = canvas.style.fontSynthesis;
      drawn.push({ call: 'text', args, color: this.fillStyle, alpha: this.globalAlpha, font: this.font, ...(synthesis && { synthesis }), ...(this.letterSpacing !== '0px' && { spacing: this.letterSpacing }) });
    },
  };
  const canvas = { width: 0, height: 0, style: {} as Record<string, string>, getContext: () => context };
  return { canvas: canvas as unknown as HTMLCanvasElement, drawn };
}

describe('drawPreview', () => {
  let ghostty: Ghostty;
  beforeAll(async () => {
    ghostty = await loadEngine();
  });
  afterEach(() => {
    ignoresFeatures = false;
    vi.unstubAllGlobals();
  });

  // At 20 pixels a cell is 12 by 26, with the baseline at 20. No padding, except in the tests about it.
  const NO_PADDING = { 'window-padding-x': '0', 'window-padding-y': '0' };
  const draw = (text: string, config: Record<string, unknown> = {}, box = { width: 120, height: 78 }) => {
    const fake = fakeCanvas();
    const options = mapConfigToTerminalOptions({ 'font-size': 20, ...NO_PADDING, ...config });
    const drawing = drawPreview(fake.canvas, ghostty, options, box, () => text);
    return { ...fake, drawing };
  };

  it('fills the box and says how many cells fit', () => {
    const { canvas, drawing, drawn } = draw(' ');

    expect(drawing).toMatchObject({ cols: 10, rows: 3 });
    expect([canvas.width, canvas.height]).toEqual([120, 78]);
    expect(drawn[0]).toMatchObject({ call: 'rect', args: [0, 0, 120, 78], color: '#282c34' });
  });

  it('keeps the padding clear around the cells, two points unless it is set', () => {
    const { drawing, drawn } = draw('a', { 'window-padding-x': undefined, 'window-padding-y': '10,20' });

    // 4 of 120 pixels wide and 30 of 78 high are taken.
    expect(drawing).toMatchObject({ cols: 9, rows: 1 });
    expect(drawn[0].args).toEqual([0, 0, 120, 78]);
    expect(drawn.find(({ call }) => call === 'text')?.args).toEqual(['a', 2, 30]);

    // Again from the start, as when the cursor blinks.
    drawing!.paint(true);
    expect(drawn.filter(({ call }) => call === 'text').map(({ args }) => args)).toEqual([['a', 2, 30], ['a', 2, 30]]);
  });

  it('rounds the padding down at the full resolution of the screen', () => {
    vi.stubGlobal('devicePixelRatio', 1.5);
    expect(draw('a', { 'window-padding-x': '3' }).drawn.find(({ call }) => call === 'text')?.args[1]).toBe(4);
  });

  describe('window-padding-color', () => {
    // Two rows of ten cells, 5 pixels in, with 7 to spare below. The first row is red but for its last cell.
    const paints = (color: string | undefined, text = `\x1b[?25l\x1b[41m${' '.repeat(9)}\r\n\x1b[42m${' '.repeat(10)}`) =>
      draw(text, { 'window-padding-x': '5', 'window-padding-y': '5', 'window-padding-color': color }, { width: 130, height: 69 })
        .drawn.slice(1).map(({ args, color: paint }) => [paint, ...args]);
    const [red, green] = ['#cc6666', '#b5bd68'];

    it.each([undefined, 'background', 'nonsense'])('leaves the padding alone for %s', (color) => {
      const drawn = paints(color);
      expect(drawn[0]).toEqual([red, 5, 5, 12, 26]);
      expect(drawn[drawn.length - 1]).toEqual([green, 113, 31, 12, 26]);
    });

    it('carries the colors at the sides on to the edges, and a row that is filled up or down', () => {
      const drawn = paints('extend');
      expect(drawn[0]).toEqual([red, 0, 5, 17, 26]);
      expect(drawn[1]).toEqual([red, 17, 5, 12, 26]);
      expect(drawn[9]).toEqual([green, 0, 31, 17, 38]);
      expect(drawn[10]).toEqual([green, 17, 31, 12, 38]);
      expect(drawn[drawn.length - 1]).toEqual([green, 113, 31, 17, 38]);
    });

    it('carries every row at the edge up or down when it always should', () => {
      expect(paints('extend-always')[0]).toEqual([red, 0, 0, 17, 31]);
    });

    it("doesn't count inverse text or a selection as a filled row, as Ghostty doesn't", () => {
      expect(paints('extend', `\x1b[?25l\x1b[7m${' '.repeat(10)}`)[0]).toEqual(['#ffffff', 0, 5, 17, 26]);
    });
  });

  it('draws at the full resolution of the screen', () => {
    vi.stubGlobal('devicePixelRatio', 2);
    const { canvas, drawing, drawn } = draw('a');

    expect(drawing).toMatchObject({ cols: 10, rows: 2 });
    expect([canvas.width, canvas.height]).toEqual([240, 156]);
    expect([canvas.style.width, canvas.style.height]).toEqual(['120px', '78px']);
    expect(drawn.find(({ call }) => call === 'text')?.font).toBe('40px "JetBrains Mono", monospace');
  });

  it('still draws when not even one cell fits, instead of leaving an old picture', () => {
    const { canvas, drawing, drawn } = draw('a', { 'font-size': 200 }, { width: 100, height: 50 });

    expect(drawing).toMatchObject({ cols: 1, rows: 1 });
    expect([canvas.width, canvas.height]).toEqual([100, 50]);
    expect(drawn.find(({ call }) => call === 'text')?.args[0]).toBe('a');
  });

  it('makes a row as tall as Ghostty does, where rounding the font first would add a pixel', () => {
    // 13 points on a Retina screen: 34.32 pixels, but 27 and 8 once rounded.
    expect(draw('a', { 'font-size': 26 }, { width: 160, height: 340 }).drawing).toMatchObject({ cols: 10, rows: 10 });
  });

  it('leaves the canvas alone while the box has no size', () => {
    const { canvas, drawing, drawn } = draw('a', {}, { width: 8, height: 0 });

    expect(drawing).toBeNull();
    expect(drawn).toEqual([]);
    expect(canvas.width).toBe(0);
  });

  it('asks for the text once the size of the screen is known', () => {
    const getText = vi.fn(() => ' ');
    drawPreview(fakeCanvas().canvas, ghostty, mapConfigToTerminalOptions({ 'font-size': 20, ...NO_PADDING }), { width: 120, height: 78 }, getText);

    expect(getText).toHaveBeenCalledWith(10, 3, true);
  });

  it('draws text on the baseline of its cell, in its style and color', () => {
    const { drawn } = draw('\r\n a\x1b[1mb\x1b[0;3;31mc\x1b[0;2md');

    expect(drawn.filter(({ call }) => call === 'text')).toEqual([
      { call: 'text', args: ['a', 12, 46], color: '#ffffff', alpha: 1, font: '20px "JetBrains Mono", monospace' },
      { call: 'text', args: ['b', 24, 46], color: '#ffffff', alpha: 1, font: 'bold 20px "JetBrains Mono", monospace' },
      { call: 'text', args: ['c', 36, 46], color: '#cc6666', alpha: 1, font: 'italic 20px "JetBrains Mono", monospace' },
      { call: 'text', args: ['d', 48, 46], color: '#ffffff', alpha: 0.5, font: '20px "JetBrains Mono", monospace' },
    ]);
  });

  it('puts every background under every glyph, so a glyph can reach into the next cell', () => {
    const { drawn } = draw('\x1b[?25l\x1b[41ma\x1b[42mb');
    const order = drawn.map(({ call, color, args }) => `${call} ${color} ${call === 'text' ? args[0] : ''}`);

    // One run: only the background differs.
    expect(order.slice(1)).toEqual(['rect #cc6666 ', 'rect #b5bd68 ', 'text #ffffff ab']);
  });

  it('draws underlines and strikethroughs across the cell', () => {
    const { drawn } = draw('\x1b[4ma\x1b[0;9mb');
    const lines = drawn.filter(({ call, args }) => call === 'rect' && args[3] === 1);

    expect(lines.map(({ args }) => args)).toEqual([[0, 23, 12, 1], [12, 14, 12, 1]]);
  });

  it('draws blocks and lines as shapes that meet the next cell, not from the font', () => {
    const { drawn } = draw('\x1b[?25l█▀▄▌▐─');

    expect(drawn.some(({ call }) => call === 'text')).toBe(false);
    expect(drawn.slice(1, 7).map(({ args }) => args)).toEqual([
      [0, 0, 12, 26],
      [12, 0, 12, 13],
      [24, 13, 12, 13],
      [36, 0, 6, 26],
      [54, 0, 6, 26],
      [60, 12, 12, 1],
    ]);
  });

  it.each([
    ['block', [[12, 0, 12, 26]]],
    ['bar', [[11, 0, 1, 26]]],
    ['underline', [[12, 23, 12, 1]]],
    ['block_hollow', [[12, 0, 12, 1], [12, 25, 12, 1], [12, 1, 1, 24], [23, 1, 1, 24]]],
  ])('draws a %s cursor, and takes it away again to blink', (style, rects) => {
    const { drawing, drawn } = draw('a', { 'cursor-style': style, 'cursor-color': '#ff0000', 'cursor-opacity': 0.5 });
    const cursor = () => drawn.filter(({ color }) => color === '#ff0000');
    expect(cursor().map(({ args, alpha }) => ({ args, alpha }))).toEqual(rects.map((args) => ({ args, alpha: 0.5 })));

    drawn.length = 0;
    drawing!.paint(false);
    expect(drawn[0].args).toEqual([0, 0, 120, 78]);
    expect(cursor()).toEqual([]);

    drawing!.paint(true);
    expect(cursor().map(({ args }) => args)).toEqual(rects);
  });

  it('draws a block cursor behind its text, which changes color with it, and other cursors in front', () => {
    const order = (style: string, cursorShown: boolean) => {
      const { drawing, drawn } = draw('\x1b[4ma\x1b[D', {
        'cursor-style': style, 'cursor-color': '#ff0000', 'cursor-text': '#00ff00',
      });
      drawn.length = 0;
      drawing!.paint(cursorShown);
      return drawn.slice(1).map(({ call, color }) => `${call} ${color}`);
    };

    expect(order('block', true)).toEqual(['rect #ff0000', 'rect #00ff00', 'text #00ff00']);
    expect(order('block', false)).toEqual(['rect #ffffff', 'text #ffffff']);
    expect(order('bar', true)).toEqual(['rect #ffffff', 'text #ffffff', 'rect #ff0000']);
  });

  it('covers both halves of a wide character with the cursor', () => {
    const { drawn } = draw('水\x1b[2D', { 'cursor-color': '#ff0000' });

    expect(drawn.find(({ color }) => color === '#ff0000')?.args).toEqual([0, 0, 24, 26]);
  });

  it('spaces cells and moves text by the adjust settings', () => {
    const { drawing, drawn } = draw('\r\n b', { 'adjust-cell-width': '8', 'adjust-cell-height': '10', 'adjust-font-baseline': '2' });

    expect(drawing).toMatchObject({ cols: 6, rows: 2 });
    // The second cell starts at 20 by 36. Its text goes 4 further right, and stands 13 above its bottom.
    expect(drawn.find(({ call }) => call === 'text')?.args).toEqual(['b', 24, 59]);
  });

  it('draws each line at its own place and thickness, the overline behind the text and the strikethrough over it', () => {
    const { drawn } = draw(`\x1b[?25l\x1b[4;9m${OVERLINE}a`, {
      'adjust-underline-position': '-2',
      'adjust-underline-thickness': '1',
      'adjust-overline-position': '-3',
      'adjust-overline-thickness': '2',
      'adjust-strikethrough-position': '4',
      'adjust-strikethrough-thickness': '3',
    });

    expect(drawn.slice(1).map(({ call, args }) => (call === 'text' ? 'text' : args))).toEqual([
      [0, 21, 12, 2],
      [0, -3, 12, 3],
      'text',
      [0, 18, 12, 4],
    ]);
  });

  it('cuts lines off a quarter of a cell outside it, as Ghostty does', () => {
    // A quarter of 26 is 6, so nothing starts above -6 or ends below 32.
    const lines = (config: Record<string, unknown>) =>
      draw(`\x1b[?25l\x1b[4;9m${OVERLINE} `, config).drawn.slice(1).map(({ args }) => args);

    expect(lines({ 'adjust-underline-position': '99', 'adjust-overline-position': '-99', 'adjust-strikethrough-position': '99' })).toEqual([
      [0, 31, 12, 1],
      [0, -6, 12, 1],
    ]);
    expect(lines({ 'adjust-underline-thickness': '99', 'adjust-overline-thickness': '99', 'adjust-strikethrough-thickness': '99' })).toEqual([
      [0, 0, 12, 32],
      [0, 0, 12, 32],
      [0, 14, 12, 18],
    ]);
  });

  it('draws box lines in their own thickness', () => {
    const box = (thickness: string) => draw('\x1b[?25l─', { 'adjust-box-thickness': thickness }).drawn[1].args;

    expect(box('3')).toEqual([0, 11, 12, 4]);
    expect(box('99')).toEqual([0, 0, 12, 32]);
  });

  it.each([
    // Six pixels of the bar would start 3 to the left, a quarter of the cell.
    ['bar', { 'adjust-cursor-thickness': '5' }, [[9, 0, 6, 26]]],
    ['bar', { 'adjust-cursor-height': '-7' }, [[11, 4, 1, 19]]],
    ['block', { 'adjust-cursor-height': '10' }, [[12, -5, 12, 36]]],
    ['block', { 'adjust-cell-height': '10' }, [[12, 5, 12, 26]]],
    ['underline', { 'adjust-cursor-thickness': '2', 'adjust-cursor-height': '-7' }, [[12, 23, 12, 3]]],
    ['block_hollow', { 'adjust-cursor-thickness': '1' }, [[12, 0, 12, 2], [12, 24, 12, 2], [12, 2, 2, 22], [22, 2, 2, 22]]],
    ['block_hollow', { 'adjust-cursor-thickness': '5' }, [[12, 0, 12, 26]]],
  ])('adjusts a %s cursor by %j', (style, config, rects) => {
    const { drawn } = draw('a', { 'cursor-style': style, 'cursor-color': '#ff0000', ...config });

    expect(drawn.filter(({ color }) => color === '#ff0000').map(({ args }) => args)).toEqual(rects);
  });

  it("asks for a sample of a bounded size, however many cells fit", () => {
    const getText = vi.fn(() => ' ');
    const options = mapConfigToTerminalOptions({ ...NO_PADDING, 'adjust-cell-width': '-100%', 'adjust-cell-height': '-100%' });
    const drawing = drawPreview(fakeCanvas().canvas, ghostty, options, { width: 1200, height: 900 }, getText);

    expect(drawing).toMatchObject({ cols: 1200, rows: 900 });
    expect(getText).toHaveBeenCalledWith(200, 100, false);
  });

  it('fades the window by background-opacity, and cells with a background of their own only when asked', () => {
    const fills = (config: Record<string, unknown>) =>
      draw('\x1b[41ma', { 'background-opacity': 0.5, ...config }).drawn.slice(0, 2).map(({ color, alpha }) => [color, alpha]);

    expect(fills({})).toEqual([['#282c34', 0.5], ['#cc6666', 1]]);
    expect(fills({ 'background-opacity-cells': true })).toEqual([['#282c34', 0.5], ['#cc6666', 0.5]]);
    // The glass of macOS has the color of the window. Cells fade as before.
    expect(fills({ 'background-opacity-cells': true, 'background-blur': 'macos-glass-regular' }))
      .toEqual([['#282c34', 0], ['#cc6666', 0.5]]);
  });

  /** The text drawn, and where it starts. */
  const texts = (text: string, config: Record<string, unknown> = {}, box?: { width: number; height: number }) =>
    draw(text, config, box).drawn.filter(({ call }) => call === 'text').map(({ args }) => [args[0], args[1]]);

  it('draws text that belongs together in one go, for its ligatures, and splits it where Ghostty does', () => {
    expect(texts('a=>b c')).toEqual([['a=>b', 0], ['c', 60]]);
    expect(texts('=\x1b[31m>')).toEqual([['=', 0], ['>', 12]]);
    expect(texts('=\x1b[4m>')).toEqual([['=', 0], ['>', 12]]);
    expect(texts('=\x1b[1m>')).toEqual([['=', 0], ['>', 12]]);
    expect(texts('fist\r\nfl=')).toEqual([['f', 0], ['is', 12], ['t', 36], ['f', 0], ['l=', 12]]);
    expect(texts('a█b')).toEqual([['a', 0], ['b', 24]]);
    // A contrast that has to change one of the colors.
    expect(texts('\x1b[41m=\x1b[47m>', { 'minimum-contrast': 3 })).toHaveLength(2);
  });

  it('keeps the character under the cursor out of ligatures unless told not to', () => {
    expect(texts('a!=b\x1b[2D')).toEqual([['a!', 0], ['=', 24], ['b', 36]]);
    expect(texts('a!=b\x1b[2D', { 'cursor-style': 'bar', 'font-shaping-break': 'no-cursor' })).toEqual([['a', 0], ['!=', 12], ['b', 36]]);
  });

  it('gives a ligature under a block cursor one color, by the cell that holds it', () => {
    const colors = (text: string) =>
      draw(text, { 'font-shaping-break': 'no-cursor', 'cursor-text': '#00ff00' })
        .drawn.filter(({ call }) => call === 'text').map(({ args, color }) => [args[0], color]);

    expect(colors('!=\x1b[2D')).toEqual([['!=', '#ffffff']]);
    expect(colors('!=\x1b[1D')).toEqual([['!=', '#00ff00']]);
    // No ligature: each character has a color of its own.
    expect(colors('ab\x1b[2D')).toEqual([['a', '#00ff00'], ['b', '#ffffff']]);
  });

  it('spaces text drawn in one go so that every character starts at its cell', () => {
    const spacing = (config: Record<string, unknown>) => {
      const [text] = draw('a=>b', config).drawn.filter(({ call }) => call === 'text');
      return [text.args[0], text.args[1], parseFloat(text.spacing ?? '0')];
    };

    // At 21 pixels a character is 12.6 wide, drawn as 13, and so is a cell.
    const [text, left, added] = spacing({ 'font-size': 21 });
    expect(text).toBe('a=>b');
    expect(left).toBeCloseTo(0.2);
    expect(added).toBe(0);
    expect(spacing({ 'adjust-cell-width': '5' })).toEqual(['a=>b', 2.5, 5]);
  });

  it('leaves spacing out of a ligature it would break, and puts the text around it in its own cells', () => {
    const { drawn } = draw('a->bc', { 'adjust-cell-width': '5' });

    expect(drawn.filter(({ call }) => call === 'text').map(({ args, spacing }) => [args[0], args[1], spacing])).toEqual([
      ['a', 2.5, undefined], ['->', 19.5, undefined], ['b', 53.5, undefined], ['c', 70.5, undefined],
    ]);
  });

  // Letter spacing breaks "->" here, like the ligatures of `liga` in Firefox. The others stand for those of `calt`.
  it.each([
    [['-calt'], ['a', '=', '>', 'b', '->', 'c', '<', '=', 'd']],
    [['-liga'], ['a', '=>', 'b', '-', '>', 'c', '<=', 'd']],
    [['-calt', '-liga'], ['a', '=', '>', 'b', '-', '>', 'c', '<', '=', 'd']],
    [[], ['a', '=>', 'b', '->', 'c', '<=', 'd']],
  ])('leaves out the ligatures that %j turns off where the browser ignores that', (features, expected) => {
    ignoresFeatures = true;
    const drawn = texts('a=>b->c<=d', { 'font-feature': features });

    expect(drawn.map(([text]) => text)).toEqual(expected);
    // Every character is still in its cell.
    drawn.forEach(([, left], index) => expect(left).toBe(12 * expected.slice(0, index).join('').length));
  });

  it('draws text without ligatures by itself only where the browser ignores that calt is off', () => {
    expect(texts('a=>', { 'font-feature': ['-calt'] })).toEqual([['a=>', 0]]);
    ignoresFeatures = true;
    expect(texts('a=>', { 'font-feature': ['-calt'] })).toEqual([['a', 0], ['=', 12], ['>', 24]]);
  });

  it('puts each character of a font that is not monospaced in its own cell', () => {
    expect(texts('ai b', { 'font-family': ['Narrow'] })).toEqual([['a', 0], ['i', 12], ['b', 36]]);
  });

  it('draws each style in its own font and size, made up only where it has to be', () => {
    const fonts = draw('aX\x1b[1mb\x1b[3mc\x1b[0;3md', {
      'font-family': ['Menlo'], 'font-family-bold': ['Monaco'], 'font-family-bold-italic': ['PT Mono'],
      'font-style-italic': 'false', 'font-codepoint-map': ['U+0058=Tall'], 'font-feature': ['-calt'],
    });

    expect(fonts.drawn.filter(({ call }) => call === 'text').map(({ font, synthesis }) => [font, synthesis])).toEqual([
      ['20px "Menlo", "JetBrains Mono", monospace', 'none'],
      ['40px "Tall", "JetBrains Mono", monospace', 'none'],
      ['bold 20px "Menlo", "JetBrains Mono", monospace', undefined],
      ['italic bold 20px "PT Mono", "JetBrains Mono", monospace', 'none'],
      ['20px "Menlo", "JetBrains Mono", monospace', 'none'],
    ]);
    expect(fonts.canvas.style.fontFeatureSettings).toBe('"liga" 1, "clig" 1, "calt" 1, "calt" 0');
  });

  it('says so when the browser has no canvas to draw on', () => {
    const canvas = { getContext: () => null } as unknown as HTMLCanvasElement;

    expect(() => drawPreview(canvas, ghostty, mapConfigToTerminalOptions({}), { width: 10, height: 10 }, () => ' ')).toThrow(
      "can't draw"
    );
  });
});
