import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePreviewPlatform } from './use-preview-platform';

const KEY = 'spectre-preview-platform';

describe('usePreviewPlatform', () => {
  const visitFrom = (platform: string) => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform);
    // jsdom names the machine the tests run on here.
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('');
  };
  const read = () => renderHook(() => usePreviewPlatform()).result.current[0];

  beforeEach(() => localStorage.removeItem(KEY));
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

  it('still switches when the browser keeps nothing', () => {
    visitFrom('MacIntel');
    for (const method of ['getItem', 'setItem'] as const) {
      vi.spyOn(Storage.prototype, method).mockImplementation(() => { throw new Error('blocked'); });
    }
    const { result } = renderHook(() => usePreviewPlatform());

    expect(result.current[0]).toBe('macos');
    act(() => result.current[1]('linux'));
    expect(result.current[0]).toBe('linux');
  });
});
