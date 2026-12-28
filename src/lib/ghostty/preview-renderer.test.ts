import type { Ghostty } from 'ghostty-web';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadEngine } from '@/test/load-engine';
import { mapConfigToTerminalOptions } from './config-mapper';
import { drawPreview, measureFace } from './preview-renderer';
import { OVERLINE } from './preview-screen';

interface Drawn {
  call: 'rect' | 'text';
  args: unknown[];
  color: string;
  alpha: number;
  font: string;
}

/**
 * A canvas that keeps what is drawn on it. Its font has JetBrains Mono's proportions: 0.6 wide, 1.02 up, 0.3 down.
 * Like a browser it rounds the height.
 */
function fakeCanvas() {
  const drawn: Drawn[] = [];
  const context = {
    font: '',
    fillStyle: '',
    globalAlpha: 1,
    measureText() {
      const size = Number(/([\d.]+)px/.exec(this.font)?.[1]);
      return { width: size * 0.6, fontBoundingBoxAscent: Math.round(size * 1.02), fontBoundingBoxDescent: Math.round(size * 0.3) };
    },
    fillRect(...args: number[]) {
      drawn.push({ call: 'rect', args, color: this.fillStyle, alpha: this.globalAlpha, font: this.font });
    },
    fillText(...args: unknown[]) {
      drawn.push({ call: 'text', args, color: this.fillStyle, alpha: this.globalAlpha, font: this.font });
    },
  };
  const canvas = { width: 0, height: 0, style: {} as Record<string, string>, getContext: () => context };
  return { canvas: canvas as unknown as HTMLCanvasElement, context: context as unknown as CanvasRenderingContext2D, drawn };
}

describe('measureFace', () => {
  it("gives a font's lengths without the rounding of the browser", () => {
    const { context } = fakeCanvas();

    const face = measureFace(context, '"JetBrains Mono"', 26);
    expect(face.width).toBeCloseTo(15.6);
    expect(face.ascent).toBeCloseTo(26.52);
    expect(face.descent).toBeCloseTo(7.8);
    expect(face.size).toBe(26);
  });
});

describe('drawPreview', () => {
  let ghostty: Ghostty;
  beforeAll(async () => {
    ghostty = await loadEngine();
  });
  afterEach(() => vi.unstubAllGlobals());

  // At 20 pixels a cell is 12 by 26, with the baseline at 20.
  const draw = (text: string, config: Record<string, unknown> = {}, box = { width: 120, height: 78 }) => {
    const fake = fakeCanvas();
    const options = mapConfigToTerminalOptions({ 'font-size': 20, ...config });
    const drawing = drawPreview(fake.canvas, ghostty, options, box, () => text);
    return { ...fake, drawing };
  };

  it('fills the box and says how many cells fit', () => {
    const { canvas, drawing, drawn } = draw(' ');

    expect(drawing).toMatchObject({ cols: 10, rows: 3 });
    expect([canvas.width, canvas.height]).toEqual([120, 78]);
    expect(drawn[0]).toMatchObject({ call: 'rect', args: [0, 0, 120, 78], color: '#282c34' });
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
    drawPreview(fakeCanvas().canvas, ghostty, mapConfigToTerminalOptions({ 'font-size': 20 }), { width: 120, height: 78 }, getText);

    expect(getText).toHaveBeenCalledWith(10, 3);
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
    const order = drawn.map(({ call, color }) => `${call} ${color}`);

    expect(order.slice(1, 5)).toEqual(['rect #cc6666', 'rect #b5bd68', 'text #ffffff', 'text #ffffff']);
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
    const options = mapConfigToTerminalOptions({ 'adjust-cell-width': '-100%', 'adjust-cell-height': '-100%' });
    const drawing = drawPreview(fakeCanvas().canvas, ghostty, options, { width: 1200, height: 900 }, getText);

    expect(drawing).toMatchObject({ cols: 1200, rows: 900 });
    expect(getText).toHaveBeenCalledWith(200, 100);
  });

  it('fades the window by background-opacity, and cells with a background of their own only when asked', () => {
    const fills = (config: Record<string, unknown>) =>
      draw('\x1b[41ma', { 'background-opacity': 0.5, ...config }).drawn.slice(0, 2).map(({ color, alpha }) => [color, alpha]);

    expect(fills({})).toEqual([['#1e2125', 1], ['#cc6666', 1]]);
    expect(fills({ 'background-opacity-cells': true })).toEqual([['#1e2125', 1], ['#cc6666', 0.5]]);
  });

  it('says so when the browser has no canvas to draw on', () => {
    const canvas = { getContext: () => null } as unknown as HTMLCanvasElement;

    expect(() => drawPreview(canvas, ghostty, mapConfigToTerminalOptions({}), { width: 10, height: 10 }, () => ' ')).toThrow(
      "can't draw"
    );
  });
});
