'use client';

import { Activity, StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { getOptionById } from '@/data/ghostty-options';
import { PREVIEWED_SETTING_IDS } from '@/lib/ghostty/preview-support';
import { forgetPreviewPlatform } from '@/lib/hooks/use-preview-platform';
import { useConfigStore } from '@/lib/store/config-store';
import { FONT_WAIT_MS, resetGhosttyFont } from '@/lib/ghostty/preview-font';
import { GhosttyPreview } from './GhosttyPreview';

type DrawPreview = typeof import('@/lib/ghostty/preview-renderer').drawPreview;

interface Drawing {
  options: Parameters<DrawPreview>[2];
  box: Parameters<DrawPreview>[3];
  /** The sample text, as it was drawn. */
  text: string;
  paint: ReturnType<typeof vi.fn<(cursorShown: boolean) => void>>;
}

const mocks = vi.hoisted(() => ({
  initGhosttyMock: vi.fn(),
  drawings: [] as Drawing[],
  failNextDrawing: false,
  cols: 92,
  watchConfig: null as ((config: Record<string, unknown>) => Record<string, unknown>) | null,
}));
const lastDrawing = () => mocks.drawings[mocks.drawings.length - 1];

vi.mock('@/lib/ghostty/preview-theme', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ghostty/preview-theme')>();
  return {
    ...actual,
    mergePreviewTheme: (...args: Parameters<typeof actual.mergePreviewTheme>) => {
      const merged = actual.mergePreviewTheme(...args);
      return mocks.watchConfig ? mocks.watchConfig(merged) : merged;
    },
  };
});

vi.mock('@/lib/ghostty/init', () => ({
  initGhostty: mocks.initGhosttyMock,
}));

// The drawing itself has its own tests, with the real engine.
vi.mock('@/lib/ghostty/preview-renderer', () => ({
  drawPreview: (...[, , options, box, getText]: Parameters<DrawPreview>) => {
    if (mocks.failNextDrawing) {
      mocks.failNextDrawing = false;
      throw new Error('drawing failed');
    }
    const { cols } = mocks;
    const drawing = { options, box, text: getText(cols, 34, true), paint: vi.fn() };
    mocks.drawings.push(drawing);
    return { cols, rows: 34, paint: drawing.paint };
  },
}));

const getWindow = () => document.querySelector<HTMLElement>('[data-preview-window]')!;
const getTitleBar = () => document.querySelector<HTMLElement>('[data-preview-title-bar]');

function resetMocks() {
  // The tests would start as Linux on CI, where text has another size.
  localStorage.setItem('spectre-preview-platform', 'macos');
  forgetPreviewPlatform();
  localStorage.removeItem('spectre-preview-extras');
  mocks.initGhosttyMock.mockReset();
  // Only passed on, so any object will do.
  mocks.initGhosttyMock.mockResolvedValue({});
  mocks.drawings.length = 0;
  mocks.failNextDrawing = false;
  mocks.cols = 92;
  mocks.watchConfig = null;
  act(() => {
    useConfigStore.getState().resetAll();
  });
}

/** Waits until the preview is live and has drawn. React shows the label first and runs the effect that draws after it. */
async function findLivePreview() {
  expect(await screen.findByText('Live — updates as you edit')).toBeInTheDocument();
  await waitFor(() => expect(mocks.drawings.length).toBeGreaterThan(0));
}

describe('GhosttyPreview lifecycle', () => {
  beforeEach(resetMocks);

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe("waiting for Ghostty's font", () => {
    beforeEach(resetGhosttyFont);
    afterEach(() => {
      Reflect.deleteProperty(document, 'fonts');
      resetGhosttyFont();
    });
    const stubFontLoad = (load: (font: string) => Promise<unknown>) => {
      const spy = vi.fn(load);
      Object.defineProperty(document, 'fonts', { value: { load: spy }, configurable: true });
      return spy;
    };

    it('draws only once the font has loaded', async () => {
      let finish: (faces: unknown[]) => void = () => {};
      const loading = new Promise((resolve) => { finish = resolve; });
      const load = stubFontLoad(() => loading);
      render(<GhosttyPreview />);
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });

      expect(load.mock.calls).toEqual([
        ['16px "JetBrains Mono", monospace'],
        ['italic 16px "JetBrains Mono", monospace'],
      ]);
      expect(mocks.drawings).toHaveLength(0);

      await act(async () => finish([{}]));
      await waitFor(() => expect(mocks.drawings).toHaveLength(1));
    });

    it('draws without a font that is taking too long, and once more when it arrives', async () => {
      vi.useFakeTimers();
      try {
        let finish: (faces: unknown[]) => void = () => {};
        const loading = new Promise((resolve) => { finish = resolve; });
        stubFontLoad(() => loading);
        render(<GhosttyPreview />);
        const settle = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

        await settle(FONT_WAIT_MS - 1);
        expect(mocks.drawings).toHaveLength(0);
        await settle(1);
        expect(mocks.drawings).toHaveLength(1);

        await act(async () => finish([{}]));
        await settle(5000);
        expect(mocks.drawings).toHaveLength(2);
      } finally {
        vi.useRealTimers();
      }
    });

    it('draws again for the late font while its italics hang', async () => {
      vi.useFakeTimers();
      try {
        let finish: (faces: unknown[]) => void = () => {};
        const loading = new Promise((resolve) => { finish = resolve; });
        stubFontLoad((font) => (font.startsWith('italic') ? new Promise(() => {}) : loading));
        render(<GhosttyPreview />);
        const settle = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

        await settle(FONT_WAIT_MS);
        expect(mocks.drawings).toHaveLength(1);
        await act(async () => finish([{}]));
        await settle(0);
        expect(mocks.drawings).toHaveLength(2);
      } finally {
        vi.useRealTimers();
      }
    });

    it('waits for a stalled font once, not each time the preview is shown', async () => {
      vi.useFakeTimers();
      try {
        stubFontLoad(() => new Promise(() => {}));
        const first = render(<GhosttyPreview />);
        await act(() => vi.advanceTimersByTimeAsync(FONT_WAIT_MS));
        first.unmount();
        mocks.drawings.length = 0;
        render(<GhosttyPreview />);
        await act(() => vi.advanceTimersByTimeAsync(0));

        expect(mocks.drawings).toHaveLength(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it('still draws when the font fails to load', async () => {
      stubFontLoad(() => Promise.reject(new Error('blocked')));
      render(<GhosttyPreview />);

      await waitFor(() => expect(mocks.drawings).toHaveLength(1));
      expect(screen.queryByRole('alert')).toBeNull();
    });
  });

  it('draws nothing when the engine is ready only after unmount', async () => {
    let resolveInitialization!: (engine: object) => void;
    mocks.initGhosttyMock.mockImplementationOnce(() => new Promise((resolve) => { resolveInitialization = resolve; }));

    const { unmount } = render(<GhosttyPreview />);
    await waitFor(() => expect(mocks.initGhosttyMock).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('status')).toHaveTextContent('Starting Ghostty…');
    unmount();
    await act(async () => resolveInitialization({}));
    expect(mocks.drawings).toHaveLength(0);

    render(<GhosttyPreview />);
    await waitFor(() => expect(mocks.drawings).toHaveLength(1));
  });

  it('works under StrictMode', async () => {
    // Dev renders run effects, their cleanups, then the effects again.
    render(
      <StrictMode>
        <GhosttyPreview />
      </StrictMode>
    );

    await findLivePreview();
  });

  // Fast Refresh and <Activity> run every effect's cleanup and then the effects again, but keep state and refs.
  describe('when effects re-run with state kept', () => {
    const preview = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <GhosttyPreview />
      </Activity>
    );

    it('draws again after a live preview was hidden, and stops blinking while it is', async () => {
      const { rerender } = render(preview('visible'));
      await findLivePreview();

      vi.useFakeTimers();
      try {
        rerender(preview('hidden'));
        const { paint } = lastDrawing();
        paint.mockClear();
        await act(() => vi.advanceTimersByTimeAsync(2000));
        expect(paint).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }

      const count = mocks.drawings.length;
      rerender(preview('visible'));
      await waitFor(() => expect(mocks.drawings.length).toBeGreaterThan(count));
      expect(screen.getByText('Live — updates as you edit')).toBeInTheDocument();
    });

    it('starts over when it is hidden while still loading', async () => {
      mocks.initGhosttyMock.mockImplementationOnce(() => new Promise<void>(() => undefined));
      const { rerender } = render(preview('visible'));
      await waitFor(() => expect(mocks.initGhosttyMock).toHaveBeenCalledTimes(1));

      rerender(preview('hidden'));
      rerender(preview('visible'));

      await waitFor(() => expect(mocks.drawings.length).toBeGreaterThan(0));
      expect(await screen.findByText('Live — updates as you edit')).toBeInTheDocument();
    });
  });

  describe('blinking', () => {
    const drawWith = async (blink: boolean) => {
      vi.useFakeTimers();
      act(() => useConfigStore.getState().setValue('cursor-style-blink', blink));
      render(<GhosttyPreview />);
      await act(() => vi.advanceTimersByTimeAsync(0));
      return lastDrawing().paint;
    };
    afterEach(() => {
      vi.useRealTimers();
    });

    it('hides and shows the cursor at the pace of Ghostty', async () => {
      const paint = await drawWith(true);

      await act(() => vi.advanceTimersByTimeAsync(599));
      expect(paint).not.toHaveBeenCalled();
      await act(() => vi.advanceTimersByTimeAsync(1201));
      expect(paint.mock.calls).toEqual([[false], [true], [false]]);
    });

    it('leaves a steady cursor alone', async () => {
      const paint = await drawWith(false);

      await act(() => vi.advanceTimersByTimeAsync(3000));
      expect(paint).not.toHaveBeenCalled();
    });

    it('stops for an older drawing once there is a new one', async () => {
      const paint = await drawWith(true);

      act(() => useConfigStore.getState().setValue('font-size', 20));
      await act(() => vi.advanceTimersByTimeAsync(1800));
      expect(paint).not.toHaveBeenCalled();
      expect(lastDrawing().paint).toHaveBeenCalledTimes(3);
    });
  });

  it('starts from Ghostty\'s own colors when none are set', async () => {
    render(<GhosttyPreview />);
    await waitFor(() => expect(mocks.drawings).toHaveLength(1));

    expect(mocks.drawings[0].options.colors).toMatchObject({ background: '#282c34', foreground: '#ffffff' });
    expect(getWindow()).toHaveStyle({ backgroundColor: '#282c34' });
  });

  it.each([
    ['MacIntel', 'macos', 13, 'OS:\x1b[0m macOS'],
    ['Win32', 'macos', 13, 'OS:\x1b[0m macOS'],
    ['Linux x86_64', 'linux', 16, 'OS:\x1b[0m Linux'],
  ])('starts as Ghostty looks on %s', async (navigatorPlatform, platform, fontSize, label) => {
    localStorage.removeItem('spectre-preview-platform');
    forgetPreviewPlatform();
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue(navigatorPlatform);
    // jsdom names the machine the tests run on here.
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('');
    render(<GhosttyPreview />);
    await waitFor(() => expect(mocks.drawings).toHaveLength(1));

    expect(getWindow()).toHaveAttribute('data-preview-window', platform);
    expect(lastDrawing().options.fontSize).toBe(fontSize);
    expect(lastDrawing().text).toContain(label);
  });

  it('switches to the other system, and remembers it', async () => {
    localStorage.removeItem('spectre-preview-platform');
    forgetPreviewPlatform();
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel');
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('');
    const { unmount } = render(<GhosttyPreview />);
    await waitFor(() => expect(mocks.drawings).toHaveLength(1));
    const choice = screen.getByRole('radiogroup', { name: 'Show the preview as on' });
    expect(choice).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'Linux' }));
    expect(getTitleBar()).toHaveAttribute('data-preview-title-bar', 'gtk');
    expect(mocks.drawings).toHaveLength(2);
    expect(lastDrawing().text).toContain('OS:\x1b[0m Linux');

    unmount();
    // A new visit, so this has to come from the browser's storage.
    forgetPreviewPlatform();
    render(<GhosttyPreview />);
    expect(screen.getByRole('radio', { name: 'Linux' })).toBeChecked();
  });

  it('draws the window by its settings, without drawing the terminal again', async () => {
    render(<GhosttyPreview />);
    await waitFor(() => expect(mocks.drawings).toHaveLength(1));
    const set = (id: string, value: unknown) => act(() => useConfigStore.getState().setValue(id, value));
    const part = (name: string) => getTitleBar()!.querySelector(`[data-part="${name}"]`);

    expect(getWindow()).toHaveStyle({ borderRadius: '16px' });
    expect([part('buttons') !== null, part('folder') !== null]).toEqual([true, true]);
    set('title', 'Work');
    set('macos-titlebar-style', 'native');
    set('macos-window-buttons', 'hidden');
    expect(getTitleBar()).toHaveTextContent('Work');
    expect(screen.getByText('Work')).toHaveClass('font-bold');
    set('window-title-font-family', 'Menlo');
    expect(screen.getByText('Work')).not.toHaveClass('font-bold');
    expect(getTitleBar()!.style.fontFamily).toMatch(/^"?Menlo"?, system-ui/);
    expect([part('buttons') !== null, part('folder') !== null]).toEqual([false, true]);
    set('window-decoration', 'none');
    expect(getTitleBar()).toBeNull();
    expect(getWindow().style.borderRadius).toMatch(/^0(px)?$/);
    expect(mocks.drawings).toHaveLength(1);

    set('window-decoration', 'auto');
    set('window-subtitle', 'working-directory');
    fireEvent.click(screen.getByRole('radio', { name: 'Linux' }));
    expect(getTitleBar()).toHaveTextContent('Work/home/user');
    set('gtk-titlebar-style', 'tabs');
    expect(getTitleBar()).toHaveAttribute('data-preview-title-bar', 'gtk-tabs');
    set('window-decoration', 'server');
    const bars = [...document.querySelectorAll<HTMLElement>('[data-preview-title-bar]')];
    expect(bars.map((bar) => bar.dataset.previewTitleBar)).toEqual(['desktop', 'gtk-tabs']);
  });

  it('adds a split and tabs when asked, and remembers both', async () => {
    const { unmount } = render(<GhosttyPreview />);
    await waitFor(() => expect(mocks.drawings).toHaveLength(1));
    const split = screen.getByRole('button', { name: 'Split' });
    expect(split).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getAllByRole('img')).toHaveLength(1);

    fireEvent.click(split);
    expect(split).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByRole('img')).toHaveLength(2);
    // The one that was there isn't drawn again for it.
    expect(mocks.drawings).toHaveLength(2);
    expect(lastDrawing().text).toContain('First config');
    expect(lastDrawing().options.cursorStyle).toBe('block_hollow');
    act(() => useConfigStore.getState().setValue('split-divider-color', '#ff0000'));
    expect(document.querySelector('[data-preview-divider]')).toHaveStyle({ backgroundColor: '#ff0000' });

    fireEvent.click(screen.getByRole('button', { name: 'Tabs' }));
    const kinds = () =>
      [...document.querySelectorAll<HTMLElement>('[data-preview-title-bar]')].map((bar) => bar.dataset.previewTitleBar);
    expect(kinds()).toEqual(['macos', 'macos-tab-bar']);
    const tabParts = [...document.querySelectorAll<HTMLElement>('[data-preview-title-bar="macos-tab-bar"] [data-part]')];
    expect(tabParts.map((part) => part.dataset.part)).toEqual(['tab', 'tab', 'add-tab']);
    // Only the open one has the text color of the bar.
    expect(tabParts.map((part) => part.style.color !== '')).toEqual([false, true, false]);
    fireEvent.click(screen.getByRole('radio', { name: 'Linux' }));
    act(() => useConfigStore.getState().setValue('gtk-tabs-location', 'bottom'));
    expect(kinds()).toEqual(['gtk', 'gtk-tab-bar']);
    // Below the terminals.
    const [terminal] = screen.getAllByRole('img');
    const tabBar = document.querySelector('[data-preview-title-bar="gtk-tab-bar"]')!;
    expect(terminal.compareDocumentPosition(tabBar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    unmount();
    render(<GhosttyPreview />);
    expect(screen.getByRole('button', { name: 'Tabs' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByRole('img')).toHaveLength(2);
  });

  it('fades only the background with background-opacity, not the text', async () => {
    act(() => {
      useConfigStore.getState().setValue('background', '#123456');
      useConfigStore.getState().setValue('background-opacity', 0.5);
    });

    render(<GhosttyPreview />);
    await waitFor(() => expect(mocks.drawings).toHaveLength(1));

    const previewWindow = getWindow();
    // The drawing has the color, with a desktop behind it.
    expect(previewWindow.style.backgroundColor).toBe('');
    expect(document.querySelector('[data-preview-backdrop]')).not.toBeNull();
    expect(previewWindow.style.opacity).toBe('');
    // The drawing gets both, as inverse text keeps the full color.
    expect(mocks.drawings[0].options.colors).toMatchObject({
      background: '#123456', backgroundAlpha: 0.5, foreground: '#ffffff',
    });

    act(() => useConfigStore.getState().setValue('background-opacity', 1));
    expect(previewWindow).toHaveStyle({ backgroundColor: '#123456' });
    expect(document.querySelector('[data-preview-backdrop]')).toBeNull();
  });

  it('paints the preview window with the color forms of Ghostty 1.4 as CSS can read them', async () => {
    act(() => {
      useConfigStore.getState().setValue('background', 'rgb:00/00/ff');
      useConfigStore.getState().setValue('foreground', 'rgbi:1/1/1');
    });

    render(<GhosttyPreview />);
    await waitFor(() => expect(mocks.drawings).toHaveLength(1));

    expect(getWindow()).toHaveStyle({ backgroundColor: '#0000ff' });
  });

  it("keeps macOS's scrollbar out of the window's round corners", async () => {
    render(<GhosttyPreview />);
    await waitFor(() => expect(mocks.drawings).toHaveLength(1));
    const gaps = () =>
      [...document.querySelectorAll('[data-part="scrollbar"]')].map((bar) => /bottom-\[(\d+)px\]/.exec(bar.className)?.[1]);

    expect(gaps()).toEqual(['11']);
    fireEvent.click(screen.getByRole('button', { name: 'Split' }));
    expect(gaps()).toEqual(['3', '11']);
    // A window without decorations has square ones.
    act(() => useConfigStore.getState().setValue('window-decoration', 'none'));
    expect(gaps()).toEqual(['3', '3']);
    fireEvent.click(screen.getByRole('radio', { name: 'Linux' }));
    expect(gaps()).toEqual(['9', '9']);
  });

  it('draws an edit at once, and only for settings the preview shows', async () => {
    render(<GhosttyPreview />);
    await waitFor(() => expect(mocks.drawings).toHaveLength(1));

    act(() => {
      useConfigStore.getState().setValue('scrollback-limit-bytes', 100_000_000);
      useConfigStore.getState().setValue('font-thicken', true);
      useConfigStore.getState().setValue('keybind', ['ctrl+a=new_tab']);
    });
    expect(mocks.drawings).toHaveLength(1);

    act(() => useConfigStore.getState().setValue('font-size', 18));
    expect(mocks.drawings).toHaveLength(2);
    expect(lastDrawing().options.fontSize).toBe(18);
    // The engine is loaded once and shared.
    expect(mocks.initGhosttyMock).toHaveBeenCalledTimes(1);
  });

  it('announces a drawing that fails, and draws again on Retry', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mocks.failNextDrawing = true;

    render(<GhosttyPreview />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("Preview couldn't start");
    expect(alert).toHaveTextContent('drawing failed');
    expect(errorSpy).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await findLivePreview();
    expect(mocks.drawings).toHaveLength(1);
  });
});

describe('GhosttyPreview pane', () => {
  beforeEach(resetMocks);

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('says it is loading, then live, and shows the terminal grid', async () => {
    render(<GhosttyPreview />);
    expect(screen.getByText('Loading preview')).toBeTruthy();

    expect(await screen.findByText('Live — updates as you edit')).toBeTruthy();
    expect(await screen.findByText('92×34')).toBeTruthy();
  });

  it('draws a failure on the app surface, not the terminal colors, and offers the config', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mocks.failNextDrawing = true;
    const onViewConfig = vi.fn();

    render(<GhosttyPreview onViewConfig={onViewConfig} />);

    const alert = await screen.findByRole('alert');
    expect(alert.className).toContain('bg-card');
    expect(screen.getByText('Preview unavailable')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'View config' }));
    expect(onViewConfig).toHaveBeenCalledTimes(1);
  });

  it('drops the grid size when the preview stops being live', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<GhosttyPreview />);
    await screen.findByText('92×34');

    mocks.failNextDrawing = true;
    act(() => {
      useConfigStore.getState().setValue('font-size', 17);
    });

    await screen.findByRole('alert');
    expect(screen.queryByText('92×34')).toBeNull();
  });

  it('names the picture for someone who cannot see it, and takes no keyboard focus', async () => {
    render(<GhosttyPreview />);
    await screen.findByText('92×34');

    const picture = screen.getByRole('img', { name: 'Sample terminal text drawn with your settings' });
    expect(picture.closest('[tabindex]')).toBeNull();
    expect(document.activeElement).toBe(document.body);
  });

  it('draws again when its box changes size, with the sample for the new width', async () => {
    const callbacks = new Set<() => void>();
    vi.stubGlobal('ResizeObserver', class {
      constructor(private callback: () => void) {}
      observe() {
        callbacks.add(this.callback);
      }
      disconnect() {
        callbacks.delete(this.callback);
      }
    });
    let size = { width: 700, height: 500 };
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => size.width);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => size.height);
    const resize = () => act(() => callbacks.forEach((callback) => callback()));
    try {
      const { unmount } = render(<GhosttyPreview />);
      resize();
      await waitFor(() => expect(lastDrawing()?.box).toEqual(size));
      expect(lastDrawing().text).toContain('Search match');

      // The pane narrows, as when a phone rotates.
      size = { width: 300, height: 500 };
      mocks.cols = 37;
      resize();
      expect(lastDrawing().box).toEqual(size);
      // The title sits under the logo instead of beside it.
      expect(lastDrawing().text).toMatch(/\r\n {2}\x1b\[2mPowered by libghostty WASM/);

      // The same size again is no reason to draw.
      const count = mocks.drawings.length;
      resize();
      expect(mocks.drawings).toHaveLength(count);

      unmount();
      expect(callbacks.size).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  // Some settings may only be read when another has a value, so once with nothing set and once with every marked one.
  it.each([
    ['nothing', {}],
    ['every marked setting', {
      'font-family': ['Menlo'], 'font-size': 14, theme: '/a/theme/file', background: '#123456', foreground: '#eeeeee',
      'background-opacity': 0.5, 'background-image': '~/a.png', 'selection-background': '#333333', 'selection-foreground': 'cell-foreground',
      'cursor-color': '#ff0000', 'cursor-text': '#000000', 'cursor-style': 'block_hollow', 'cursor-style-blink': true,
      palette: ['1=#ff0000', '100=#00ff00'], 'window-theme': 'ghostty', 'macos-titlebar-style': 'native',
      'window-titlebar-background': '#000000', 'window-titlebar-foreground': '#ffffff',
    }],
  ])('reads only the settings the editor marks as shown in the preview, with %s set', async (_, config) => {
    const read = new Set<string>();
    const get = (target: Record<string, unknown>, key: string | symbol) => {
      if (typeof key === 'string' && getOptionById(key)) read.add(key);
      return Reflect.get(target, key);
    };
    mocks.watchConfig = (values) => new Proxy(values, {
      get,
      has: () => { throw new Error('This test only follows settings the preview reads by name.'); },
      ownKeys: () => { throw new Error('This test only follows settings the preview reads by name.'); },
    });
    act(() => useConfigStore.setState({ config: new Proxy<Record<string, unknown>>(config, { get }) }));
    render(<GhosttyPreview />);
    await waitFor(() => expect(mocks.drawings).toHaveLength(1));
    // Each system has settings of its own.
    for (const name of ['macOS', 'Linux']) fireEvent.click(screen.getByRole('radio', { name }));

    expect(PREVIEWED_SETTING_IDS).toEqual(expect.arrayContaining([...read]));
    if (Object.keys(config).length > 0) expect([...read].sort()).toEqual([...PREVIEWED_SETTING_IDS].sort());
  });

  it('offers no View config button when the caller gave no way to open it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mocks.failNextDrawing = true;

    render(<GhosttyPreview />);

    await screen.findByRole('alert');
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'View config' })).toBeNull();
  });
});
