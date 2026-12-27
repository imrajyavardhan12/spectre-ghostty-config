import type { Ghostty } from 'ghostty-web';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { loadEngine } from '@/test/load-engine';
import { resolvePreviewColors } from './config-mapper';
import { generateDemoContent } from './demo-content';
import { readScreen, type Screen } from './preview-screen';

const theme = resolvePreviewColors({});
const textOf = (screen: Screen) => screen.cells.map((cell) => cell.text).join('');

describe('readScreen', () => {
  let ghostty: Ghostty;
  beforeAll(async () => {
    ghostty = await loadEngine();
  });
  const read = (text: string, cols = 20, rows = 3) => readScreen(ghostty, text, cols, rows, theme);

  it('reads the text, its place and the colors it is drawn with', () => {
    const { cells, cursor } = read('a\r\n \x1b[31mb');

    expect(cells).toEqual([
      expect.objectContaining({ x: 0, y: 0, width: 1, text: 'a', foreground: '#ffffff', background: '#282c34' }),
      expect.objectContaining({ x: 1, y: 1, width: 1, text: 'b', foreground: '#cc6666', background: '#282c34' }),
    ]);
    expect(cursor).toEqual({ x: 2, y: 1 });
  });

  it.each([
    ['bold', 1],
    ['faint', 2],
    ['italic', 3],
    ['underline', 4],
    ['strikethrough', 9],
  ] as const)('reads %s text', (style, code) => {
    const plain = { bold: false, faint: false, italic: false, underline: false, strikethrough: false };

    expect(read(`\x1b[${code}ma`).cells).toEqual([expect.objectContaining({ ...plain, [style]: true })]);
  });

  it('swaps the colors of inverse text and hides invisible text', () => {
    expect(read('\x1b[7ma').cells[0]).toMatchObject({ text: 'a', foreground: '#282c34', background: '#ffffff' });
    expect(read('\x1b[8ma').cells).toEqual([]);
  });

  it('keeps a blank cell that has a background or a line of its own', () => {
    expect(read('\x1b[41m \x1b[0;4m \x1b[0m ').cells).toEqual([
      expect.objectContaining({ x: 0, text: '', background: '#cc6666' }),
      expect.objectContaining({ x: 1, text: '', underline: true }),
    ]);
  });

  it('reads wide characters and joined ones whole', () => {
    expect(read('水e\u0301').cells).toEqual([
      expect.objectContaining({ x: 0, width: 2, text: '水' }),
      expect.objectContaining({ x: 2, width: 1, text: 'e\u0301' }),
    ]);
  });

  it('uses the palette of the config', () => {
    const palette = resolvePreviewColors({ palette: ['1=#00ff00', '9=#0000ff'] });
    const { cells } = readScreen(ghostty, '\x1b[31ma\x1b[91mb', 20, 3, palette);

    expect(cells.map((cell) => cell.foreground)).toEqual(['#00ff00', '#0000ff']);
  });

  it('has no cursor when the text hides it', () => {
    expect(read('\x1b[?25l').cursor).toBeNull();
  });

  it('shows nothing of an earlier screen, whatever its size or text', () => {
    // ghostty-web 0.4.0 gives a new terminal the memory of a freed one, old text included.
    const sample = generateDemoContent('Dracula', 'macos', 60);
    const first = readScreen(ghostty, sample, 60, 32, theme);
    expect(textOf(first)).toContain('GhosttyTerminalPreview');

    for (let index = 0; index < 60; index++) {
      read(`${'👩‍👩‍👧‍👦 e\u0301 x'.repeat(30)}`, 25 + index, 10 + (index % 30));
      expect(readScreen(ghostty, sample, 60, 32, theme)).toEqual(first);
    }
  });

  it('keeps the whole palette and the cursor on the screen, down to 9 by 6', () => {
    const colors = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];
    // With fewer than 9 columns the palette alone takes more than 6 rows.
    for (let cols = 9; cols <= 70; cols += 1) {
      for (const rows of [6, 7, 8, 10, 14, 20, 34]) {
        const screen = readScreen(ghostty, generateDemoContent('Nord', 'macos', cols, undefined, rows), cols, rows, theme);
        const swatches = new Set(screen.cells.filter((cell) => cell.text === '█').map((cell) => cell.foreground));

        for (const color of colors) expect(swatches, `${color} at ${cols}×${rows}`).toContain(theme[color as 'red']);
        expect(screen.cursor, `${cols}×${rows}`).not.toBeNull();
      }
    }
  });

  it('frees its terminal, also when reading fails', () => {
    const free = vi.fn();
    const broken = {
      createTerminal: () => ({ write: () => { throw new Error('engine gone'); }, free }),
    } as unknown as Ghostty;

    expect(() => readScreen(broken, 'a', 10, 2, theme)).toThrow('engine gone');
    expect(free).toHaveBeenCalledTimes(1);
  });
});
