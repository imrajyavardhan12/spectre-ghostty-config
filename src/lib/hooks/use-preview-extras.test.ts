import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePreviewExtras } from './use-preview-extras';

const KEY = 'spectre-preview-extras';

describe('usePreviewExtras', () => {
  beforeEach(() => localStorage.removeItem(KEY));
  afterEach(() => vi.restoreAllMocks());

  it('starts with none, and remembers what is turned on and off', () => {
    const { result } = renderHook(() => usePreviewExtras());
    expect(result.current[0]).toEqual([]);

    act(() => result.current[1]('split'));
    act(() => result.current[1]('tabs'));
    expect([...result.current[0]].sort()).toEqual(['split', 'tabs']);
    expect(renderHook(() => usePreviewExtras()).result.current[0]).toEqual(['tabs', 'split']);

    act(() => result.current[1]('split'));
    expect([result.current[0], localStorage.getItem(KEY)]).toEqual([['tabs'], 'tabs']);
  });

  it('ignores names it does not know', () => {
    localStorage.setItem(KEY, 'split,windows');
    expect(renderHook(() => usePreviewExtras()).result.current[0]).toEqual(['split']);
  });

  it('still switches when the browser keeps nothing', () => {
    for (const method of ['getItem', 'setItem'] as const) {
      vi.spyOn(Storage.prototype, method).mockImplementation(() => { throw new Error('blocked'); });
    }
    const { result } = renderHook(() => usePreviewExtras());
    act(() => result.current[1]('tabs'));
    expect(result.current[0]).toEqual(['tabs']);
  });
});
