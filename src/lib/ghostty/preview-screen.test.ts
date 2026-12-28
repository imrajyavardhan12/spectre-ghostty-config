import type { Ghostty } from 'ghostty-web';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { loadEngine } from '@/test/load-engine';
import { generateDemoContent } from './demo-content';
import { highlight, OVERLINE, readScreen, type Screen } from './preview-screen';

const textOf = (screen: Screen) => screen.cells.map((cell) => cell.text).join('');

describe('readScreen', () => {
  let ghostty: Ghostty;
  beforeAll(async () => {
    ghostty = await loadEngine();
  });
  const read = (text: string, cols = 20, rows = 3) => readScreen(ghostty, text, cols, rows);

  it('reads the text, its place and which colors it has', () => {
    const { cells, cursor } = read('a\r\n \x1b[31mb');

    expect(cells).toEqual([
      expect.objectContaining({ x: 0, y: 0, width: 1, text: 'a', foreground: null, background: null }),
      expect.objectContaining({ x: 1, y: 1, width: 1, text: 'b', foreground: 1, background: null }),
    ]);
    expect(cursor).toEqual({ x: 2, y: 1 });
  });

  it.each([
    ['bold', 1],
    ['faint', 2],
    ['italic', 3],
    ['underline', 4],
    ['strikethrough', 9],
    ['inverse', 7],
  ] as const)('reads %s text', (style, code) => {
    const plain = { bold: false, faint: false, italic: false, underline: false, strikethrough: false, overline: false, inverse: false };

    expect(read(`\x1b[${code}ma`).cells).toEqual([expect.objectContaining({ ...plain, [style]: true })]);
  });

  it('hides invisible text', () => {
    expect(read('\x1b[8ma').cells).toEqual([]);
  });

  it('keeps a blank cell that has a background or a line of its own', () => {
    expect(read('\x1b[41m \x1b[0;4m \x1b[0;7m \x1b[0m ').cells).toEqual([
      expect.objectContaining({ x: 0, text: '', background: 1 }),
      expect.objectContaining({ x: 1, text: '', underline: true }),
      expect.objectContaining({ x: 2, text: '', inverse: true }),
    ]);
  });

  it('reads wide characters and joined ones whole', () => {
    expect(read('水e\u0301').cells).toEqual([
      expect.objectContaining({ x: 0, width: 2, text: '水' }),
      expect.objectContaining({ x: 2, width: 1, text: 'e\u0301' }),
    ]);
  });

  it('tells all 256 colors apart, as text and as a background', () => {
    const indexes = Array.from({ length: 256 }, (_, index) => index);
    const text = indexes.map((index) => `\x1b[38;5;${index};48;5;${255 - index}ma`).join('');
    const { cells } = read(text, 256, 1);

    expect(cells.map((cell) => cell.foreground)).toEqual(indexes);
    expect(cells.map((cell) => cell.background)).toEqual([...indexes].reverse());
  });

  it('reads the mark for an overline, also on a blank cell, and takes it for no color', () => {
    const { cells } = read(`${OVERLINE}a \x1b[0mb`);

    expect(cells.map(({ x, overline, background }) => ({ x, overline, background }))).toEqual([
      { x: 0, overline: true, background: null },
      { x: 1, overline: true, background: null },
      { x: 2, overline: false, background: null },
    ]);
  });

  it('reads the marks for highlighted text', () => {
    const { cells } = read(`${highlight('selection')}a${highlight('search')}b${highlight('search-selected')}c\x1b[0md`);

    expect(cells.map((cell) => cell.highlight)).toEqual(['selection', 'search', 'search-selected', null]);
    expect(cells.every((cell) => cell.background === null)).toBe(true);
  });

  it('has no cursor when the text hides it', () => {
    expect(read('\x1b[?25l').cursor).toBeNull();
  });

  it('shows nothing of an earlier screen, whatever its size or text', () => {
    // ghostty-web 0.4.0 gives a new terminal the memory of a freed one, old text included.
    const sample = generateDemoContent('Dracula', 'macos', 60);
    const first = readScreen(ghostty, sample, 60, 45);
    expect(textOf(first)).toContain('GhosttyTerminalPreview');

    for (let index = 0; index < 60; index++) {
      read(`${'👩‍👩‍👧‍👦 e\u0301 x'.repeat(30)}`, 25 + index, 10 + (index % 30));
      expect(readScreen(ghostty, sample, 60, 45)).toEqual(first);
    }
  });

  it('keeps colors 0 to 15 and the cursor on the screen, down to 9 by 6', () => {
    // With fewer than 9 columns the palette alone takes more than 6 rows.
    for (let cols = 9; cols <= 70; cols += 1) {
      for (const rows of [6, 7, 8, 10, 14, 20, 34]) {
        const screen = readScreen(ghostty, generateDemoContent('Nord', 'macos', cols, rows), cols, rows);
        const swatches = new Set(screen.cells.filter((cell) => cell.text === '█').map((cell) => cell.foreground));

        for (let color = 0; color < 16; color++) expect(swatches, `${color} at ${cols}×${rows}`).toContain(color);
        expect(screen.cursor, `${cols}×${rows}`).not.toBeNull();
      }
    }
  });

  it.each([36, 60])('has text under the cursor, and every color of the palette, at %i columns', (cols) => {
    const { cells, cursor } = readScreen(ghostty, generateDemoContent('Nord', 'macos', cols), cols, 45);

    expect(cells.find(({ x, y }) => x === cursor?.x && y === cursor.y)?.text).toBe('!');
    const shown = new Set(cells.flatMap(({ foreground, background }) => [foreground, background]));
    for (let color = 0; color < 256; color++) expect(shown).toContain(color);
  });

  it('frees its terminal, also when reading fails', () => {
    const free = vi.fn();
    const broken = {
      createTerminal: () => ({ write: () => { throw new Error('engine gone'); }, free }),
    } as unknown as Ghostty;

    expect(() => readScreen(broken, 'a', 10, 2)).toThrow('engine gone');
    expect(free).toHaveBeenCalledTimes(1);
  });
});
