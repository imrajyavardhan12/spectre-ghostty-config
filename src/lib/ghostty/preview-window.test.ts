import { describe, expect, it } from 'vitest';
import type { ConfigValues } from '@/lib/store/config-store';
import { resolvePreviewColors } from './preview-colors';
import { fitCells, resolvePreviewWindow, resolveWindowPadding, type PreviewPlatform } from './preview-window';

describe('resolveWindowPadding', () => {
  const sides = (x: unknown, y?: unknown) =>
    Object.values(resolveWindowPadding({ 'window-padding-x': x, 'window-padding-y': y }, 'macos').sides);

  it('reads one number for both sides, or two', () => {
    // Top, right, bottom, left.
    expect(sides('5', '1,3')).toEqual([1, 5, 3, 5]);
    expect(sides(' 5 , 1_0 ', 7)).toEqual([7, 10, 7, 5]);
    expect(sides('0', '0')).toEqual([0, 0, 0, 0]);
  });

  it('starts from two points, also for a value Ghostty rejects', () => {
    for (const value of [undefined, null, '', '-1', '1.5', '1,2,3', 'wide']) {
      expect(sides(value), String(value)).toEqual([2, 2, 2, 2]);
    }
  });
});

describe('fitCells', () => {
  const cell = { width: 10, height: 20 };
  const explicit = { top: 2, right: 4, bottom: 2, left: 4 };
  // 9 pixels are left over across, and 95 down once the ten rows of the smaller one don't fit.
  const fit = (balance: 'false' | 'true' | 'equal', height = 219) => fitCells({ width: 117, height }, cell, explicit, balance);

  it('fits whole cells between the padding, and leaves the rest at the right and the bottom', () => {
    expect(fit('false')).toEqual({ cols: 10, rows: 10, padding: explicit });
  });

  it('shares what is left over between the sides', () => {
    expect(fit('equal')).toEqual({ cols: 10, rows: 10, padding: { left: 8, right: 8, top: 9, bottom: 9 } });
  });

  it('keeps the first row near the top for true, by half of the padding across and a cell', () => {
    const tall = { width: 10, height: 60 };
    const box = { width: 117, height: 119 };
    // 59 pixels are left over.
    expect(fitCells(box, tall, explicit, 'equal').padding).toMatchObject({ top: 29, bottom: 29 });
    expect(fitCells(box, tall, explicit, 'true').padding).toMatchObject({ top: 9, bottom: 49 });
    expect(fit('true')).toEqual(fit('equal'));
  });

  it('always has a cell, and no padding below zero', () => {
    const huge = { top: 500, right: 500, bottom: 500, left: 500 };
    expect(fitCells({ width: 100, height: 100 }, cell, huge, 'false')).toEqual({ cols: 1, rows: 1, padding: huge });
    expect(fitCells({ width: 5, height: 5 }, cell, huge, 'true')).toEqual({
      cols: 1, rows: 1, padding: { top: 0, right: 0, bottom: 0, left: 0 },
    });
  });
});

describe('resolvePreviewWindow', () => {
  const LIGHT = '#fafafa';
  const resolve = (platform: PreviewPlatform, config: ConfigValues = {}, prefersDark = true) =>
    resolvePreviewWindow(config, platform, resolvePreviewColors(config), prefersDark);
  const bar = (...args: Parameters<typeof resolve>) => resolve(...args).bars[0];

  describe('on macOS', () => {
    const native = { 'macos-titlebar-style': 'native' };

    it('has a title bar in the color of the terminal, with text that suits it', () => {
      expect(resolve('macos')).toEqual({
        radius: 16,
        bars: [{
          kind: 'macos', background: '#282c34', foreground: 'rgb(255 255 255 / 85%)', shadow: null,
          title: 'Ghostty Preview', subtitle: null, font: null, hasButtons: true, hasFolderIcon: false,
        }],
      });
      // Whatever `window-theme` says.
      expect(bar('macos', { background: LIGHT, 'window-theme': 'dark' })).toMatchObject({
        background: LIGHT, foreground: 'rgb(0 0 0 / 85%)',
      });
    });

    it('takes the colors of the system for a native one, by window-theme', () => {
      const isLight = (config: ConfigValues, prefersDark?: boolean) =>
        bar('macos', { ...native, ...config }, prefersDark)?.background === '#ffffff';

      expect(isLight({})).toBe(false);
      expect(isLight({ background: LIGHT })).toBe(true);
      expect(isLight({ 'window-theme': 'light' })).toBe(true);
      expect(isLight({ background: LIGHT, 'window-theme': 'dark' })).toBe(false);
      for (const theme of ['system', 'ghostty']) {
        expect(isLight({ background: LIGHT, 'window-theme': theme }, true), theme).toBe(false);
        expect(isLight({ 'window-theme': theme }, false), theme).toBe(true);
      }
      // With a theme for light and one for dark, auto follows the system.
      expect(isLight({ theme: 'light:A,dark:B' }, false)).toBe(true);
      expect(isLight({ theme: 'light:A,dark:A' }, false)).toBe(false);
    });

    it('only shows the folder in a native title bar', () => {
      expect(bar('macos', native)?.hasFolderIcon).toBe(true);
      expect(bar('macos', { ...native, 'macos-titlebar-proxy-icon': 'hidden' })?.hasFolderIcon).toBe(false);
      expect(bar('macos', { 'macos-titlebar-style': 'tabs' })?.hasFolderIcon).toBe(false);
    });

    it('keeps round corners without a title bar, and loses them without decorations', () => {
      expect(resolve('macos', { 'macos-titlebar-style': 'hidden' })).toEqual({ bars: [], radius: 16 });
      for (const value of ['none', 'false', false]) {
        expect(resolve('macos', { 'window-decoration': value })).toEqual({ bars: [], radius: 0 });
      }
      for (const value of ['auto', 'client', 'server', 'true']) {
        expect(resolve('macos', { 'window-decoration': value })).toEqual(resolve('macos'));
      }
    });

    it('hides the buttons, and takes a title and a font', () => {
      expect(bar('macos', { 'macos-window-buttons': 'hidden', title: 'Work', 'window-title-font-family': 'Menlo' }))
        .toMatchObject({ hasButtons: false, title: 'Work', font: '"Menlo"' });
      expect(bar('macos', { title: ' ' })?.title).toBe(' ');
    });

    it('leaves the Linux settings alone', () => {
      const linux = {
        'gtk-titlebar': false, 'gtk-titlebar-style': 'tabs', 'gtk-toolbar-style': 'flat', 'window-subtitle': 'working-directory',
        'window-titlebar-background': '#ff0000', 'window-titlebar-foreground': '#ff0000',
      };
      expect(resolve('macos', linux)).toEqual(resolve('macos'));
    });
  });

  describe('on Linux', () => {
    it("has GNOME's header bar, light for a light terminal unless the system is dark", () => {
      expect(resolve('linux')).toMatchObject({
        radius: 15, bars: [{ kind: 'gtk', background: '#2e2e32', foreground: '#ffffff', subtitle: null, hasButtons: true }],
      });
      expect(bar('linux', { background: LIGHT }, false)).toMatchObject({ background: '#ffffff', foreground: 'rgb(0 0 6 / 80%)' });
      expect(bar('linux', { background: LIGHT }, true)?.background).toBe('#2e2e32');
      expect(bar('linux', {}, false)?.background).toBe('#2e2e32');
      expect(bar('linux', { 'window-theme': 'system' }, false)?.background).toBe('#ffffff');
      expect(bar('linux', { 'window-theme': 'light' }, true)?.background).toBe('#ffffff');
    });

    it('takes its colors from the config with the ghostty theme only', () => {
      const own = { 'window-titlebar-background': 'red', 'window-titlebar-foreground': '#00ff00' };

      expect(bar('linux', { ...own, 'window-theme': 'ghostty' })).toMatchObject({ background: '#ff0000', foreground: '#00ff00' });
      expect(bar('linux', { 'window-theme': 'ghostty' })).toMatchObject({ background: '#282c34', foreground: '#ffffff' });
      expect(bar('linux', own)?.background).toBe('#2e2e32');
    });

    it('sets the header bar off by gtk-toolbar-style', () => {
      const shadow = (style?: string) => bar('linux', { 'gtk-toolbar-style': style })?.shadow;

      expect(shadow('flat')).toBeNull();
      expect(shadow('raised-border')).toBe('0 1px rgb(0 0 6 / 0.9)');
      expect(shadow()).toBe('0 1px rgb(0 0 6 / 0.18), 0 2px 4px rgb(0 0 6 / 0.18)');
      expect(bar('linux', { 'gtk-toolbar-style': 'flat' })?.background).toBe('#222226');
    });

    it('shows the folder under the title, but not in a tab', () => {
      const config = { 'window-subtitle': 'working-directory', 'window-title-font-family': 'serif' };

      expect(bar('linux', config)).toMatchObject({ subtitle: '/home/user', font: 'serif' });
      expect(bar('linux', { ...config, 'gtk-titlebar-style': 'tabs' })).toMatchObject({ kind: 'gtk-tabs', subtitle: null, font: null });
    });

    it('can go without a header bar, unless the tabs are in it', () => {
      expect(resolve('linux', { 'gtk-titlebar': false })).toEqual({ bars: [], radius: 15 });
      expect(bar('linux', { 'gtk-titlebar': false, 'gtk-titlebar-style': 'tabs' })?.kind).toBe('gtk-tabs');
    });

    it('leaves the frame to the desktop, or goes without', () => {
      expect(resolve('linux', { 'window-decoration': 'server' })).toMatchObject({ radius: 0, bars: [{ kind: 'desktop' }] });
      expect(resolve('linux', { 'window-decoration': 'none' })).toEqual({ bars: [], radius: 0 });
    });

    it('keeps the tabs whoever draws the frame', () => {
      const kinds = (decoration: string) =>
        resolve('linux', { 'gtk-titlebar-style': 'tabs', 'window-decoration': decoration }).bars.map(({ kind }) => kind);

      expect(kinds('none')).toEqual(['gtk-tabs']);
      expect(kinds('server')).toEqual(['desktop', 'gtk-tabs']);
    });

    it('leaves the macOS settings alone', () => {
      const mac = { 'macos-titlebar-style': 'hidden', 'macos-window-buttons': 'hidden', 'macos-titlebar-proxy-icon': 'hidden' };
      expect(resolve('linux', mac)).toEqual(resolve('linux'));
    });
  });
});
