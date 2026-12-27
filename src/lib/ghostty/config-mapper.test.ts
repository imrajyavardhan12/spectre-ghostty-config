import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import catalog from '../../../public/ghostty-themes.json';
import {
  contrastRatio,
  getPreviewSignature,
  mapConfigToTerminalOptions,
  mapConfigToTheme,
  PREVIEW_BACKDROP,
  resolvePreviewColors,
  resolveTitleColor,
} from '@/lib/ghostty/config-mapper';

describe('config mapper', () => {
  describe('mapConfigToTerminalOptions', () => {
    it("draws with Ghostty's own font when font-family is unset or empty", () => {
      for (const value of [undefined, '', ['', '   ']]) {
        expect(mapConfigToTerminalOptions({ 'font-family': value }).fontFamily).toBe('"JetBrains Mono", monospace');
      }
    });

    it("keeps Ghostty's own font as the backup for the chosen ones", () => {
      const options = mapConfigToTerminalOptions({
        'font-family': ['Fira Code', 'Symbols Nerd Font'],
      });

      expect(options.fontFamily).toBe('"Fira Code", "Symbols Nerd Font", "JetBrains Mono", monospace');
    });

    it('reads a single font-family value as one name', () => {
      // Unquoted, a name starting with a digit isn't valid CSS and the canvas would ignore the whole font.
      const options = mapConfigToTerminalOptions({ 'font-family': '0xProto' });

      expect(options.fontFamily).toBe('"0xProto", "JetBrains Mono", monospace');
    });

    it('maps font size and the supported cursor behavior', () => {
      const options = mapConfigToTerminalOptions({
        'font-size': 15.5,
        'cursor-style': 'block_hollow',
        'cursor-style-blink': true,
      });

      expect(options.fontSize).toBe(15.5);
      expect(options.cursorStyle).toBe('block');
      expect(options.cursorBlink).toBe(true);
    });

    it('keeps the font size to one that can be drawn and read', () => {
      const sizes = [undefined, '', 0, 0.01, 1, -5, 4, 13.5, 255, 5000];

      expect(sizes.map((size) => mapConfigToTerminalOptions({ 'font-size': size }).fontSize)).toEqual([
        13, 13, 4, 4, 4, 4, 4, 13.5, 255, 255,
      ]);
    });

    it('blinks the cursor unless that is turned off, as Ghostty does', () => {
      const values = [undefined, '', true, 'true', false, 'false'];
      const blinks = (reducedMotion: boolean) =>
        values.map((value) => mapConfigToTerminalOptions({ 'cursor-style-blink': value }, reducedMotion).cursorBlink);

      expect(blinks(false)).toEqual([true, true, true, true, false, false]);
      // Asked for less motion: only when it is set.
      expect(blinks(true)).toEqual([false, false, true, true, false, false]);
    });
  });

  describe('mapConfigToTheme', () => {
    it('maps foreground, background, cursor, and selection colors', () => {
      const theme = mapConfigToTheme({
        background: '#101010',
        foreground: '#f0f0f0',
        'cursor-color': '#ff0000',
        'cursor-text': '#00ff00',
        'selection-background': '#0000ff',
        'selection-foreground': '#ffffff',
      });

      expect(theme).toMatchObject({
        background: '#101010',
        foreground: '#f0f0f0',
        cursor: '#ff0000',
        cursorAccent: '#00ff00',
        selectionBackground: '#0000ff',
        selectionForeground: '#ffffff',
      });
    });

    it('maps Ghostty indexed palette entries to terminal ANSI theme colors', () => {
      const theme = mapConfigToTheme({
        palette: [
          '0=#000000',
          '1=#ff0000',
          '2=00ff00',
          '0xF=#ffffff',
        ],
      });

      expect(theme.black).toBe('#000000');
      expect(theme.red).toBe('#ff0000');
      expect(theme.green).toBe('#00ff00');
      expect(theme.brightWhite).toBe('#ffffff');
    });

    it('maps legacy positional raw palette colors for backwards compatibility', () => {
      const theme = mapConfigToTheme({
        palette: ['#000000', '#ff0000'],
      });

      expect(theme.black).toBe('#000000');
      expect(theme.red).toBe('#ff0000');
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

    it('leaves colors it cannot read alone', () => {
      expect(resolveTitleColor('#ffffff', 'cell-background', 0.6)).toBe('cell-background');
    });
  });

  describe('resolvePreviewColors', () => {
    it('uses the window colors for an unset cursor and selection', () => {
      expect(resolvePreviewColors({ background: '#111111', foreground: '#eeeeee', 'selection-background': '#333333' })).toMatchObject({
        cursor: '#eeeeee',
        cursorAccent: '#111111',
        selectionBackground: '#333333',
        selectionForeground: '#111111',
      });
    });

    it('follows the window for cursor and selection colors that follow the cell', () => {
      expect(resolvePreviewColors({
        background: '#111111',
        foreground: '#eeeeee',
        'background-opacity': 0.5,
        'cursor-color': 'cell-background',
        'cursor-text': 'cell-foreground',
        'selection-background': 'cell-foreground',
        'selection-foreground': 'cell-background',
      })).toMatchObject({
        cursor: '#111111',
        cursorAccent: '#eeeeee',
        selectionBackground: '#eeeeee',
        selectionForeground: '#111111',
      });
    });

    it('never passes the engine pure black, which it takes for unset', () => {
      const colors = resolvePreviewColors({ background: '#000000', foreground: 'black', palette: ['0=#000000'] });
      expect(colors).toMatchObject({ background: '#010101', foreground: '#010101', black: '#010101' });
      expect(Object.values(colors)).not.toContain('#000000');
    });

    it('mixes background-opacity into the background alone, clamped like Ghostty', () => {
      const colors = (opacity: unknown) => resolvePreviewColors({ background: '#ffffff', 'background-opacity': opacity });
      expect(colors(1).background).toBe('#ffffff');
      expect(colors(2).background).toBe('#ffffff');
      expect(colors(0).background).toBe(PREVIEW_BACKDROP);
      expect(colors(-1).background).toBe(PREVIEW_BACKDROP);
      expect(colors(0.5).background).toBe('#8a8b8a');
      expect({ ...colors(0.5), background: '' }).toEqual({ ...colors(1), background: '' });
    });

    it('knows the color of the page behind the preview', () => {
      const css = readFileSync('src/app/globals.css', 'utf8');
      const dark = css.slice(css.indexOf('color-scheme: dark'));
      expect(/--background:\s*(#[0-9a-f]{6})/.exec(dark)?.[1]).toBe(PREVIEW_BACKDROP);
    });
  });

  describe('getPreviewSignature', () => {
    it('stays identical when only non-previewed options change', () => {
      const base = getPreviewSignature({ 'font-size': 14 }, null);
      const withUnmapped = getPreviewSignature(
        {
          'font-size': 14,
          'font-style': 'Bold',
          'scrollback-limit-bytes': 100_000_000,
          keybind: ['ctrl+a=new_tab'],
          palette: ['16=#ff0000'],
        },
        null
      );

      expect(withUnmapped).toBe(base);
    });

    it('changes when any mapped terminal option, color, palette slot 0-15, or theme label changes', () => {
      const base = getPreviewSignature({});

      expect(getPreviewSignature({ 'font-size': 16 })).not.toBe(base);
      expect(getPreviewSignature({ 'font-family': 'Fira Code' })).not.toBe(base);
      expect(getPreviewSignature({ 'cursor-style': 'bar' })).not.toBe(base);
      expect(getPreviewSignature({ 'cursor-style-blink': false })).not.toBe(base);
      expect(getPreviewSignature({ background: '#111111' })).not.toBe(base);
      expect(getPreviewSignature({ 'background-opacity': 0.5 })).not.toBe(base);
      // Both are see-through, but inverse text still shows the background color.
      expect(getPreviewSignature({ 'background-opacity': 0, background: '#111111' })).not.toBe(
        getPreviewSignature({ 'background-opacity': 0 })
      );
      expect(getPreviewSignature({ foreground: '#eeeeee' })).not.toBe(base);
      expect(getPreviewSignature({ 'cursor-color': '#ff0000' })).not.toBe(base);
      expect(getPreviewSignature({ 'cursor-text': '#000000' })).not.toBe(base);
      expect(getPreviewSignature({ 'selection-background': '#222222' })).not.toBe(base);
      expect(getPreviewSignature({ 'selection-foreground': '#dddddd' })).not.toBe(base);
      expect(getPreviewSignature({ palette: ['1=#123456'] })).not.toBe(base);
      expect(getPreviewSignature({}, 'Dracula')).not.toBe(base);
    });

    it('normalizes equivalent color representations to the same signature', () => {
      expect(getPreviewSignature({ background: 'rgb:ff/00/00' })).toBe(
        getPreviewSignature({ background: '#ff0000' })
      );
    });
  });
});
