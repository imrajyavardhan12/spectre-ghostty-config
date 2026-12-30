'use client';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import type { Ghostty } from 'ghostty-web';
import { mapConfigToTerminalOptions } from '@/lib/ghostty/config-mapper';
import { resolvePaneOverlays } from '@/lib/ghostty/preview-panes';
import type { ConfigValues } from '@/lib/store/config-store';
import { PreviewTerminal } from './PreviewTerminal';

type DrawPreview = typeof import('@/lib/ghostty/preview-renderer').drawPreview;

const mocks = vi.hoisted(() => ({ drawings: [] as { options: Parameters<DrawPreview>[2]; paint: () => void }[] }));

vi.mock('@/lib/ghostty/preview-renderer', () => ({
  drawPreview: (...[, , options, box]: Parameters<DrawPreview>) => {
    const drawing = { options, paint: vi.fn() };
    mocks.drawings.push(drawing);
    return { cols: box.width / 10, rows: box.height / 20, paint: drawing.paint };
  },
}));

const PANEL = { background: '#222226', foreground: '#ffffff' };
const ENGINE = {} as Ghostty;
const part = (name: string) => document.querySelector<HTMLElement>(`[data-part="${name}"]`);

describe('PreviewTerminal', () => {
  let size = { width: 800, height: 400 };
  const observers = new Set<() => void>();

  const element = (config: ConfigValues, props: Partial<Parameters<typeof PreviewTerminal>[0]> = {}) => {
    const options = mapConfigToTerminalOptions(config);
    return (
      <PreviewTerminal
        label="A terminal"
        ghostty={ENGINE}
        options={options}
        signature="same"
        getText={() => ''}
        overlays={resolvePaneOverlays(config, props.platform ?? 'macos', options.colors, PANEL.foreground)}
        panel={PANEL}
        platform="macos"
        onError={() => {}}
        {...props}
      />
    );
  };
  const resize = (width: number, height = 400) => {
    size = { width, height };
    act(() => observers.forEach((observer) => observer()));
  };
  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  beforeEach(() => {
    vi.useFakeTimers();
    mocks.drawings.length = 0;
    size = { width: 800, height: 400 };
    vi.stubGlobal('ResizeObserver', class {
      constructor(private callback: () => void) {}
      observe() {
        observers.add(this.callback);
      }
      disconnect() {
        observers.delete(this.callback);
      }
    });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => size.width);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => size.height);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([
    ['macos', 500, '90 ⨯ 20'],
    ['linux', 250, '90 x 20'],
  ] as const)('labels a new size for a moment on %s, but not the ones it starts with', async (platform, quietMs, text) => {
    render(element({}, { platform }));
    resize(800);
    await wait(quietMs - 1);
    resize(850);
    expect(part('resize-label')).toBeNull();

    await wait(1);
    resize(900);
    expect(part('resize-label')).toHaveTextContent(text);
    // The time starts over with each size.
    await wait(700);
    resize(950);
    await wait(700);
    expect(part('resize-label')).not.toBeNull();
    await wait(50);
    expect(part('resize-label')).toBeNull();
  });

  it('shows the label after an edit of its settings, and nothing for never', async () => {
    const { rerender } = render(element({}));
    resize(800);
    await wait(1000);
    rerender(element({ 'font-size': 20 }));
    expect(part('resize-label')).toBeNull();

    rerender(element({ 'resize-overlay-position': 'top-right' }));
    expect(part('resize-label')?.parentElement).toHaveClass('items-start', 'justify-end');
    await wait(750);
    expect(part('resize-label')).toBeNull();

    rerender(element({ 'resize-overlay': 'always' }));
    expect(part('resize-label')).not.toBeNull();
    rerender(element({ 'resize-overlay': 'never' }));
    resize(900);
    expect(part('resize-label')).toBeNull();
  });

  it('counts the quiet time from when there is a terminal, however long that takes', async () => {
    const { rerender } = render(element({}, { ghostty: null }));
    resize(800);
    await wait(3000);
    resize(850);
    rerender(element({}));
    // What appears together with the terminal can take some of its room.
    resize(830);
    expect(part('resize-label')).toBeNull();
    await wait(500);
    resize(900);
    expect(part('resize-label')).not.toBeNull();
  });

  it('is drawn at its size at once, without waiting for the browser to report it', () => {
    const onGridSize = vi.fn();
    render(element({}, { onGridSize }));
    expect(onGridSize).toHaveBeenLastCalledWith({ cols: 80, rows: 20 });
    expect(part('resize-label')).toBeNull();
  });

  it('dims a split that is not in use, with a hollow cursor that stays', async () => {
    const config = { 'cursor-style-blink': true, 'cursor-style': 'bar', 'unfocused-split-opacity': 0.4, 'unfocused-split-fill': '#ff0000' };
    const { rerender } = render(element(config, { isFocused: false }));
    expect(part('dim')).toHaveStyle({ backgroundColor: '#ff0000', opacity: '0.6' });
    const unfocused = mocks.drawings[mocks.drawings.length - 1];
    expect(unfocused.options.cursorStyle).toBe('block_hollow');
    await wait(3000);
    expect(unfocused.paint).not.toHaveBeenCalled();

    rerender(element(config));
    expect(part('dim')).toBeNull();
    const focused = mocks.drawings[mocks.drawings.length - 1];
    expect(focused.options.cursorStyle).toBe('bar');
    await wait(600);
    expect(focused.paint).toHaveBeenCalledTimes(1);
  });

  it('has a scrollbar and a drag handle by the settings, hidden from screen readers', () => {
    const { rerender } = render(element({ 'drag-handle': 'always' }));
    expect([part('scrollbar') !== null, part('drag-handle') !== null]).toEqual([true, true]);
    expect(part('scrollbar')?.closest('[aria-hidden="true"]')).not.toBeNull();
    // Where Ghostty's is, measured on macOS 27.
    expect(part('drag-handle')).toHaveClass('top-[3px]');

    rerender(element({ scrollbar: 'never' }));
    expect([part('scrollbar') !== null, part('drag-handle') !== null]).toEqual([false, false]);
  });

  it('draws nothing over the terminal until there is one', () => {
    render(element({ 'drag-handle': 'always' }, { ghostty: null }));
    expect(mocks.drawings).toHaveLength(0);
    expect(part('scrollbar')).toBeNull();
  });
});
