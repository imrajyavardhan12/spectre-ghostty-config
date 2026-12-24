import { describe, expect, it } from 'vitest';
import {
  getPreviewSignature,
  mapConfigToTerminalOptions,
  mapConfigToTheme,
} from '@/lib/ghostty/config-mapper';

describe('config mapper', () => {
  describe('mapConfigToTerminalOptions', () => {
    it('uses a scalar font-family value unchanged', () => {
      const options = mapConfigToTerminalOptions({
        'font-family': 'JetBrains Mono',
      });

      expect(options.fontFamily).toBe('JetBrains Mono');
    });

    it('maps repeatable font-family values to a browser CSS fallback stack', () => {
      const options = mapConfigToTerminalOptions({
        'font-family': ['JetBrains Mono', 'Symbols Nerd Font'],
      });

      expect(options.fontFamily).toBe('"JetBrains Mono", "Symbols Nerd Font", monospace');
    });

    it('falls back to monospace when font-family is empty', () => {
      const options = mapConfigToTerminalOptions({
        'font-family': ['', '   '],
      });

      expect(options.fontFamily).toBe('monospace');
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

    it('disables cursor blinking for values other than true', () => {
      const options = mapConfigToTerminalOptions({
        'cursor-style-blink': false,
      });

      expect(options.cursorBlink).toBe(false);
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

  describe('getPreviewSignature', () => {
    it('stays identical when only non-previewed options change', () => {
      const base = getPreviewSignature({ 'font-size': 14 }, null);
      const withUnmapped = getPreviewSignature(
        {
          'font-size': 14,
          'font-style': 'Bold',
          'scrollback-limit-bytes': 100_000_000,
          'background-opacity': 0.85,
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
      expect(getPreviewSignature({ 'cursor-style-blink': true })).not.toBe(base);
      expect(getPreviewSignature({ background: '#111111' })).not.toBe(base);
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
