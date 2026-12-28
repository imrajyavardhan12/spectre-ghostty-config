import { describe, expect, it } from 'vitest';
import type { ConfigValues } from '@/lib/store/config-store';
import { resolvePreviewColors } from './preview-colors';
import { resolvePaneOverlays } from './preview-panes';
import type { PreviewPlatform } from './preview-window';

const PANEL = { background: '#222226', foreground: '#ffffff' };
const resolve = (config: ConfigValues = {}, platform: PreviewPlatform = 'macos') =>
  resolvePaneOverlays(config, platform, resolvePreviewColors(config), PANEL);

describe('resolvePaneOverlays', () => {
  it('starts from the defaults of Ghostty', () => {
    expect(resolve()).toEqual({
      dim: { color: '#282c34', opacity: expect.closeTo(0.3) },
      hasScrollbar: true,
      scrollbarColor: 'rgb(255 255 255 / 50%)',
      hasDragHandle: false,
      resizeLabel: { mode: 'after-first', position: 'center', durationMs: 750 },
    });
  });

  it('dims by what the setting takes away, between 0.15 and 1', () => {
    const dimmed = (value: unknown) => resolve({ 'unfocused-split-opacity': value }).dim.opacity;

    expect(dimmed(1)).toBe(0);
    expect(dimmed('0.4')).toBeCloseTo(0.6);
    expect(dimmed(0)).toBeCloseTo(0.85);
    expect(dimmed(3)).toBe(0);
    for (const value of ['', null, 'dark']) expect(dimmed(value), String(value)).toBeCloseTo(0.3);
  });

  it('dims with a color of its own, or the background', () => {
    expect(resolve({ 'unfocused-split-fill': 'red' }).dim.color).toBe('#ff0000');
    expect(resolve({ background: '#123456', 'unfocused-split-fill': 'nonsense' }).dim.color).toBe('#123456');
  });

  it('has a scrollbar that suits the terminal on macOS, and the window on Linux', () => {
    expect(resolve({ scrollbar: 'never' }).hasScrollbar).toBe(false);
    expect(resolve({ background: '#fafafa' }).scrollbarColor).toBe('rgb(0 0 0 / 50%)');
    expect(resolve({ background: '#fafafa' }, 'linux').scrollbarColor).toBe('color-mix(in srgb, #ffffff 20%, transparent)');
  });

  it('only keeps the drag handle in view for always, on macOS', () => {
    const shown = (value: string, platform?: PreviewPlatform) => resolve({ 'drag-handle': value }, platform).hasDragHandle;
    expect([shown('always'), shown('auto'), shown('never'), shown('always', 'linux')]).toEqual([true, false, false, false]);
  });

  it('labels a new size unless told never to, where it is told to', () => {
    expect(resolve({ 'resize-overlay': 'never' }).resizeLabel).toBeNull();
    expect(resolve({ 'resize-overlay': 'always' }).resizeLabel).toEqual({ mode: 'always', position: 'center', durationMs: 750 });
    expect(resolve({ 'resize-overlay-position': 'bottom-left' }).resizeLabel?.position).toBe('bottom-left');
    expect(resolve({ 'resize-overlay-position': 'left' }).resizeLabel?.position).toBe('center');
  });

  it.each([
    ['2s', 2000],
    ['1m 30s', 90_000],
    ['1h1h', 7_200_000],
    ['1500us', 1],
    ['1500µs 2ms', 3],
    // A timer can't take more than this.
    ['584y', 2 ** 31 - 1],
    // Not a duration, such as while it is being typed.
    ['', 750],
    ['5', 750],
    ['5s 5', 750],
    ['0 5s', 750],
    ['1 s', 750],
    ['1.5s', 750],
    [undefined, 750],
  ])('shows the label for %s', (value, durationMs) => {
    expect(resolve({ 'resize-overlay-duration': value }).resizeLabel?.durationMs).toBe(durationMs);
  });

  it('goes back to the default on Linux for a time shorter than GTK takes', () => {
    const shown = (value: string) => resolve({ 'resize-overlay-duration': value }, 'linux').resizeLabel?.durationMs;
    expect(['0', '5s 0', '100ms', '249ms'].map(shown)).toEqual([750, 750, 750, 750]);
    expect(['250ms', '2s'].map(shown)).toEqual([250, 2000]);
    expect(resolve({ 'resize-overlay-duration': '100ms' }).resizeLabel?.durationMs).toBe(100);
  });

  it('never shows the label for no time at all on macOS', () => {
    // A bare zero at the end replaces what comes before it.
    for (const value of ['0', '0ms', '900us', '5s 0', '1h 00']) expect(resolve({ 'resize-overlay-duration': value }).resizeLabel).toBeNull();
  });
});
