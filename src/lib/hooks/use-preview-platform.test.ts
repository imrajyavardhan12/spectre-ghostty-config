import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetPreviewPlatform, usePreviewPlatform } from './use-preview-platform';

const KEY = 'spectre-preview-platform';

describe('usePreviewPlatform', () => {
  const visitFrom = (platform: string) => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform);
    // jsdom names the machine the tests run on here.
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('');
  };
  const read = () => {
    forgetPreviewPlatform();
    return renderHook(() => usePreviewPlatform()).result.current[0];
  };

  beforeEach(() => {
    localStorage.removeItem(KEY);
    forgetPreviewPlatform();
  });
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['MacIntel', 'macos'],
    ['Win32', 'macos'],
    ['Linux x86_64', 'linux'],
  ])('starts on %s as %s', (visitor, platform) => {
    visitFrom(visitor);
    expect(read()).toBe(platform);
  });

  it('prefers the choice this browser remembers, unless it is no system Ghostty has', () => {
    visitFrom('Linux x86_64');
    localStorage.setItem(KEY, 'macos');
    expect(read()).toBe('macos');
    localStorage.setItem(KEY, 'windows');
    expect(read()).toBe('linux');
  });

  it('remembers a choice, and ignores a name it does not know', () => {
    visitFrom('MacIntel');
    const { result } = renderHook(() => usePreviewPlatform());

    act(() => result.current[1]('linux'));
    expect([result.current[0], localStorage.getItem(KEY)]).toEqual(['linux', 'linux']);
    act(() => result.current[1]('windows'));
    expect([result.current[0], localStorage.getItem(KEY)]).toEqual(['linux', 'linux']);
  });

  it('is one choice for everything on the page, also when nothing uses it for a moment', () => {
    visitFrom('MacIntel');
    const [preview, setting] = [0, 1].map(() => renderHook(() => usePreviewPlatform()));

    act(() => preview.result.current[1]('linux'));
    expect(setting.result.current[0]).toBe('linux');
    // Another tab of the browser has its own.
    localStorage.setItem(KEY, 'macos');
    setting.rerender();
    expect(setting.result.current[0]).toBe('linux');
    preview.unmount();
    setting.unmount();
    expect(renderHook(() => usePreviewPlatform()).result.current[0]).toBe('linux');
  });

  it('still switches when the browser keeps nothing', () => {
    visitFrom('MacIntel');
    for (const method of ['getItem', 'setItem'] as const) {
      vi.spyOn(localStorage, method).mockImplementation(() => { throw new Error('blocked'); });
    }
    const { result, unmount } = renderHook(() => usePreviewPlatform());

    expect(result.current[0]).toBe('macos');
    act(() => result.current[1]('linux'));
    expect(result.current[0]).toBe('linux');
    unmount();
    expect(renderHook(() => usePreviewPlatform()).result.current[0]).toBe('linux');
  });
});
