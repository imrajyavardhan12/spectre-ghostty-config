import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GHOSTTY_BUILTIN_THEMES } from '@/data/ghostty-builtin-themes';
import { classifyThemeAppearance } from '@/lib/utils/theme-catalog';
import { FEATURED_THEMES, findTheme, parseThemeContent, themeToConfig } from '@/lib/utils/themes';

describe('themes', () => {
  describe('parseThemeContent', () => {
    it('should parse minimal theme with background and foreground', () => {
      const content = `
background = #1a1b26
foreground = #c0caf5
`;
      const colors = parseThemeContent(content);

      expect(colors.background).toBe('#1a1b26');
      expect(colors.foreground).toBe('#c0caf5');
    });

    it('should parse cursor colors', () => {
      const content = `
background = #1a1b26
foreground = #c0caf5
cursor-color = #ffffff
cursor-text = #000000
`;
      const colors = parseThemeContent(content);

      expect(colors.cursorColor).toBe('#ffffff');
      expect(colors.cursorText).toBe('#000000');
    });

    it('should parse selection colors', () => {
      const content = `
selection-background = #364a82
selection-foreground = #ffffff
`;
      const colors = parseThemeContent(content);

      expect(colors.selectionBackground).toBe('#364a82');
      expect(colors.selectionForeground).toBe('#ffffff');
    });

    it('should parse palette entries', () => {
      const content = `
palette = 0=#000000
palette = 1=#ff0000
palette = 15=#ffffff
`;
      const colors = parseThemeContent(content);

      expect(colors.palette[0]).toBe('#000000');
      expect(colors.palette[1]).toBe('#ff0000');
      expect(colors.palette[15]).toBe('#ffffff');
    });
  });

  describe('themeToConfig', () => {
    it('should convert theme colors to config format', () => {
      const config = themeToConfig({
        background: '#000000',
        foreground: '#ffffff',
        cursorColor: '#ff0000',
        palette: ['#111111', '#222222', ...Array(14).fill('')],
      });

      expect(config).toEqual({
        background: '#000000',
        foreground: '#ffffff',
        'cursor-color': '#ff0000',
        palette: ['0=#111111', '1=#222222'],
      });
    });

    it('should omit palette when no colors are set', () => {
      const config = themeToConfig({ background: '#000000', foreground: '#ffffff', palette: Array(16).fill('') });
      expect(config.palette).toBeUndefined();
    });
  });

  it('stores the color forms of Ghostty 1.4 as #rrggbb, so the cards that paint them as CSS show them', () => {
    const colors = parseThemeContent(`
background = rgb:ff/ff/ff
foreground = rgbi:0/0/0
cursor-color = #fff000fff
palette = 1=rgb:ff/00/00
`);
    expect(colors.background).toBe('#ffffff');
    expect(colors.foreground).toBe('#000000');
    expect(colors.cursorColor).toBe('#ff00ff');
    expect(colors.palette[1]).toBe('#ff0000');
    expect(classifyThemeAppearance(colors.background)).toBe('light');
  });

  it('finds a theme by its exact name first, then by one that differs by case', () => {
    const themes = ['nord', 'Nord', 'Dracula'].map((name) => ({
      name,
      appearance: 'dark' as const,
      background: '#000000',
      foreground: '#ffffff',
      palette: [],
    }));
    expect(findTheme(themes, 'Nord')?.name).toBe('Nord');
    expect(findTheme(themes, 'dracula')?.name).toBe('Dracula');
    expect(findTheme(themes, 'Mine')).toBeUndefined();
  });

  it('features only themes Ghostty bundles', () => {
    expect(FEATURED_THEMES.filter((name) => !GHOSTTY_BUILTIN_THEMES.includes(name))).toEqual([]);
  });
});

describe('loadThemes', () => {
  const catalog = {
    version: 1,
    ghosttyVersion: '1.4.0',
    themes: [
      {
        name: 'Dracula',
        appearance: 'dark',
        background: '#282a36',
        foreground: '#f8f8f2',
        palette: Array(16).fill('#ff5555'),
      },
    ],
  };
  const fetchMock = vi.fn<typeof fetch>();
  let loadThemes: typeof import('@/lib/utils/themes').loadThemes;

  beforeEach(async () => {
    vi.stubGlobal('fetch', fetchMock);
    // The loaded catalog is kept in the module.
    vi.resetModules();
    ({ loadThemes } = await import('@/lib/utils/themes'));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it('loads the catalog from our own site, once for everyone who asks', async () => {
    fetchMock.mockImplementation(async () => Response.json(catalog));

    const [first, second] = await Promise.all([loadThemes(), loadThemes()]);

    expect(first).toEqual(catalog.themes);
    expect(second).toBe(first);
    expect(await loadThemes()).toBe(first);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/ghostty-themes.json']);
  });

  it('can be tried again after a failure', async () => {
    fetchMock.mockResolvedValueOnce(new Response('', { status: 503 }));
    fetchMock.mockResolvedValueOnce(Response.json(catalog));

    await expect(loadThemes()).rejects.toThrow('HTTP 503');
    await expect(loadThemes()).resolves.toEqual(catalog.themes);
  });

  it('gives up on a request that stalls, so it can be tried again', async () => {
    const timeout = new AbortController();
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal);
    fetchMock.mockImplementationOnce(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init!.signal!.addEventListener('abort', () => reject(new Error('timed out')));
        })
    );
    fetchMock.mockResolvedValueOnce(Response.json(catalog));

    const stalled = loadThemes();
    timeout.abort();
    await expect(stalled).rejects.toThrow('timed out');
    await expect(loadThemes()).resolves.toEqual(catalog.themes);
    timeoutSpy.mockRestore();
  });

  it('rejects a catalog that is not valid', async () => {
    fetchMock.mockResolvedValue(Response.json({ ...catalog, version: 2 }));
    await expect(loadThemes()).rejects.toThrow(/Unsupported theme catalog version/);
  });
});
