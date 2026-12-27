'use client';

import { Activity, StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { getOptionById } from '@/data/ghostty-options';
import { PREVIEWED_SETTING_IDS } from '@/lib/ghostty/preview-support';
import { useConfigStore } from '@/lib/store/config-store';
import { FONT_WAIT_MS, resetGhosttyFont } from '@/lib/ghostty/preview-font';
import { GhosttyPreview } from './GhosttyPreview';

interface MockTerminalInstance {
  options: Record<string, unknown>;
  loadAddon: ReturnType<typeof vi.fn>;
  open: ReturnType<typeof vi.fn>;
  write: ReturnType<typeof vi.fn>;
  dispose: ReturnType<typeof vi.fn>;
}

interface MockFitAddonInstance {
  fit: ReturnType<typeof vi.fn>;
  dispose: ReturnType<typeof vi.fn>;
}

const mocks = vi.hoisted(() => ({
  initGhosttyMock: vi.fn(),
  terminalInstances: [] as MockTerminalInstance[],
  fitAddonInstances: [] as MockFitAddonInstance[],
  failNextOpen: false,
  focusCalls: 0,
  onOpen: null as (() => void) | null,
  cols: 92,
  watchConfig: null as ((config: Record<string, unknown>) => Record<string, unknown>) | null,
}));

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

vi.mock('ghostty-web', () => {
  class MockTerminal {
    options: Record<string, unknown>;
    loadAddon = vi.fn();
    open = vi.fn(function (this: MockTerminal) {
      if (mocks.failNextOpen) {
        mocks.failNextOpen = false;
    mocks.watchConfig = null;
        throw new Error('open failed');
      }
      mocks.onOpen?.();
      // Like ghostty-web, open() ends by focusing the terminal.
      this.focus();
    });
    focus() {
      mocks.focusCalls += 1;
    }
    write = vi.fn();
    dispose = vi.fn();
    cols = mocks.cols;
    rows = 34;

    constructor(options: Record<string, unknown>) {
      this.options = options;
      mocks.terminalInstances.push(this);
    }
  }

  class MockFitAddon {
    fit = vi.fn();
    dispose = vi.fn();

    constructor() {
      mocks.fitAddonInstances.push(this);
    }
  }

  return {
    FitAddon: MockFitAddon,
    Terminal: MockTerminal,
    init: vi.fn(),
  };
});

describe('GhosttyPreview lifecycle', () => {
  beforeEach(() => {
    mocks.initGhosttyMock.mockReset();
    mocks.initGhosttyMock.mockResolvedValue(undefined);
    mocks.terminalInstances.length = 0;
    mocks.fitAddonInstances.length = 0;
    mocks.failNextOpen = false;
    mocks.focusCalls = 0;
    act(() => {
      useConfigStore.getState().resetAll();
    });
  });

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
    const stubFontLoad = (load: () => Promise<unknown>) => {
      const spy = vi.fn(load);
      Object.defineProperty(document, 'fonts', { value: { load: spy }, configurable: true });
      return spy;
    };

    it('opens the terminal only once the font has loaded', async () => {
      let finish: (faces: unknown[]) => void = () => {};
      const load = stubFontLoad(() => new Promise((resolve) => { finish = resolve; }));
      render(<GhosttyPreview />);
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });

      expect(load).toHaveBeenCalledWith(expect.stringContaining('"JetBrains Mono"'));
      expect(mocks.terminalInstances).toHaveLength(0);

      await act(async () => finish([{}]));
      await waitFor(() => expect(mocks.terminalInstances).toHaveLength(1));
    });

    it.each([
      ['left alone', false],
      ['edited meanwhile', true],
    ])('opens without a font that is taking too long, and once more when it arrives: %s', async (_, edited) => {
      vi.useFakeTimers();
      try {
        let finish: (faces: unknown[]) => void = () => {};
        stubFontLoad(() => new Promise((resolve) => { finish = resolve; }));
        render(<GhosttyPreview />);
        const settle = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

        await settle(FONT_WAIT_MS - 1);
        expect(mocks.terminalInstances).toHaveLength(0);
        await settle(1);
        expect(mocks.terminalInstances).toHaveLength(1);

        if (edited) {
          // The edit's terminal doesn't wait for the font all over again.
          act(() => useConfigStore.getState().setValue('font-size', 20));
          await settle(400);
          expect(mocks.terminalInstances).toHaveLength(2);
        }
        const opened = mocks.terminalInstances.length;

        await act(async () => finish([{}]));
        await settle(5000);
        expect(mocks.terminalInstances).toHaveLength(opened + 1);
        expect(mocks.terminalInstances[opened - 1].dispose).toHaveBeenCalled();
        expect(mocks.terminalInstances[opened].dispose).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });

    it('opens again when the font arrives while the first terminal is opening', async () => {
      vi.useFakeTimers();
      try {
        let finish: (faces: unknown[]) => void = () => {};
        stubFontLoad(() => new Promise((resolve) => { finish = resolve; }));
        // open() is when the terminal exists but the preview isn't shown as ready yet.
        mocks.onOpen = () => finish([{}]);
        render(<GhosttyPreview />);
        await act(() => vi.advanceTimersByTimeAsync(FONT_WAIT_MS));
        await act(() => vi.advanceTimersByTimeAsync(5000));

        expect(mocks.terminalInstances).toHaveLength(2);
        expect(mocks.terminalInstances[1].dispose).not.toHaveBeenCalled();
        expect(screen.queryByRole('status')).toBeNull();
      } finally {
        mocks.onOpen = null;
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
        render(<GhosttyPreview />);
        await act(() => vi.advanceTimersByTimeAsync(0));

        expect(mocks.terminalInstances).toHaveLength(2);
      } finally {
        vi.useRealTimers();
      }
    });

    it('still opens when the font fails to load', async () => {
      stubFontLoad(() => Promise.reject(new Error('blocked')));
      render(<GhosttyPreview />);

      await waitFor(() => expect(mocks.terminalInstances).toHaveLength(1));
      expect(screen.queryByRole('alert')).toBeNull();
    });
  });

  it('does not attach a terminal when initialization finishes after unmount', async () => {
    let resolveInitialization!: () => void;
    mocks.initGhosttyMock.mockImplementationOnce(
      () => new Promise<void>((resolve) => {
        resolveInitialization = resolve;
      })
    );

    const { unmount } = render(<GhosttyPreview />);
    await waitFor(() => expect(mocks.initGhosttyMock).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('status')).toHaveTextContent('Starting Ghostty…');

    unmount();

    await act(async () => {
      resolveInitialization();
    });

    await waitFor(() => expect(mocks.terminalInstances).toHaveLength(0));

    render(<GhosttyPreview />);
    await waitFor(() => expect(mocks.terminalInstances).toHaveLength(1));
    expect(mocks.terminalInstances[0].open).toHaveBeenCalledTimes(1);
  });

  it('disposes the active terminal on unmount and creates a new one when remounted', async () => {
    const { unmount } = render(<GhosttyPreview />);
    await waitFor(() => expect(mocks.terminalInstances).toHaveLength(1));

    unmount();
    expect(mocks.terminalInstances[0].dispose).toHaveBeenCalledTimes(1);
    expect(mocks.fitAddonInstances[0].dispose).toHaveBeenCalledTimes(1);

    render(<GhosttyPreview />);
    await waitFor(() => expect(mocks.terminalInstances).toHaveLength(2));
    expect(mocks.terminalInstances[1].open).toHaveBeenCalledTimes(1);
  });

  it('keeps one live terminal under StrictMode and disposes it on unmount', async () => {
    // Dev renders run effects, their cleanups, then the effects again.
    const { unmount } = render(
      <StrictMode>
        <GhosttyPreview />
      </StrictMode>
    );
    const live = () => mocks.terminalInstances.filter((term) => term.dispose.mock.calls.length === 0);
    await waitFor(() => expect(live()).toHaveLength(1));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(live()).toHaveLength(1);

    unmount();

    expect(live()).toHaveLength(0);
  });

  // Fast Refresh and <Activity> run every effect's cleanup and then the effects again, but keep state and
  // refs. The cleanup disposes the terminal, so the preview has to notice that it needs a new one.
  describe('when effects re-run with state kept', () => {
    const preview = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <GhosttyPreview />
      </Activity>
    );

    it('creates the terminal again after a live preview is torn down', async () => {
      const { rerender } = render(preview('visible'));
      await screen.findByText('Live — updates as you edit');

      rerender(preview('hidden'));
      expect(mocks.terminalInstances[0].dispose).toHaveBeenCalledTimes(1);
      rerender(preview('visible'));

      await waitFor(() => expect(mocks.terminalInstances).toHaveLength(2));
      expect(mocks.terminalInstances[1].dispose).not.toHaveBeenCalled();
      expect(await screen.findByText('Live — updates as you edit')).toBeInTheDocument();
    });

    it('starts over when it is torn down while still loading', async () => {
      mocks.initGhosttyMock.mockImplementationOnce(() => new Promise<void>(() => undefined));
      const { rerender } = render(preview('visible'));
      await waitFor(() => expect(mocks.initGhosttyMock).toHaveBeenCalledTimes(1));

      rerender(preview('hidden'));
      rerender(preview('visible'));

      await waitFor(() => expect(mocks.terminalInstances).toHaveLength(1));
      expect(await screen.findByText('Live — updates as you edit')).toBeInTheDocument();
    });
  });

  it('starts from Ghostty\'s own colors when none are set', async () => {
    render(<GhosttyPreview />);
    await waitFor(() => expect(mocks.terminalInstances).toHaveLength(1));

    expect(mocks.terminalInstances[0].options.theme).toMatchObject({
      background: '#282c34',
      foreground: '#ffffff',
      red: '#cc6666',
    });
    expect(screen.getByText(/^Ghostty Preview/).closest('.rounded-xl')).toHaveStyle({ backgroundColor: '#282c34' });
  });

  // The macOS title is softer than the Linux one: white at 60% over the background, against plain white.
  it.each([
    ['MacIntel', '#a9abae'],
    ['Linux x86_64', '#ffffff'],
  ])('draws a readable title on %s', (platform, color) => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform);
    // jsdom names the machine the tests run on here.
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('');
    render(<GhosttyPreview />);
    const title = screen.getByText(/^Ghostty Preview/);
    expect(title).toHaveStyle({ color });

    // The C64 theme's own colors are too close to each other for small text.
    act(() => {
      useConfigStore.getState().setValue('background', '#40318d');
      useConfigStore.getState().setValue('foreground', '#7869c4');
    });
    expect(title).toHaveStyle({ color: '#ffffff' });
  });

  it('fades only the background with background-opacity, not the text', async () => {
    act(() => {
      useConfigStore.getState().setValue('background', '#123456');
      useConfigStore.getState().setValue('background-opacity', 0.5);
    });

    render(<GhosttyPreview />);
    await waitFor(() => expect(mocks.terminalInstances).toHaveLength(1));

    const previewWindow = screen
      .getByText(/^Ghostty Preview/)
      .closest('.rounded-xl');
    // Halfway between #123456 and the page behind it, in the window and in the terminal.
    expect(previewWindow).toHaveStyle({ backgroundColor: '#132536' });
    expect((previewWindow as HTMLElement).style.opacity).toBe('');
    expect(mocks.terminalInstances[0].options.theme).toMatchObject({
      background: '#132536',
      foreground: '#ffffff',
    });
    // Inverse text keeps the full background color.
    await waitFor(() =>
      expect(mocks.terminalInstances[0].write).toHaveBeenCalledWith(expect.stringContaining('\x1b[38;2;18;52;86;48;2;255;255;255mInverse'))
    );
  });

  it('paints the preview window with the color forms of Ghostty 1.4 as CSS can read them', async () => {
    act(() => {
      useConfigStore.getState().setValue('background', 'rgb:00/00/ff');
      useConfigStore.getState().setValue('foreground', 'rgbi:1/1/1');
    });

    render(<GhosttyPreview />);
    await waitFor(() => expect(mocks.terminalInstances).toHaveLength(1));

    const previewWindow = screen.getByText(/^Ghostty Preview/).closest('.rounded-xl');
    expect(previewWindow).toHaveStyle({ backgroundColor: '#0000ff' });
    expect(screen.getByText(/^Ghostty Preview/)).toHaveStyle({ color: '#ffffff' });
  });

  it('lets a newer config creation supersede an in-flight request', async () => {
    let resolveStaleCreation!: () => void;
    mocks.initGhosttyMock
      .mockResolvedValueOnce(undefined)
      .mockImplementationOnce(
        () => new Promise<void>((resolve) => {
          resolveStaleCreation = resolve;
        })
      )
      .mockResolvedValueOnce(undefined);

    render(<GhosttyPreview />);
    await waitFor(() => expect(mocks.terminalInstances).toHaveLength(1));

    act(() => {
      useConfigStore.getState().setValue('font-size', 14);
    });
    await waitFor(
      () => expect(mocks.initGhosttyMock).toHaveBeenCalledTimes(2),
      { timeout: 1_000 }
    );

    act(() => {
      useConfigStore.getState().setValue('font-size', 16);
    });
    await waitFor(
      () => expect(mocks.terminalInstances).toHaveLength(2),
      { timeout: 1_000 }
    );

    await act(async () => {
      resolveStaleCreation();
    });

    expect(mocks.terminalInstances).toHaveLength(2);
    expect(mocks.terminalInstances[0].dispose).toHaveBeenCalledTimes(1);
    expect(mocks.terminalInstances[1].options.fontSize).toBe(16);
  });

  it('does not recreate the terminal when non-previewed options change', async () => {
    render(<GhosttyPreview />);
    await waitFor(() => expect(mocks.terminalInstances).toHaveLength(1));

    act(() => {
      useConfigStore.getState().setValue('scrollback-limit-bytes', 100_000_000);
      useConfigStore.getState().setValue('font-style', 'Bold');
      useConfigStore.getState().setValue('keybind', ['ctrl+a=new_tab']);
    });

    // Wait past the 300 ms debounce window to confirm no rebuild is scheduled.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 450));
    });

    expect(mocks.terminalInstances).toHaveLength(1);
    expect(mocks.terminalInstances[0].dispose).not.toHaveBeenCalled();

    // A mapped option still triggers a rebuild.
    act(() => {
      useConfigStore.getState().setValue('font-size', 18);
    });
    await waitFor(
      () => expect(mocks.terminalInstances).toHaveLength(2),
      { timeout: 1_000 }
    );
    expect(mocks.terminalInstances[0].dispose).toHaveBeenCalledTimes(1);
    expect(mocks.terminalInstances[1].options.fontSize).toBe(18);
  });

  it('cancels an in-flight rebuild if the user reverts back to the active preview signature', async () => {
    let resolveInFlight!: () => void;
    mocks.initGhosttyMock
      .mockResolvedValueOnce(undefined)
      .mockImplementationOnce(
        () => new Promise<void>((resolve) => {
          resolveInFlight = resolve;
        })
      );

    render(<GhosttyPreview />);
    await waitFor(() => expect(mocks.terminalInstances).toHaveLength(1));

    act(() => {
      useConfigStore.getState().setValue('font-size', 16);
    });
    await waitFor(
      () => expect(mocks.initGhosttyMock).toHaveBeenCalledTimes(2),
      { timeout: 1_000 }
    );

    // Revert before the in-flight creation resolves.
    act(() => {
      useConfigStore.getState().resetValue('font-size');
    });

    await act(async () => {
      resolveInFlight();
    });

    // The active terminal stays mounted and the stale rebuild is discarded.
    expect(mocks.terminalInstances).toHaveLength(1);
    expect(mocks.terminalInstances[0].dispose).not.toHaveBeenCalled();
  });

  it('disposes partially created resources and announces open failures', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mocks.failNextOpen = true;

    render(<GhosttyPreview />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("Preview couldn't start");
    expect(alert).toHaveTextContent('open failed');
    expect(mocks.terminalInstances[0].dispose).toHaveBeenCalledTimes(1);
    expect(mocks.fitAddonInstances[0].dispose).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalled();
  });
});

describe('GhosttyPreview focus', () => {
  beforeEach(() => {
    mocks.initGhosttyMock.mockReset();
    mocks.initGhosttyMock.mockResolvedValue(undefined);
    mocks.terminalInstances.length = 0;
    mocks.focusCalls = 0;
  });

  afterEach(() => cleanup());

  it('does not take keyboard focus from the field being edited when it creates a terminal', async () => {
    render(
      <>
        <input aria-label="font style" />
        <GhosttyPreview />
      </>
    );
    const field = screen.getByLabelText('font style');
    field.focus();

    await waitFor(() => expect(mocks.terminalInstances).toHaveLength(1));
    const [terminal] = mocks.terminalInstances;
    await waitFor(() => expect(terminal.open).toHaveBeenCalledTimes(1));

    expect(mocks.focusCalls).toBe(0);
    expect(document.activeElement).toBe(field);
    // The terminal's own focus() is restored for explicit use afterwards.
    expect(Object.prototype.hasOwnProperty.call(terminal, 'focus')).toBe(false);
  });
});

describe('GhosttyPreview pane', () => {
  beforeEach(() => {
    mocks.initGhosttyMock.mockReset();
    mocks.initGhosttyMock.mockResolvedValue(undefined);
    mocks.terminalInstances.length = 0;
    mocks.fitAddonInstances.length = 0;
    mocks.failNextOpen = false;
    act(() => {
      useConfigStore.getState().resetAll();
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('says it is loading, then live, and shows the terminal grid', async () => {
    render(<GhosttyPreview />);
    expect(screen.getByText('Loading preview')).toBeTruthy();

    expect(await screen.findByText('Live — updates as you edit')).toBeTruthy();
    expect(await screen.findByText('92×34')).toBeTruthy();
    expect(screen.getByText('libghostty · wasm')).toBeTruthy();
  });

  it('draws a failure on the app surface, not the terminal colors, and offers the config', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mocks.failNextOpen = true;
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

    mocks.initGhosttyMock.mockRejectedValueOnce(new Error('engine gone'));
    mocks.terminalInstances.length = 0;
    act(() => {
      useConfigStore.getState().setValue('font-size', 17);
    });

    await screen.findByRole('alert', {}, { timeout: 2000 });
    expect(screen.queryByText('92×34')).toBeNull();
  });

  it('writes the compact sample when the terminal is narrower than the wide one', async () => {
    mocks.cols = 37;
    try {
      render(<GhosttyPreview />);
      await waitFor(() => expect(mocks.terminalInstances).toHaveLength(1));
      const terminal = mocks.terminalInstances[0];
      await waitFor(() => expect(terminal.write).toHaveBeenCalledTimes(2));

      const sample = String(terminal.write.mock.calls[1][0]);
      // The title sits under the logo instead of beside it.
      expect(sample).toMatch(/\r\n {2}\x1b\[2mPowered by libghostty WASM/);
    } finally {
      mocks.cols = 92;
    }
  });

  it('swaps the sample when a resize crosses the narrow/wide threshold', async () => {
    const callbacks = new Set<() => void>();
    const original = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class {
      private callback: () => void;
      constructor(callback: () => void) {
        this.callback = callback;
        callbacks.add(callback);
      }
      observe() {}
      unobserve() {}
      disconnect() {
        callbacks.delete(this.callback);
      }
    } as unknown as typeof ResizeObserver;
    const resize = () => act(() => [...callbacks].forEach((callback) => callback()));
    try {
      render(<GhosttyPreview />);
      await waitFor(() => expect(mocks.terminalInstances).toHaveLength(1));
      const terminal = mocks.terminalInstances[0] as MockTerminalInstance & { cols: number };
      await waitFor(() => expect(terminal.write).toHaveBeenCalledTimes(2));
      const wideSample = String(terminal.write.mock.calls[1][0]);

      // The pane narrows, as when a phone rotates.
      terminal.cols = 37;
      resize();
      expect(terminal.write).toHaveBeenCalledTimes(4);
      const compactSample = String(terminal.write.mock.calls[3][0]);
      expect(compactSample).not.toBe(wideSample);

      // Staying narrow does not redraw.
      resize();
      expect(terminal.write).toHaveBeenCalledTimes(4);

      // And it widens again.
      terminal.cols = 92;
      resize();
      expect(terminal.write).toHaveBeenCalledTimes(6);
      expect(String(terminal.write.mock.calls[5][0])).toBe(wideSample);
    } finally {
      globalThis.ResizeObserver = original;
    }
  });

  it('refits once more after a resize, in case the first fit was skipped', async () => {
    const callbacks = new Set<() => void>();
    const original = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class {
      private callback: () => void;
      constructor(callback: () => void) {
        this.callback = callback;
        callbacks.add(callback);
      }
      observe() {}
      unobserve() {}
      disconnect() {
        callbacks.delete(this.callback);
      }
    } as unknown as typeof ResizeObserver;
    try {
      render(<GhosttyPreview />);
      await waitFor(() => expect(mocks.terminalInstances).toHaveLength(1));
      const terminal = mocks.terminalInstances[0] as MockTerminalInstance & { cols: number };
      const fitAddon = mocks.fitAddonInstances[0];
      await waitFor(() => expect(terminal.write).toHaveBeenCalledTimes(2));
      fitAddon.fit.mockClear();

      // ghostty-web skips fit() just after a resize, so the width has not changed yet.
      act(() => [...callbacks].forEach((callback) => callback()));
      expect(fitAddon.fit).toHaveBeenCalledTimes(1);
      expect(terminal.write).toHaveBeenCalledTimes(2);

      // By the time the trailing refit runs, the fit has applied.
      fitAddon.fit.mockImplementation(() => {
        terminal.cols = 37;
      });
      await waitFor(() => expect(terminal.write).toHaveBeenCalledTimes(4));
      expect(fitAddon.fit.mock.calls.length).toBeGreaterThanOrEqual(2);
    } finally {
      globalThis.ResizeObserver = original;
    }
  });

  // Some settings may only be read when another has a value, so once with nothing set and once with every marked one.
  it.each([
    ['nothing', {}],
    ['every marked setting', {
      'font-family': ['Menlo'], 'font-size': 14, theme: '/a/theme/file', background: '#123456', foreground: '#eeeeee',
      'background-opacity': 0.5, 'selection-background': '#333333', 'selection-foreground': 'cell-foreground',
      'cursor-color': '#ff0000', 'cursor-text': '#000000', 'cursor-style': 'block_hollow', 'cursor-style-blink': true,
      palette: ['1=#ff0000', '100=#00ff00'],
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
    await waitFor(() => expect(mocks.terminalInstances[0]?.write).toHaveBeenCalled());

    // Passed to the web engine, which doesn't draw it.
    expect(read.delete('cursor-text')).toBe(true);
    expect([...read].sort()).toEqual([...PREVIEWED_SETTING_IDS].sort());
  });

  it('offers no View config button when the caller gave no way to open it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mocks.failNextOpen = true;

    render(<GhosttyPreview />);

    await screen.findByRole('alert');
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'View config' })).toBeNull();
  });
});
