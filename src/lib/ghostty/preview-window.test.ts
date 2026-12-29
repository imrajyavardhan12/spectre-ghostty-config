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
  const resolve = (platform: PreviewPlatform, config: ConfigValues = {}, prefersDark = true, hasTabs = false) =>
    resolvePreviewWindow(config, platform, resolvePreviewColors(config), prefersDark, hasTabs);
  const bar = (...args: Parameters<typeof resolve>) => resolve(...args).bars[0];
  /** With a second tab: the bars above the terminal and the ones below it. */
  const tabbed = (platform: PreviewPlatform, config: ConfigValues = {}) => {
    const { bars, bottomBars } = resolve(platform, config, true, true);
    return [bars.map(({ kind }) => kind), bottomBars.map(({ kind }) => kind)];
  };

  describe('on macOS', () => {
    const native = { 'macos-titlebar-style': 'native' };

    it('has a title bar in the color of the terminal, with text that suits it', () => {
      expect(resolve('macos')).toEqual({
        radius: 16,
        backdrop: null,
        bottomBars: [],
        // The color of the terminal, 40% darker.
        divider: '#181a1f',
        panel: { background: '#1e1e1e', foreground: 'rgb(255 255 255 / 85%)' },
        text: 'rgb(255 255 255 / 85%)',
        bars: [{
          // macOS dims a title.
          kind: 'macos', background: '#282c34', foreground: 'rgb(255 255 255 / 57%)', shadow: null,
          title: 'Ghostty Preview', subtitle: null, font: null, buttons: expect.any(Array), hasFolderIcon: true, tabs: null,
        }],
      });
      // Whatever `window-theme` says.
      expect(bar('macos', { background: LIGHT, 'window-theme': 'dark' })).toMatchObject({
        background: LIGHT, foreground: 'rgb(0 0 0 / 67%)',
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

    it('shows the folder beside the title, but not in the tabs style', () => {
      for (const config of [{}, native]) {
        expect(bar('macos', config)?.hasFolderIcon).toBe(true);
        expect(bar('macos', { ...config, 'macos-titlebar-proxy-icon': 'hidden' })?.hasFolderIcon).toBe(false);
      }
      expect(bar('macos', { 'macos-titlebar-style': 'tabs' })?.hasFolderIcon).toBe(false);
    });

    it('keeps round corners without a title bar, and loses them without decorations', () => {
      expect(resolve('macos', { 'macos-titlebar-style': 'hidden' })).toMatchObject({ bars: [], radius: 16 });
      for (const value of ['none', 'false', false]) {
        expect(resolve('macos', { 'window-decoration': value })).toMatchObject({ bars: [], radius: 0 });
      }
      for (const value of ['auto', 'client', 'server', 'true']) {
        expect(resolve('macos', { 'window-decoration': value })).toEqual(resolve('macos'));
      }
    });

    it('hides the buttons, and takes a title and a font', () => {
      expect(bar('macos', { 'macos-window-buttons': 'hidden', title: 'Work', 'window-title-font-family': 'Menlo' }))
        .toMatchObject({ buttons: null, title: 'Work', font: '"Menlo"' });
      expect(bar('macos', { title: ' ' })?.title).toBe(' ');
    });

    it('puts tabs under the title, or in its place in the tabs style', () => {
      expect(tabbed('macos')).toEqual([['macos', 'macos-tab-bar'], []]);
      const [title, tabBar] = resolve('macos', native, true, true).bars;
      expect([title.shadow, title.tabs]).toEqual([null, null]);
      expect(tabBar).toMatchObject({ shadow: '0 1px rgb(255 255 255 / 12%)', tabs: { titles: ['Ghostty Preview', 'nvim'] } });

      // Both have brighter text than a title.
      const tabsStyle = bar('macos', { 'macos-titlebar-style': 'tabs' });
      expect([tabBar.foreground, tabsStyle.foreground]).toEqual(Array(2).fill('rgb(255 255 255 / 90%)'));
      // The track is half as strong in a bar with the color of the terminal.
      expect(tabBar.tabs?.mac?.track).toBe('#383838');
      expect(resolve('macos', {}, true, true).bars[1].tabs?.mac?.track).toBe('color-mix(in srgb, #383838 50%, transparent)');

      expect(tabbed('macos', { 'macos-titlebar-style': 'tabs' })).toEqual([['macos-tabs'], []]);
      expect(bar('macos', { 'macos-titlebar-style': 'tabs' }, true, true).tabs?.titles).toHaveLength(2);
      expect(bar('macos', { 'macos-titlebar-style': 'tabs' }).tabs).toBeNull();
      // A title that is set goes for every tab.
      expect(resolve('macos', { title: 'Work' }, true, true).bars[1].tabs?.titles).toEqual(['Work', 'Work']);
    });

    it("has macOS's buttons and tabs, for a dark window and for a light one", () => {
      const colors = (config: ConfigValues) => {
        const { buttons, tabs } = resolve('macos', config, true, true).bars[1];
        return { red: buttons?.[0], count: buttons?.length, openColor: tabs?.openColor, ...tabs?.mac };
      };
      expect(colors({})).toMatchObject({
        red: 'linear-gradient(#f86359, #f45145, #f0685f)', count: 3, openColor: 'rgb(255 255 255 / 3%)',
        openShadow: expect.stringContaining('inset 0 1px'), otherText: 'rgb(255 255 255 / 19%)', addButton: 'rgb(255 255 255 / 13%)',
      });
      expect(colors({ background: LIGHT })).toMatchObject({
        red: 'linear-gradient(#fa6c62, #fb736b, #f98c83)', count: 3, openColor: 'rgb(255 255 255 / 92%)',
        openShadow: 'none', otherText: 'rgb(0 0 0 / 22%)', addButton: 'rgb(255 255 255 / 20%)',
      });
    });

    it('has no tabs without a title bar', () => {
      expect(tabbed('macos', { 'macos-titlebar-style': 'hidden' })).toEqual([[], []]);
      expect(tabbed('macos', { 'window-decoration': 'none' })).toEqual([[], []]);
    });

    it('goes by window-theme over the terminal, where the bar does not have its color', () => {
      const isLightPanel = (config: ConfigValues) =>
        resolve('macos', { 'window-theme': 'light', ...config }).panel.background === '#ffffff';

      for (const style of ['native', 'hidden']) expect(isLightPanel({ 'macos-titlebar-style': style }), style).toBe(true);
      for (const style of ['transparent', 'tabs']) {
        expect(isLightPanel({ 'macos-titlebar-style': style }), style).toBe(false);
        expect(isLightPanel({ 'macos-titlebar-style': style, 'window-decoration': 'none' }), style).toBe(true);
      }
    });

    it('draws the line between splits darker than the terminal, unless it has a color', () => {
      expect(resolve('macos', { background: LIGHT }).divider).toBe('#e6e6e6');
      expect(resolve('macos', { 'split-divider-color': 'red' }).divider).toBe('#ff0000');
      expect(resolve('macos', { 'split-divider-color': 'nonsense' }).divider).toBe('#181a1f');
    });

    it('lets the desktop through by background-opacity, blurred when asked, and not through a native title bar', () => {
      const half = { 'background-opacity': 0.5 };
      expect(resolve('macos', half)).toMatchObject({
        backdrop: { filter: null, tint: null }, bars: [{ background: 'rgb(40 44 52 / 0.5)' }],
      });
      expect(resolve('macos', { ...half, 'background-blur': 'true' }).backdrop?.filter).toBe('blur(7.5px)');
      expect(resolve('macos', { 'background-blur': 'true' }).backdrop).toBeNull();
      expect(bar('macos', { ...native, ...half }).background).toBe('#262626');
    });

    it('has the color of the window in its glass, behind the title bar too', () => {
      const glass = { 'background-opacity': 0.5, 'background-blur': 'macos-glass-regular' };
      expect(resolve('macos', glass)).toMatchObject({
        backdrop: { tint: 'rgb(40 44 52 / 0.25)' }, bars: [{ background: 'transparent' }],
      });
      expect(bar('macos', { ...native, ...glass }).background).toBe('#262626');
      // It is light or dark with the window, which can differ from the terminal.
      const filter = (config: ConfigValues) => resolve('macos', { ...glass, ...config }).backdrop?.filter;
      expect(filter({ 'window-theme': 'light' })).toBe(filter({}));
      expect(filter({ ...native, 'window-theme': 'light' })).toBe(filter({ background: LIGHT }));
      expect(filter({ background: LIGHT })).not.toBe(filter({}));
      expect(resolve('linux', glass).backdrop).toEqual({ filter: 'blur(20px)', tint: null });
    });

    it('leaves the Linux settings alone', () => {
      const linux = {
        'gtk-titlebar': false, 'gtk-titlebar-style': 'tabs', 'gtk-toolbar-style': 'flat', 'window-subtitle': 'working-directory',
        'window-titlebar-background': '#ff0000', 'window-titlebar-foreground': '#ff0000', 'window-show-tab-bar': 'never',
        'gtk-tabs-location': 'bottom', 'gtk-tabs-inverted': true, 'gtk-wide-tabs': false,
      };
      expect(resolve('macos', linux)).toEqual(resolve('macos'));
      expect(resolve('macos', linux, true, true)).toEqual(resolve('macos', {}, true, true));
    });
  });

  describe('on Linux', () => {
    it("has GNOME's header bar, light for a light terminal unless the system is dark", () => {
      expect(resolve('linux')).toMatchObject({
        radius: 15, bars: [{ kind: 'gtk', background: '#2e2e32', foreground: '#ffffff', subtitle: null, buttons: null }],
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
      expect(resolve('linux', { 'gtk-titlebar': false })).toMatchObject({ bars: [], radius: 15 });
      expect(bar('linux', { 'gtk-titlebar': false, 'gtk-titlebar-style': 'tabs' })?.kind).toBe('gtk-tabs');
    });

    it('leaves the frame to the desktop, or goes without', () => {
      expect(resolve('linux', { 'window-decoration': 'server' })).toMatchObject({ radius: 0, bars: [{ kind: 'desktop' }] });
      expect(resolve('linux', { 'window-decoration': 'none' })).toMatchObject({ bars: [], radius: 0 });
    });

    it('keeps the tabs whoever draws the frame', () => {
      const kinds = (decoration: string) =>
        resolve('linux', { 'gtk-titlebar-style': 'tabs', 'window-decoration': decoration }).bars.map(({ kind }) => kind);

      expect(kinds('none')).toEqual(['gtk-tabs']);
      expect(kinds('server')).toEqual(['desktop', 'gtk-tabs']);
    });

    it('shows the tab bar by window-show-tab-bar, unless the tabs are in the title bar', () => {
      const kinds = (showTabBar: unknown, hasTabs: boolean, more: ConfigValues = {}) =>
        resolve('linux', { ...more, 'window-show-tab-bar': showTabBar }, true, hasTabs).bars.map(({ kind }) => kind);

      for (const value of [undefined, 'auto']) {
        expect(kinds(value, false)).toEqual(['gtk']);
        expect(kinds(value, true)).toEqual(['gtk', 'gtk-tab-bar']);
      }
      expect(kinds('always', false)).toEqual(['gtk', 'gtk-tab-bar']);
      expect(kinds('never', true)).toEqual(['gtk']);
      expect(kinds('never', true, { 'gtk-titlebar-style': 'tabs' })).toEqual(['gtk-tabs']);
      // What Ghostty makes of this old value.
      expect(kinds('always', true, { 'gtk-tabs-location': 'hidden' })).toEqual(['gtk']);
      // They stay without the header bar, and without a frame.
      expect(kinds('auto', true, { 'gtk-titlebar': false })).toEqual(['gtk-tab-bar']);
      expect(kinds('auto', true, { 'window-decoration': 'none' })).toEqual(['gtk-tab-bar']);
      expect(kinds('auto', true, { 'window-decoration': 'server' })).toEqual(['desktop', 'gtk-tab-bar']);
    });

    it('puts the tabs at the bottom, with the shadow falling up', () => {
      const bottom = { 'gtk-tabs-location': 'bottom' };

      expect(tabbed('linux', bottom)).toEqual([['gtk'], ['gtk-tab-bar']]);
      expect(tabbed('linux', { ...bottom, 'gtk-titlebar-style': 'tabs' })).toEqual([[], ['gtk-tabs']]);
      const { bars, bottomBars } = resolve('linux', { ...bottom, 'gtk-toolbar-style': 'raised-border' }, true, true);
      expect(bars[0].shadow).toBe('0 1px rgb(0 0 6 / 0.9)');
      expect(bottomBars[0].shadow).toBe('0 -1px rgb(0 0 6 / 0.9)');
    });

    it('only has a shadow under the last bar', () => {
      const [header, tabBar] = resolve('linux', {}, true, true).bars;
      expect(header.shadow).toBeNull();
      expect(tabBar.shadow).toBe('0 1px rgb(0 0 6 / 0.18), 0 2px 4px rgb(0 0 6 / 0.18)');
    });

    it('sizes tabs and places their button by the settings, and leaves a lone wide one plain', () => {
      const tabs = (config: ConfigValues, hasTabs = true) =>
        resolve('linux', { 'gtk-titlebar-style': 'tabs', ...config }, true, hasTabs).bars[0].tabs;

      expect(tabs({})).toMatchObject({ titles: ['Ghostty Preview', 'nvim'], isWide: true, closesAtStart: false });
      expect(tabs({ 'gtk-wide-tabs': false, 'gtk-tabs-inverted': true })).toMatchObject({ isWide: false, closesAtStart: true });
      expect(tabs({})?.openColor).not.toBeNull();
      expect(tabs({}, false)?.openColor).toBeNull();
      expect(tabs({ 'gtk-wide-tabs': false }, false)?.openColor).not.toBeNull();
    });

    it("draws the line between splits in the window's colors, unless it has one", () => {
      expect(resolve('linux')).toMatchObject({ divider: '#434347', panel: { background: '#222226', foreground: '#ffffff' } });
      expect(resolve('linux', { background: LIGHT }, false).divider).toBe('#dcdcde');
      expect(resolve('linux', { 'split-divider-color': '#123456' }).divider).toBe('#123456');
      const own = { 'window-theme': 'ghostty', background: '#000000', foreground: '#ffffff' };
      expect(resolve('linux', own)).toMatchObject({ divider: '#262626', panel: { background: '#000000', foreground: '#ffffff' } });
    });

    it('has nothing behind flat bars when the window is see-through, only behind the line between splits', () => {
      const seeThrough = { 'background-opacity': 0.9, 'gtk-toolbar-style': 'flat' };
      const backgrounds = (config: ConfigValues) =>
        resolve('linux', config, true, true).bars.map(({ background }) => background);

      expect(backgrounds({ 'gtk-toolbar-style': 'flat' })).toEqual(['#222226', '#222226']);
      expect(backgrounds({ 'background-opacity': 0.9 })).toEqual(['#2e2e32', '#2e2e32']);
      expect(backgrounds(seeThrough)).toEqual(['transparent', 'transparent']);
      // This theme gives the bars a color of their own.
      expect(backgrounds({ ...seeThrough, 'window-theme': 'ghostty' })).toEqual(['#282c34', '#282c34']);
      expect(resolve('linux', seeThrough).divider).toBe('#434347');
    });

    it('has white text right on a see-through window, also on a light one', () => {
      const light = { background: LIGHT, 'gtk-toolbar-style': 'flat' };
      const seeThrough = { ...light, 'background-opacity': 0.9 };
      const text = (config: ConfigValues) => {
        const window = resolve('linux', config, false, true);
        return [window.text, ...window.bars.map(({ foreground }) => foreground)];
      };

      expect(text(light)).toEqual(Array(3).fill('rgb(0 0 6 / 80%)'));
      expect(text(seeThrough)).toEqual(Array(3).fill('#ffffff'));
      expect(resolve('linux', seeThrough, false).divider).toBe('#fbfbfc');
      // The label with the size, and a raised bar, bring their own.
      expect(resolve('linux', seeThrough, false).panel.foreground).toBe('rgb(0 0 6 / 80%)');
      expect(bar('linux', { ...seeThrough, 'gtk-toolbar-style': 'raised' }, false).foreground).toBe('rgb(0 0 6 / 80%)');
      // In this theme the bars have one.
      const themed = { ...seeThrough, 'window-theme': 'ghostty', foreground: '#111111' };
      expect(text(themed)).toEqual(['#ffffff', '#111111', '#111111']);
    });

    it('leaves the macOS settings alone', () => {
      const mac = { 'macos-titlebar-style': 'hidden', 'macos-window-buttons': 'hidden', 'macos-titlebar-proxy-icon': 'hidden' };
      expect(resolve('linux', mac)).toEqual(resolve('linux'));
    });
  });
});
