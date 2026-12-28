import { describe, expect, it } from 'vitest';
import { getPreviewSignature, mapConfigToTerminalOptions } from '@/lib/ghostty/config-mapper';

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

    it('quotes names that mean something else to CSS, which would ignore the whole font', () => {
      for (const name of ['default', 'inherit', 'initial', 'unset', 'revert']) {
        expect(mapConfigToTerminalOptions({ 'font-family': name }).fontFamily).toBe(`"${name}", "JetBrains Mono", monospace`);
      }
      expect(mapConfigToTerminalOptions({ 'font-family': 'monospace' }).fontFamily).toBe('monospace, "JetBrains Mono", monospace');
    });

    it('reads a single font-family value as one name', () => {
      // Unquoted, a name starting with a digit isn't valid CSS and the canvas would ignore the whole font.
      const options = mapConfigToTerminalOptions({ 'font-family': '0xProto' });

      expect(options.fontFamily).toBe('"0xProto", "JetBrains Mono", monospace');
    });

    it('maps font size and cursor behavior', () => {
      const options = mapConfigToTerminalOptions({
        'font-size': 15.5,
        'cursor-style': 'block_hollow',
        'cursor-style-blink': true,
      });

      expect(options.fontSize).toBe(15.5);
      expect(options.cursorStyle).toBe('block_hollow');
      expect(options.cursorBlink).toBe(true);
      expect(mapConfigToTerminalOptions({ 'cursor-style': 'beam' }).cursorStyle).toBe('block');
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

  describe('getPreviewSignature', () => {
    it('stays identical when only non-previewed options change', () => {
      const base = getPreviewSignature({ 'font-size': 14 }, null);
      const withUnmapped = getPreviewSignature(
        {
          'font-size': 14,
          'font-style': 'Bold',
          'scrollback-limit-bytes': 100_000_000,
          keybind: ['ctrl+a=new_tab'],
        },
        null
      );

      expect(withUnmapped).toBe(base);
    });

    it('changes when any mapped terminal option, color, palette entry, or theme label changes', () => {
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
      expect(getPreviewSignature({ palette: ['200=#123456'] })).not.toBe(base);
      expect(getPreviewSignature({ 'bold-color': 'bright' })).not.toBe(base);
      expect(getPreviewSignature({}, 'Dracula')).not.toBe(base);
    });

    it('normalizes equivalent color representations to the same signature', () => {
      expect(getPreviewSignature({ background: 'rgb:ff/00/00' })).toBe(
        getPreviewSignature({ background: '#ff0000' })
      );
    });
  });
});
