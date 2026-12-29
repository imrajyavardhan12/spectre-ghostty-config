import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getOptionById } from '@/data/ghostty-options';
import type { BooleanOption } from '@/lib/schema/types';
import { forgetPreviewPlatform } from '@/lib/hooks/use-preview-platform';
import { useConfigStore } from '@/lib/store/config-store';
import { SwitchInput } from './SwitchInput';

const KEY = 'spectre-preview-platform';

describe('SwitchInput', () => {
  beforeEach(() => act(() => useConfigStore.getState().resetAll()));
  afterEach(() => {
    localStorage.removeItem(KEY);
    forgetPreviewPlatform();
  });

  it.each([
    ['quit-after-last-window-closed', 'linux', true],
    ['quit-after-last-window-closed', 'macos', false],
    ['quick-terminal-autohide', 'linux', false],
    ['quick-terminal-autohide', 'macos', true],
    ['mouse-hide-while-typing', 'linux', false],
  ])('shows the default of %s on %s, and one click sets the other', (id, platform, isOn) => {
    localStorage.setItem(KEY, platform);
    forgetPreviewPlatform();
    render(<SwitchInput option={getOptionById(id) as BooleanOption} />);
    const control = screen.getByRole('switch');

    expect(control.getAttribute('aria-checked')).toBe(String(isOn));
    expect(useConfigStore.getState().config).toEqual({});
    fireEvent.click(control);
    expect(useConfigStore.getState().config).toEqual({ [id]: !isOn });
    // Back to the value it had. That is kept, since the config can be used on another system.
    fireEvent.click(control);
    expect(useConfigStore.getState().config).toEqual({ [id]: isOn });
  });
});
